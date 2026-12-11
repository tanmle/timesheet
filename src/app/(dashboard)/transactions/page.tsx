import { redirect } from 'next/navigation'
import { getAuthUser } from '@/utils/getAuthUser'
import { getTransactionsDashboardData } from './actions'
import TransactionsClient from './TransactionsClient'

export const dynamic = 'force-dynamic'

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ txId?: string }>
}) {
  const profile = await getAuthUser()
  if (!profile) return null

  if (profile.role !== 'admin') {
    redirect('/')
  }

  const [{ transactions, notifications, rules, budgets, unpaidInvoices }, params] =
    await Promise.all([getTransactionsDashboardData(), searchParams])

  return (
    <TransactionsClient
      initialTransactions={transactions}
      initialNotifications={notifications}
      initialRules={rules}
      initialBudgets={budgets}
      initialUnpaidInvoices={unpaidInvoices}
      initialTxId={params.txId}
    />
  )
}
