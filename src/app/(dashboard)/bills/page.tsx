import { redirect } from 'next/navigation'
import { getAuthUser } from '@/utils/getAuthUser'
import { getBillsDashboardData } from './actions'
import BillsClient from './BillsClient'

export const dynamic = 'force-dynamic'

export default async function BillsPage() {
  const profile = await getAuthUser()
  if (!profile) return null

  if (profile.role !== 'admin') {
    redirect('/')
  }

  const { bills, payees } = await getBillsDashboardData()

  return <BillsClient initialBills={bills} initialPayees={payees} />
}
