import crypto from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getParserForApp } from '@/utils/bankNotifications/parsers/registry'
import { tryAutoMarkBillPaid } from '@/utils/bankNotifications/billMatcher'
import {
  categorizeTransaction,
  type CategoryRule,
} from '@/utils/bankNotifications/categorizer'
import { tryAutoMarkPayrollPaid } from '@/utils/bankNotifications/payrollMatcher'
import { sendTelegramMessage } from '@/utils/telegram'
import type {
  BankNotificationInput,
  ParsedTransaction,
  ProcessNotificationResult,
} from '@/utils/bankNotifications/types'
import type { BankNotificationRow } from '@/app/(dashboard)/transactions/types'

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex')
}

export function buildNotificationFingerprint(
  bankId: string,
  notification: string
): string {
  const normalized = notification.normalize('NFC').replace(/\s+/g, ' ').trim()
  return sha256Hex(`${bankId}:${normalized}`)
}

export function buildTransactionDedupeKey(
  bankId: string,
  tx: ParsedTransaction
): string {
  if (tx.reference) {
    return `${bankId}:ref:${tx.reference.toUpperCase()}`
  }

  const canonical = [
    bankId,
    tx.direction,
    String(tx.amount),
    tx.currency,
    tx.accountNumber ?? '',
    tx.transactionAt ?? '',
    (tx.description ?? '').normalize('NFC').replace(/\s+/g, ' ').trim(),
  ].join('|')

  return `${bankId}:fp:${sha256Hex(canonical)}`
}

export class BankNotificationDbError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BankNotificationDbError'
  }
}

export class UnsupportedBankAppError extends Error {
  constructor(app: string) {
    super(`Unsupported bank application: ${app}`)
    this.name = 'UnsupportedBankAppError'
  }
}

async function loadCategoryRulesBestEffort(
  supabase: SupabaseClient
): Promise<CategoryRule[]> {
  try {
    const { data } = await supabase
      .from('transaction_category_rules')
      .select('id, keyword, match_direction, category, priority')
    return Array.isArray(data) ? (data as CategoryRule[]) : []
  } catch {
    return []
  }
}

async function settleAndNotifyBestEffort(
  supabase: SupabaseClient,
  params: {
    transactionId: string
    direction: 'in' | 'out'
    amount: number
    description: string | null
    reference: string | null
  }
): Promise<{ matchedPayrollId: string | null; matchedBillId: string | null }> {
  let matchedPayrollId: string | null = null
  let matchedBillId: string | null = null

  try {
    const match = await tryAutoMarkPayrollPaid(supabase, params)
    if (match.matched && match.payrollId) matchedPayrollId = match.payrollId
  } catch (err) {
    console.error('Payroll auto-match failed:', err)
  }

  if (!matchedPayrollId) {
    try {
      const billMatch = await tryAutoMarkBillPaid(supabase, params)
      if (billMatch.matched && billMatch.billId) matchedBillId = billMatch.billId
    } catch (err) {
      console.error('Bill auto-match failed:', err)
    }
  }

  if (matchedPayrollId || matchedBillId) {
    try {
      const label = matchedPayrollId ? 'Payroll' : 'Bill'
      const formattedAmt = new Intl.NumberFormat('vi-VN').format(
        Math.round(params.amount)
      )
      await sendTelegramMessage(
        `✅ <b>Auto-Marked ${label} Paid</b>\nAmount: ${formattedAmt} ₫\nRef: ${params.reference || 'N/A'}`
      )
    } catch {
      // Non-blocking alert
    }
  }

  return { matchedPayrollId, matchedBillId }
}

