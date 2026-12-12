import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { verifyBearerSecret } from '@/server/auth/apiAuth'
import { listInvoices } from '@/server/services/invoice.service'

export async function GET(req: Request) {
  const auth = verifyBearerSecret(
    req,
    ['INVOICE_API_SECRET', 'BANK_NOTIFICATION_SECRET'],
    'Invoice API secret is not configured'
  )
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const limitRaw = Number(searchParams.get('limit') ?? '20')
  const limit = Number.isFinite(limitRaw)
    ? Math.min(100, Math.max(1, Math.trunc(limitRaw)))
    : 20

  const isPaidParam = searchParams.get('is_paid')
  const isPaid =
    isPaidParam === 'true' ? true : isPaidParam === 'false' ? false : null

  const invNumberParam = searchParams.get('invoice_number')
  let invoiceNumber: number | null = null
  if (invNumberParam) {
    const num = Number(invNumberParam)
    if (!Number.isInteger(num) || num < 1) {
      return NextResponse.json(
        { error: 'Invalid invoice_number' },
        { status: 400 }
      )
    }
    invoiceNumber = num
  }

  try {
    const supabase = createAdminClient()
    const invoices = await listInvoices(supabase, {
      limit,
      isPaid,
      invoiceNumber,
    })
    return NextResponse.json({ count: invoices.length, invoices })
  } catch {
    return NextResponse.json(
      { error: 'Failed to load invoices' },
      { status: 500 }
    )
  }
}
