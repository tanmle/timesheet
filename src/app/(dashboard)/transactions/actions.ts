'use server'

import { revalidatePath } from 'next/cache'
import { requireAuth } from '@/utils/auth'
import { createAdminClient } from '@/utils/supabase/admin'
import {
  autoTagAndSyncBalances,
  createRuleAndApplyToExisting,
  getTransactionsOverview,
  reparseNotificationRow,
} from '@/server/services/transaction.service'
import type { BankNotificationRow } from './types'

export async function getTransactionsDashboardData() {
  await requireAuth('admin')
  return getTransactionsOverview(createAdminClient())
}

export async function updateTransactionCategory(
  txId: string,
  category: string
) {
  await requireAuth('admin')
  const { error } = await createAdminClient()
    .from('bank_transactions')
    .update({ category, category_source: 'manual' })
    .eq('id', txId)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/transactions')
  return { ok: true as const }
}

export async function updateTransactionNote(txId: string, note: string) {
  await requireAuth('admin')
  const cleaned = note.trim()
  const { error } = await createAdminClient()
    .from('bank_transactions')
    .update({ note: cleaned.length > 0 ? cleaned : null })
    .eq('id', txId)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/transactions')
  return { ok: true as const, note: cleaned.length > 0 ? cleaned : null }
}

export async function createCategoryRuleAndApply(input: {
  keyword: string
  category: string
  matchDirection?: 'any' | 'in' | 'out'
}) {
  await requireAuth('admin')
  const keyword = input.keyword.trim()
  if (!keyword) return { ok: false as const, error: 'Keyword is required' }

  try {
    const res = await createRuleAndApplyToExisting(createAdminClient(), {
      keyword,
      category: input.category,
      matchDirection: input.matchDirection ?? 'out',
    })
    revalidatePath('/transactions')
    return { ok: true as const, ...res }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to create rule',
    }
  }
}

export async function deleteCategoryRule(ruleId: string) {
  await requireAuth('admin')
  const { error } = await createAdminClient()
    .from('transaction_category_rules')
    .delete()
    .eq('id', ruleId)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/transactions')
  return { ok: true as const }
}

export async function autoTagUncategorizedTransactions() {
  await requireAuth('admin')
  const result = await autoTagAndSyncBalances(createAdminClient())
  revalidatePath('/transactions')
  revalidatePath('/')
  return { ok: true as const, ...result }
}

export async function saveCategoryBudget(category: string, monthlyLimit: number) {
  await requireAuth('admin')
  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
    return { ok: false as const, error: 'Budget limit must be positive' }
  }
  const { error } = await createAdminClient()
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
  await requireAuth('admin')
  const { error } = await createAdminClient()
    .from('category_budgets')
    .delete()
    .eq('category', category)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/transactions')
  return { ok: true as const }
}

export async function markInvoicePaidFromTx(invoiceId: string) {
  await requireAuth('admin')
  const { error } = await createAdminClient()
    .from('invoices')
    .update({ is_paid: true })
    .eq('id', invoiceId)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/transactions')
  revalidatePath('/invoice')
  revalidatePath('/')
  return { ok: true as const }
}

export async function reparseNotification(notificationId: string) {
  await requireAuth('admin')
  const admin = createAdminClient()
  const { data: notif, error } = await admin
    .from('bank_notifications')
    .select('*')
    .eq('id', notificationId)
    .single()

  if (error || !notif) {
    return { ok: false as const, error: 'Notification not found' }
  }

  const result = await reparseNotificationRow(
    admin,
    notif as BankNotificationRow
  )
  revalidatePath('/transactions')
  return { ok: true as const, ...result }
}

export async function reparseAllFailedNotifications() {
  await requireAuth('admin')
  const admin = createAdminClient()
  const { data: failedRows, error } = await admin
    .from('bank_notifications')
    .select('*')
    .eq('processing_status', 'failed')
    .order('created_at', { ascending: true })
    .limit(50)

  if (error || !failedRows) {
    return {
      ok: false as const,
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
    const res = await reparseNotificationRow(admin, row)
    if (res.status === 'processed') processed += 1
    else if (res.status === 'duplicate') duplicate += 1
    else if (res.status === 'ignored') ignored += 1
    else stillFailed += 1
  }

  revalidatePath('/transactions')
  return {
    ok: true as const,
    total: failedRows.length,
    processed,
    duplicate,
    ignored,
    stillFailed,
  }
}
