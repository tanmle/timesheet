import crypto from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getParserForApp } from './parsers/registry'
import { tryAutoMarkBillPaid } from './billMatcher'
import { categorizeTransaction, type CategoryRule } from './categorizer'
import { tryAutoMarkPayrollPaid } from './payrollMatcher'
import { sendTelegramMessage } from '../telegram'
import type {
  BankNotificationInput,
  ParsedTransaction,
  ProcessNotificationResult,
} from './types'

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

  // 1. Always persist raw notification first so nothing is lost on parse/DB errors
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

  // 2. Parse notification
  const parseResult = parser.parse(input.notification)

  if (parseResult.kind === 'ignored') {
    await supabase
      .from('bank_notifications')
      .update({
        processing_status: 'ignored',
        parse_error: parseResult.reason,
      })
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
      .update({
        processing_status: 'failed',
        parse_error: parseResult.reason,
      })
      .eq('id', notificationId)

    return {
      notificationId,
      status: 'failed',
      transactionId: null,
      duplicate: false,
      reason: parseResult.reason,
    }
  }

  // 3. Idempotent transaction creation
  const tx = parseResult.transaction
  const dedupeKey = buildTransactionDedupeKey(parser.bankId, tx)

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
        transaction_id: existingTx.id,
      })
      .eq('id', notificationId)

    return {
      notificationId,
      status: 'duplicate',
      transactionId: existingTx.id,
      duplicate: true,
    }
  }

  let customRules: CategoryRule[] = []
  try {
    const { data: rulesData } = await supabase
      .from('transaction_category_rules')
      .select('id, keyword, match_direction, category, priority')
    if (Array.isArray(rulesData)) {
      customRules = rulesData as CategoryRule[]
    }
  } catch {
    // Fallback to built-in rules if table is unavailable or mocked
  }

  const detectedCategory = categorizeTransaction({
    direction: tx.direction,
    description: tx.description,
    rules: customRules,
  })

  const { data: insertedTx, error: txInsertError } = await supabase
    .from('bank_transactions')
    .insert({
      bank_app: parser.bankId,
      direction: tx.direction,
      amount: tx.amount,
      currency: tx.currency,
      account_number: tx.accountNumber,
      balance: tx.balance,
      description: tx.description,
      reference: tx.reference,
      transaction_at: tx.transactionAt ?? input.receivedAt,
      dedupe_key: dedupeKey,
      category: detectedCategory.category,
      category_source: detectedCategory.source,
    })
    .select('id')
    .single()

  // Handle race condition on unique dedupe_key constraint (Postgres 23505)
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
        transaction_id: existingId,
      })
      .eq('id', notificationId)

    return {
      notificationId,
      status: 'duplicate',
      transactionId: existingId,
      duplicate: true,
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
      transaction_id: insertedTx.id,
    })
    .eq('id', notificationId)

  let matchedPayrollId: string | null = null
  let matchedBillId: string | null = null

  try {
    const match = await tryAutoMarkPayrollPaid(supabase, {
      transactionId: insertedTx.id,
      direction: tx.direction,
      amount: tx.amount,
      description: tx.description,
    })
    if (match.matched && match.payrollId) {
      matchedPayrollId = match.payrollId
    }
  } catch (matchError) {
    console.error('Payroll auto-match failed:', matchError)
  }

  if (!matchedPayrollId) {
    try {
      const billMatch = await tryAutoMarkBillPaid(supabase, {
        transactionId: insertedTx.id,
        direction: tx.direction,
        amount: tx.amount,
        description: tx.description,
      })
      if (billMatch.matched && billMatch.billId) {
        matchedBillId = billMatch.billId
      }
    } catch (billMatchError) {
      console.error('Bill auto-match failed:', billMatchError)
    }
  }

  if (matchedPayrollId || matchedBillId) {
    try {
      const label = matchedPayrollId ? 'Payroll' : 'Bill'
      const formattedAmt = new Intl.NumberFormat('vi-VN').format(
        Math.round(tx.amount)
      )
      await sendTelegramMessage(
        `✅ <b>Auto-Marked ${label} Paid</b>\nAmount: ${formattedAmt} ₫\nRef: ${tx.reference || 'N/A'}`
      )
    } catch {
      // Non-blocking alert
    }
  }

  return {
    notificationId,
    status: 'processed',
    transactionId: insertedTx.id,
    duplicate: false,
    matchedPayrollId,
    matchedBillId,
  }
}
