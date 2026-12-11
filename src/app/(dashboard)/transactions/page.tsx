import { redirect } from 'next/navigation'
import { getAuthUser } from '@/utils/getAuthUser'
import { getTransactionsDashboardData } from './actions'
import TransactionsClient from './TransactionsClient'

export const dynamic = 'force-dynamic'

export default async function TransactionsPage() {
  const profile = await getAuthUser()
  if (!profile) return null

  if (profile.role !== 'admin') {
    redirect('/')
  }

  const { transactions, notifications } = await getTransactionsDashboardData()

  return (
    <TransactionsClient
      initialTransactions={transactions}
      initialNotifications={notifications}
    />
  )
}
