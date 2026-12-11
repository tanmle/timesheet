'use server'

import { revalidatePath } from 'next/cache'
import { getAuthUser } from '@/utils/getAuthUser'
import { createAdminClient } from '@/utils/supabase/admin'
import { getParserForApp } from '@/utils/bankNotifications/parsers/registry'
import {
  categorizeTransaction,
  normalizeForMatch,
} from '@/utils/bankNotifications/categorizer'
import { buildTransactionDedupeKey } from '@/utils/bankNotifications/service'
import type {
  BankNotificationRow,
  BankTransactionRow,
  CategoryBudgetRow,
  CategoryRuleRow,
  UnpaidInvoiceSummary,
} from './types'

async function requireAdmin() {
  const profile = await getAuthUser()
  if (!profile || profile.role !== 'admin') {
    throw new Error('Unauthorized')
  }
  return profile
}

export async function getTransactionsDashboardData(): Promise<{
  transactions: BankTransactionRow[]
  notifications: BankNotificationRow[]
  rules: CategoryRuleRow[]
  budgets: CategoryBudgetRow[]
  unpaidInvoices: UnpaidInvoiceSummary[]
}> {
  await requireAdmin()
  const admin = createAdminClient()

  const [txRes, notifRes, rulesRes, budgetsRes, invoicesRes] = await Promise.all([
    admin
      .from('bank_transactions')
      .select('*')
      .order('transaction_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(500),
    admin
      .from('bank_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300),
    admin
      .from('transaction_category_rules')
      .select('*')
      .order('priority', { ascending: false })
      .order('keyword', { ascending: true }),
    admin.from('category_budgets').select('*'),
    admin
      .from('invoices')
      .select('id, invoice_number, bill_to, total, invoice_date')
      .eq('is_paid', false)
      .order('invoice_number', { ascending: false })
      .limit(50),
  ])

  if (txRes.error) {
    console.error('Failed to load bank_transactions:', txRes.error.message)
  }
  if (notifRes.error) {
    console.error('Failed to load bank_notifications:', notifRes.error.message)
  }

  return {
    transactions: (txRes.data ?? []).map((row) => ({
      ...row,
      amount: Number(row.amount),
      balance: row.balance !== null ? Number(row.balance) : null,
      category: row.category ?? 'uncategorized',
      category_source: row.category_source ?? 'auto',
      note: (row.note as string | null | undefined) ?? null,
    })) as BankTransactionRow[],
    notifications: (notifRes.data ?? []) as BankNotificationRow[],
    rules: (rulesRes.data ?? []) as CategoryRuleRow[],
    budgets: (budgetsRes.data ?? []).map((b) => ({
      category: b.category as string,
      monthly_limit: Number(b.monthly_limit),
      updated_at: b.updated_at as string,
    })),
    unpaidInvoices: (invoicesRes.data ?? []).map((inv) => ({
      id: inv.id as string,
      invoice_number: Number(inv.invoice_number),
      bill_to: inv.bill_to as string,
      total: Number(inv.total),
      invoice_date: inv.invoice_date as string,
    })),
  }
}

export async function saveCategoryBudget(category: string, monthlyLimit: number) {
  await requireAdmin()
  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
    return { ok: false as const, error: 'Budget limit must be positive' }
  }
  const admin = createAdminClient()
  const { error } = await admin
    .from('category_budgets')
    .upsert(
      {
        category,
        monthly_limit: Math.round(monthlyLimit),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'category' }
    )
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/transactions')
  return { ok: true as const }
}

export async function deleteCategoryBudget(category: string) {
  await requireAdmin()
  const admin = createAdminClient()
  const { error } = await admin
    .from('category_budgets')
    .delete()
    .eq('category', category)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/transactions')
  return { ok: true as const }
}

export async function markInvoicePaidFromTx(invoiceId: string) {
  await requireAdmin()
  const admin = createAdminClient()
  const { error } = await admin
    .from('invoices')
    .update({ is_paid: true })
    .eq('id', invoiceId)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/transactions')
  revalidatePath('/invoice')
  revalidatePath('/')
  return { ok: true as const }
}

export async function updateTransactionCategory(
  txId: string,
  category: string
) {
  await requireAdmin()
  const admin = createAdminClient()
  const { error } = await admin
    .from('bank_transactions')
    .update({ category, category_source: 'manual' })
    .eq('id', txId)

  if (error) {
    return { ok: false as const, error: error.message }
  }
  revalidatePath('/transactions')
  return { ok: true as const }
}

export async function updateTransactionNote(txId: string, note: string) {
  await requireAdmin()
  const admin = createAdminClient()
  const cleaned = note.trim()
  const { error: noteErr } = await admin
    .from('bank_transactions')
    .update({ note: cleaned.length > 0 ? cleaned : null })
    .eq('id', txId)

  if (noteErr) {
    return { ok: false as const, error: noteErr.message }
  }
  revalidatePath('/transactions')
  return { ok: true as const, note: cleaned.length > 0 ? cleaned : null }
}

export async function createCategoryRuleAndApply(input: {
  keyword: string
  category: string
  matchDirection?: 'any' | 'in' | 'out'
}) {
  await requireAdmin()
  const keyword = input.keyword.trim()
  if (!keyword) {
    return { ok: false as const, error: 'Keyword is required' }
  }
  const matchDirection = input.matchDirection ?? 'out'
  const admin = createAdminClient()

  const { data: rule, error: insertErr } = await admin
    .from('transaction_category_rules')
    .insert({
      keyword,
      category: input.category,
      match_direction: matchDirection,
      priority: 25,
    })
    .select('*')
    .single()

  if (insertErr) {
    return { ok: false as const, error: insertErr.message }
  }

  // Retroactively apply to existing non-manual transactions
  const { data: candidates } = await admin
    .from('bank_transactions')
    .select('id, direction, description, category_source')
    .neq('category_source', 'manual')
    .limit(500)

  const kwNorm = normalizeForMatch(keyword)
  const matchingIds = (candidates ?? [])
    .filter((tx) => {
      if (matchDirection !== 'any' && tx.direction !== matchDirection) {
        return false
      }
      return normalizeForMatch(tx.description ?? '').includes(kwNorm)
    })
    .map((tx) => tx.id as string)

  if (matchingIds.length > 0) {
    await admin
      .from('bank_transactions')
      .update({ category: input.category, category_source: 'rule' })
      .in('id', matchingIds)
  }

  revalidatePath('/transactions')
  return {
    ok: true as const,
    rule: rule as CategoryRuleRow,
    appliedCount: matchingIds.length,
  }
}

export async function deleteCategoryRule(ruleId: string) {
  await requireAdmin()
  const admin = createAdminClient()
  const { error } = await admin
    .from('transaction_category_rules')
    .delete()
    .eq('id', ruleId)

  if (error) {
    return { ok: false as const, error: error.message }
  }
  revalidatePath('/transactions')
  return { ok: true as const }
}

export async function autoTagUncategorizedTransactions() {
  await requireAdmin()
  const admin = createAdminClient()

  const [{ data: txs }, { data: rules }] = await Promise.all([
    admin
      .from('bank_transactions')
      .select('id, direction, description, category, category_source')
      .neq('category_source', 'manual')
      .limit(500),
    admin.from('transaction_category_rules').select('*'),
  ])

  let updatedCount = 0
  let backfilledBalances = 0

  for (const tx of txs ?? []) {
    const res = categorizeTransaction({
      direction: tx.direction as 'in' | 'out',
      description: tx.description as string | null,
      rules: (rules ?? []) as CategoryRuleRow[],
    })
    if (res.category !== tx.category || res.source !== tx.category_source) {
      const { error } = await admin
        .from('bank_transactions')
        .update({ category: res.category, category_source: res.source })
        .eq('id', tx.id)
      if (!error) updatedCount += 1
    }
  }

  // Also backfill missing balance from linked raw notifications
  const { data: missingBalTxs } = await admin
    .from('bank_transactions')
    .select('id')
    .is('balance', null)
    .limit(200)

  if (missingBalTxs && missingBalTxs.length > 0) {
    const txIds = missingBalTxs.map((t) => t.id as string)
    const { data: linkedNotifs } = await admin
      .from('bank_notifications')
      .select('transaction_id, app, notification')
      .in('transaction_id', txIds)

    for (const notif of linkedNotifs ?? []) {
      const parser = getParserForApp(notif.app as string)
      if (!parser) continue
      const parsed = parser.parse(notif.notification as string)
      if (parsed.kind === 'transaction' && parsed.transaction.balance !== null) {
        const { error: balErr } = await admin
          .from('bank_transactions')
          .update({ balance: parsed.transaction.balance })
          .eq('id', notif.transaction_id)
        if (!balErr) backfilledBalances += 1
      }
    }
  }

  revalidatePath('/transactions')
  revalidatePath('/')
  return { ok: true as const, updatedCount, backfilledBalances }
}

async function reparseSingleNotificationRow(
  admin: ReturnType<typeof createAdminClient>,
  notif: BankNotificationRow
): Promise<{
  status: 'processed' | 'duplicate' | 'ignored' | 'failed'
  transactionId: string | null
  reason?: string
}> {
  const parser = getParserForApp(notif.app)
  if (!parser) {
    const reason = `Unsupported application: ${notif.app}`
    await admin
      .from('bank_notifications')
      .update({ processing_status: 'failed', parse_error: reason })
      .eq('id', notif.id)
    return { status: 'failed', transactionId: null, reason }
  }

  const parseResult = parser.parse(notif.notification)

  if (parseResult.kind === 'ignored') {
    await admin
      .from('bank_notifications')
      .update({
        processing_status: 'ignored',
        parse_error: parseResult.reason,
      })
      .eq('id', notif.id)
    return { status: 'ignored', transactionId: null, reason: parseResult.reason }
  }

  if (parseResult.kind === 'unrecognized') {
    await admin
      .from('bank_notifications')
      .update({
        processing_status: 'failed',
        parse_error: parseResult.reason,
      })
      .eq('id', notif.id)
    return { status: 'failed', transactionId: null, reason: parseResult.reason }
  }

  const tx = parseResult.transaction
  const dedupeKey = buildTransactionDedupeKey(parser.bankId, tx)

  const { data: existingTx } = await admin
    .from('bank_transactions')
    .select('id')
    .eq('dedupe_key', dedupeKey)
    .maybeSingle()

  if (existingTx) {
    await admin
      .from('bank_notifications')
      .update({
        processing_status: 'duplicate',
        parse_error: null,
        transaction_id: existingTx.id,
      })
      .eq('id', notif.id)
    return { status: 'duplicate', transactionId: existingTx.id }
  }

  const { data: insertedTx, error: insertError } = await admin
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
      transaction_at: tx.transactionAt ?? notif.received_at,
      dedupe_key: dedupeKey,
    })
    .select('id')
    .single()

  if (insertError || !insertedTx) {
    await admin
      .from('bank_notifications')
      .update({
        processing_status: 'failed',
        parse_error: 'Failed to insert transaction during reparse',
      })
      .eq('id', notif.id)
    return {
      status: 'failed',
      transactionId: null,
      reason: 'Failed to insert transaction',
    }
  }

  await admin
    .from('bank_notifications')
    .update({
      processing_status: 'processed',
      parse_error: null,
      transaction_id: insertedTx.id,
    })
    .eq('id', notif.id)

  return { status: 'processed', transactionId: insertedTx.id }
}

