import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { verifyBearerSecret } from '@/server/auth/apiAuth'
import { getInvoicePdfByIdOrNumber } from '@/server/services/invoice.service'

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = verifyBearerSecret(
    req,
    ['INVOICE_API_SECRET', 'BANK_NOTIFICATION_SECRET'],
    'Invoice API secret is not configured'
  )
  if (!auth.ok) return auth.response

  const { id } = await context.params

  try {
    const supabase = createAdminClient()
    const res = await getInvoicePdfByIdOrNumber(supabase, id)
    if (!res.found) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
    }

    return new Response(res.pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${res.filename}"`,
        'X-Invoice-Number': String(res.invoiceNumber),
        'X-Invoice-Total': res.total.toFixed(2),
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'Failed to load invoice' },
      { status: 500 }
    )
  }
}
