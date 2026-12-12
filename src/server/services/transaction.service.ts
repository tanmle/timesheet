import type { SupabaseClient } from '@supabase/supabase-js'
import {
  categorizeTransaction,
  normalizeForMatch,
} from '@/utils/bankNotifications/categorizer'
import { getParserForApp } from '@/utils/bankNotifications/parsers/registry'
export { reparseNotificationRow } from './bankNotification.service'
import type {
  BankNotificationRow,
  BankTransactionRow,
  CategoryBudgetRow,
  CategoryRuleRow,
  UnpaidInvoiceSummary,
} from '@/app/(dashboard)/transactions/types'

export async function getTransactionsOverview(supabase: SupabaseClient): Promise<{
  transactions: BankTransactionRow[]
  notifications: BankNotificationRow[]
  rules: CategoryRuleRow[]
  budgets: CategoryBudgetRow[]
  unpaidInvoices: UnpaidInvoiceSummary[]
}> {
  const [txRes, notifRes, rulesRes, budgetsRes, invoicesRes] = await Promise.all([
    supabase
      .from('bank_transactions')
      .select('*')
      .order('transaction_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(500),
    supabase
      .from('bank_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('transaction_category_rules')
      .select('*')
      .order('priority', { ascending: false })
      .order('keyword', { ascending: true }),
    supabase.from('category_budgets').select('*'),
    supabase
      .from('invoices')
      .select('id, invoice_number, bill_to, total, invoice_date')
      .eq('is_paid', false)
      .order('invoice_number', { ascending: false })
      .limit(50),
  ])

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

export async function createRuleAndApplyToExisting(
  supabase: SupabaseClient,
  input: {
    keyword: string
    category: string
    matchDirection: 'any' | 'in' | 'out'
  }
) {
  const { data: rule, error: insertErr } = await supabase
    .from('transaction_category_rules')
    .insert({
      keyword: input.keyword,
      category: input.category,
      match_direction: input.matchDirection,
      priority: 25,
    })
    .select('*')
    .single()

  if (insertErr || !rule) {
    throw new Error(insertErr?.message || 'Failed to create rule')
  }

  const { data: candidates } = await supabase
    .from('bank_transactions')
    .select('id, direction, description, category_source')
    .neq('category_source', 'manual')
    .limit(500)

  const kwNorm = normalizeForMatch(input.keyword)
  const matchingIds = (candidates ?? [])
    .filter((tx) => {
      if (input.matchDirection !== 'any' && tx.direction !== input.matchDirection) {
        return false
      }
      return normalizeForMatch(tx.description ?? '').includes(kwNorm)
    })
    .map((tx) => tx.id as string)

  if (matchingIds.length > 0) {
    await supabase
      .from('bank_transactions')
      .update({ category: input.category, category_source: 'rule' })
      .in('id', matchingIds)
  }

  return { rule: rule as CategoryRuleRow, appliedCount: matchingIds.length }
}

export async function autoTagAndSyncBalances(supabase: SupabaseClient) {
  const [{ data: txs }, { data: rules }] = await Promise.all([
    supabase
      .from('bank_transactions')
      .select('id, direction, description, category, category_source')
      .neq('category_source', 'manual')
      .limit(500),
    supabase.from('transaction_category_rules').select('*'),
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
      const { error } = await supabase
        .from('bank_transactions')
        .update({ category: res.category, category_source: res.source })
        .eq('id', tx.id)
      if (!error) updatedCount += 1
    }
  }

  const { data: missingBalTxs } = await supabase
    .from('bank_transactions')
    .select('id')
    .is('balance', null)
    .limit(200)

  if (missingBalTxs && missingBalTxs.length > 0) {
    const txIds = missingBalTxs.map((t) => t.id as string)
    const { data: linkedNotifs } = await supabase
      .from('bank_notifications')
      .select('transaction_id, app, notification')
      .in('transaction_id', txIds)

    for (const notif of linkedNotifs ?? []) {
      const parser = getParserForApp(notif.app as string)
      if (!parser) continue
      const parsed = parser.parse(notif.notification as string)
      if (parsed.kind === 'transaction' && parsed.transaction.balance !== null) {
        const { error: balErr } = await supabase
          .from('bank_transactions')
          .update({ balance: parsed.transaction.balance })
          .eq('id', notif.transaction_id)
        if (!balErr) backfilledBalances += 1
      }
    }
  }

  return { updatedCount, backfilledBalances }
}