async function persistParsedTransaction(
  supabase: SupabaseClient,
  params: {
    notificationId: string
    bankId: string
    tx: ParsedTransaction
    receivedAt: string | null
  }
): Promise<{
  status: 'processed' | 'duplicate'
  transactionId: string | null
  matchedPayrollId: string | null
  matchedBillId: string | null
}> {
  const { notificationId, bankId, tx, receivedAt } = params
  const dedupeKey = buildTransactionDedupeKey(bankId, tx)

  const { data: existingTx, error: lookupError } = await supabase
    .from('bank_transactions')
    .select('id')
    .eq('dedupe_key', dedupeKey)
    .maybeSingle()

  if (lookupError) {
    await supabase
      .from('bank_notifications')
      .update({
        processing_status: 'failed',
        parse_error: 'Failed to check existing transactions',
      })
      .eq('id', notificationId)
    throw new BankNotificationDbError('Failed to check existing transactions')
  }

  if (existingTx) {
    await supabase
      .from('bank_notifications')
      .update({
        processing_status: 'duplicate',
        parse_error: null,
        transaction_id: existingTx.id,
      })
      .eq('id', notificationId)

    return {
      status: 'duplicate',
      transactionId: existingTx.id,
      matchedPayrollId: null,
      matchedBillId: null,
    }
  }

  const customRules = await loadCategoryRulesBestEffort(supabase)
  const detectedCategory = categorizeTransaction({
    direction: tx.direction,
    description: tx.description,
    rules: customRules,
  })

  const { data: insertedTx, error: txInsertError } = await supabase
    .from('bank_transactions')
    .insert({
      bank_app: bankId,
      direction: tx.direction,
      amount: tx.amount,
      currency: tx.currency,
      account_number: tx.accountNumber,
      balance: tx.balance,
      description: tx.description,
      reference: tx.reference,
      transaction_at: tx.transactionAt ?? receivedAt,
      dedupe_key: dedupeKey,
      category: detectedCategory.category,
      category_source: detectedCategory.source,
    })
    .select('id')
    .single()

  if (txInsertError?.code === '23505') {
    const { data: racedTx } = await supabase
      .from('bank_transactions')
      .select('id')
      .eq('dedupe_key', dedupeKey)
      .maybeSingle()

    const existingId = racedTx?.id ?? null
    await supabase
      .from('bank_notifications')
      .update({
        processing_status: 'duplicate',
        parse_error: null,
        transaction_id: existingId,
      })
      .eq('id', notificationId)

    return {
      status: 'duplicate',
      transactionId: existingId,
      matchedPayrollId: null,
      matchedBillId: null,
    }
  }

  if (txInsertError || !insertedTx) {
    await supabase
      .from('bank_notifications')
      .update({
        processing_status: 'failed',
        parse_error: 'Failed to persist parsed transaction',
      })
      .eq('id', notificationId)

    throw new BankNotificationDbError('Failed to persist parsed transaction')
  }

  await supabase
    .from('bank_notifications')
    .update({
      processing_status: 'processed',
      parse_error: null,
      transaction_id: insertedTx.id,
    })
    .eq('id', notificationId)

  const settled = await settleAndNotifyBestEffort(supabase, {
    transactionId: insertedTx.id,
    direction: tx.direction,
    amount: tx.amount,
    description: tx.description,
    reference: tx.reference,
  })

  return {
    status: 'processed',
    transactionId: insertedTx.id,
    ...settled,
  }
}