export async function reparseNotification(notificationId: string) {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: notif, error } = await admin
    .from('bank_notifications')
    .select('*')
    .eq('id', notificationId)
    .single()

  if (error || !notif) {
    return { ok: false as const, error: 'Notification not found' }
  }

  const result = await reparseSingleNotificationRow(
    admin,
    notif as BankNotificationRow
  )
  revalidatePath('/transactions')
  return { ok: true as const, ...result }
}

export async function reparseAllFailedNotifications() {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: failedRows, error } = await admin
    .from('bank_notifications')
    .select('*')
    .eq('processing_status', 'failed')
    .order('created_at', { ascending: true })
    .limit(50)

  if (error || !failedRows) {
    return {
      ok: false,
      total: 0,
      processed: 0,
      duplicate: 0,
      ignored: 0,
      stillFailed: 0,
    }
  }

  let processed = 0
  let duplicate = 0
  let ignored = 0
  let stillFailed = 0

  for (const row of failedRows as BankNotificationRow[]) {
    const res = await reparseSingleNotificationRow(admin, row)
    if (res.status === 'processed') processed += 1
    else if (res.status === 'duplicate') duplicate += 1
    else if (res.status === 'ignored') ignored += 1
    else stillFailed += 1
  }

  revalidatePath('/transactions')
  return {
    ok: true,
    total: failedRows.length,
    processed,
    duplicate,
    ignored,
    stillFailed,
  }
}
