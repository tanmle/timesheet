import type { SupabaseClient } from '@supabase/supabase-js'
import { getParserForApp } from '@/utils/bankNotifications/parsers/registry'

function formatVnd(n: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(n))} ₫`
}

export async function handleTelegramCommand(
  supabase: SupabaseClient,
  cmd: string
): Promise<string | null> {
  if (cmd === '/balance') {
    const { data: latest } = await supabase
      .from('bank_transactions')
      .select('balance, account_number, transaction_at, created_at')
      .not('balance', 'is', null)
      .order('transaction_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    let resolvedBalance =
      latest?.balance !== null && latest?.balance !== undefined
        ? Number(latest.balance)
        : null
    let resolvedAccount = latest?.account_number || 'VCB'

    if (resolvedBalance === null) {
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
          resolvedBalance = parsed.transaction.balance
          resolvedAccount = parsed.transaction.accountNumber || resolvedAccount
          if (n.transaction_id) {
            await supabase
              .from('bank_transactions')
              .update({ balance: resolvedBalance })
              .eq('id', n.transaction_id)
          }
          break
        }
      }
    }

    return resolvedBalance !== null
      ? `🏦 VCB Balance (${resolvedAccount}): ${formatVnd(resolvedBalance)}`
      : 'No VCB balance recorded yet.'
  }

  if (cmd === '/bills') {
    const { data: unpaid } = await supabase
      .from('payment_bills')
      .select('title, amount, due_date')
      .eq('status', 'unpaid')
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(10)

    if (!unpaid || unpaid.length === 0) {
      return '✅ All bills are paid!'
    }
    const total = unpaid.reduce((s, b) => s + Number(b.amount), 0)
    const lines = unpaid
      .slice(0, 5)
      .map(
        (b) =>
          `• ${b.title}: ${formatVnd(Number(b.amount))}${b.due_date ? ` (due ${b.due_date})` : ''}`
      )
    return `🧾 Unpaid Bills (${unpaid.length}) · Total ${formatVnd(total)}\n\n${lines.join('\n')}`
  }

  if (cmd === '/spending') {
    const now = new Date()
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, -7, 0, 0)
    ).toISOString()
    const { data: txs } = await supabase
      .from('bank_transactions')
      .select('direction, amount, category')
      .gte('created_at', monthStart)

    let inflow = 0
    let outflow = 0
    const byCat = new Map<string, number>()
    for (const t of txs ?? []) {
      const amt = Number(t.amount) || 0
      if (t.direction === 'in') inflow += amt
      else {
        outflow += amt
        const cat = (t.category as string) || 'uncategorized'
        byCat.set(cat, (byCat.get(cat) ?? 0) + amt)
      }
    }
    const topCats = Array.from(byCat.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([cat, amt]) => `• ${cat}: ${formatVnd(amt)}`)
    return `📊 This Month Cashflow\nIn: +${formatVnd(inflow)}\nOut: -${formatVnd(outflow)}\nNet: ${inflow - outflow >= 0 ? '+' : '-'}${formatVnd(Math.abs(inflow - outflow))}${topCats.length ? `\n\nTop Categories:\n${topCats.join('\n')}` : ''}`
  }

  if (cmd === '/help' || cmd === '/start') {
    return '🤖 MyDay Bot Commands:\n/balance — Latest VCB balance\n/bills — Unpaid bills summary\n/spending — This month cashflow & categories\nOr upload a .xlsx worklog to generate an invoice.'
  }

  return null
}

export async function getUpcomingBillsDigest(
  supabase: SupabaseClient
): Promise<string | null> {
  const inThreeDays = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
  const { data: dueBills } = await supabase
    .from('payment_bills')
    .select('title, amount, due_date')
    .eq('status', 'unpaid')
    .not('due_date', 'is', null)
    .lte('due_date', inThreeDays)
    .order('due_date', { ascending: true })
    .limit(10)

  if (!dueBills || dueBills.length === 0) return null
  const lines = dueBills.map(
    (b) => `• ${b.title}: ${formatVnd(Number(b.amount))} (due ${b.due_date})`
  )
  return `🧾 <b>Upcoming / Overdue Bills</b>\n\n${lines.join('\n')}`
}
