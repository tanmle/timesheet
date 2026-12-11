import { redirect } from 'next/navigation'
import { getAuthUser } from '@/utils/getAuthUser'
import { getBillsDashboardData } from './actions'
import BillsClient from './BillsClient'

export const dynamic = 'force-dynamic'

export default async function BillsPage({
  searchParams,
}: {
  searchParams: Promise<{
    code?: string
    quickPay?: string
    bank?: string
    account?: string
    amount?: string
    note?: string
    auto?: string
  }>
}) {
  const profile = await getAuthUser()
  if (!profile) return null

  if (profile.role !== 'admin') {
    redirect('/')
  }

  const [{ bills, payees }, params] = await Promise.all([
    getBillsDashboardData(),
    searchParams,
  ])

  const parsedAmount = params.amount ? Number(params.amount) : null
  const draftKey =
    params.quickPay || params.account || params.code
      ? `${params.quickPay ?? ''}-${params.bank ?? ''}-${params.account ?? ''}-${params.amount ?? ''}-${params.code ?? ''}`
      : 'default'

  return (
    <BillsClient
      key={draftKey}
      initialBills={bills}
      initialPayees={payees}
      initialSearchCode={params.code}
      initialQuickPayId={params.quickPay}
      initialCommandDraft={{
        quickPayId: params.quickPay ?? null,
        bankCode: params.bank ?? null,
        accountNumber: params.account ?? null,
        amountVND:
          parsedAmount && Number.isFinite(parsedAmount) && parsedAmount > 0
            ? parsedAmount
            : null,
        note: params.note ?? null,
        auto: params.auto === '1',
      }}
    />
  )
}