export async function processBankNotification(
  supabase: SupabaseClient,
  input: BankNotificationInput
): Promise<ProcessNotificationResult> {
  const parser = getParserForApp(input.app)
  if (!parser) {
    throw new UnsupportedBankAppError(input.app)
  }

  const fingerprint = buildNotificationFingerprint(
    parser.bankId,
    input.notification
  )

  const { data: insertedNotif, error: notifInsertError } = await supabase
    .from('bank_notifications')
    .insert({
      app: input.app,
      notification: input.notification,
      received_at: input.receivedAt,
      processing_status: 'pending',
      fingerprint,
    })
    .select('id')
    .single()

  if (notifInsertError || !insertedNotif) {
    throw new BankNotificationDbError('Failed to persist raw bank notification')
  }

  const notificationId: string = insertedNotif.id
  const parseResult = parser.parse(input.notification)

  if (parseResult.kind === 'ignored') {
    await supabase
      .from('bank_notifications')
      .update({ processing_status: 'ignored', parse_error: parseResult.reason })
      .eq('id', notificationId)
    return {
      notificationId,
      status: 'ignored',
      transactionId: null,
      duplicate: false,
      reason: parseResult.reason,
    }
  }

  if (parseResult.kind === 'unrecognized') {
    await supabase
      .from('bank_notifications')
      .update({ processing_status: 'failed', parse_error: parseResult.reason })
      .eq('id', notificationId)
    return {
      notificationId,
      status: 'failed',
      transactionId: null,
      duplicate: false,
      reason: parseResult.reason,
    }
  }

  const persisted = await persistParsedTransaction(supabase, {
    notificationId,
    bankId: parser.bankId,
    tx: parseResult.transaction,
    receivedAt: input.receivedAt,
  })

  return {
    notificationId,
    status: persisted.status,
    transactionId: persisted.transactionId,
    duplicate: persisted.status === 'duplicate',
    matchedPayrollId: persisted.matchedPayrollId,
    matchedBillId: persisted.matchedBillId,
  }
}

export async function reparseNotificationRow(
  supabase: SupabaseClient,
  notif: BankNotificationRow
): Promise<{
  status: 'processed' | 'duplicate' | 'ignored' | 'failed'
  transactionId: string | null
  reason?: string
}> {
  const parser = getParserForApp(notif.app)
  if (!parser) {
    const reason = `Unsupported application: ${notif.app}`
    await supabase
      .from('bank_notifications')
      .update({ processing_status: 'failed', parse_error: reason })
      .eq('id', notif.id)
    return { status: 'failed', transactionId: null, reason }
  }

  const parseResult = parser.parse(notif.notification)
  if (parseResult.kind === 'ignored') {
    await supabase
      .from('bank_notifications')
      .update({ processing_status: 'ignored', parse_error: parseResult.reason })
      .eq('id', notif.id)
    return { status: 'ignored', transactionId: null, reason: parseResult.reason }
  }

  if (parseResult.kind === 'unrecognized') {
    await supabase
      .from('bank_notifications')
      .update({ processing_status: 'failed', parse_error: parseResult.reason })
      .eq('id', notif.id)
    return { status: 'failed', transactionId: null, reason: parseResult.reason }
  }

  try {
    const persisted = await persistParsedTransaction(supabase, {
      notificationId: notif.id,
      bankId: parser.bankId,
      tx: parseResult.transaction,
      receivedAt: notif.received_at,
    })
    return {
      status: persisted.status,
      transactionId: persisted.transactionId,
    }
  } catch {
    return {
      status: 'failed',
      transactionId: null,
      reason: 'Failed to insert transaction during reparse',
    }
  }
}

export async function getLatestBankBalance(supabase: SupabaseClient): Promise<{
  balance: number | null
  accountNumber: string
}> {
  const { data: latest } = await supabase
    .from('bank_transactions')
    .select('balance, account_number')
    .not('balance', 'is', null)
    .order('transaction_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (latest?.balance !== null && latest?.balance !== undefined) {
    return {
      balance: Number(latest.balance),
      accountNumber: latest.account_number || 'VCB',
    }
  }

  const { data: recentNotifs } = await supabase
    .from('bank_notifications')
    .select('app, notification, transaction_id')
    .in('processing_status', ['processed', 'duplicate'])
    .order('created_at', { ascending: false })
    .limit(10)

  for (const n of recentNotifs ?? []) {
    const parser = getParserForApp(n.app as string)
    const parsed = parser?.parse(n.notification as string)
    if (parsed?.kind === 'transaction' && parsed.transaction.balance !== null) {
      const balance = parsed.transaction.balance
      const accountNumber = parsed.transaction.accountNumber || 'VCB'
      if (n.transaction_id) {
        await supabase
          .from('bank_transactions')
          .update({ balance })
          .eq('id', n.transaction_id)
      }
      return { balance, accountNumber }
    }
  }

  return { balance: null, accountNumber: 'VCB' }
}
