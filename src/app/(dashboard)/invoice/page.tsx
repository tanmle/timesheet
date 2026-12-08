import { getAuthUser } from '@/utils/getAuthUser'
import { createAdminClient } from '@/utils/supabase/admin'
import { getInvoiceDefaultsFromEnv } from '@/utils/invoiceConfig'
import { redirect } from 'next/navigation'
import { getNextInvoiceNumber, getInvoiceHistory } from './actions'
import InvoiceClient from './InvoiceClient'

export const dynamic = 'force-dynamic'

export default async function InvoicePage() {
  const profile = await getAuthUser()
  if (!profile) return null

  if (profile.role !== 'admin') {
    redirect('/')
  }

  const admin = createAdminClient()
  const [nextNumber, history, membersRes] = await Promise.all([
    getNextInvoiceNumber(),
    getInvoiceHistory(),
    admin.from('profiles').select('id, full_name').eq('status', 'active').order('full_name'),
  ])

  return (
    <InvoiceClient
      nextInvoiceNumber={nextNumber}
      invoiceHistory={history}
      defaults={getInvoiceDefaultsFromEnv()}
      members={membersRes.data || []}
    />
  )
}
