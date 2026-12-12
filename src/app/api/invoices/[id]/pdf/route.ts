import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { generateInvoicePdf } from '@/utils/generateInvoicePdf'
import { getInvoiceDefaultsFromEnv } from '@/utils/invoiceConfig'

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest()
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest()
  return crypto.timingSafeEqual(a, b)
}

function parseBankFromNotes(notes: string | null | undefined) {
  const fallback = getInvoiceDefaultsFromEnv().bank
  if (!notes) return fallback

  const readField = (label: string) => {
    const m = notes.match(new RegExp(`^${label}:\\s*(.+)$`, 'im'))
    return m?.[1]?.trim() || ''
  }

  return {
    bankName: readField('Bank Name') || fallback.bankName,
    address: readField('Address') || fallback.address,
    routingNumber: readField('Routing Number') || fallback.routingNumber,
    accountNumber: readField('Account Number') || fallback.accountNumber,
  }
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const secret =
    process.env.INVOICE_API_SECRET || process.env.BANK_NOTIFICATION_SECRET
  if (!secret) {
    return NextResponse.json(
      { error: 'Invoice API secret is not configured' },
      { status: 500 }
    )
  }

  const authHeader = req.headers.get('authorization') ?? ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  const token = match ? match[1].trim() : null
  if (!token || !constantTimeMatch(token, secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await context.params
  const supabase = createAdminClient()

  const isNumericId = /^\d+$/.test(id)
  const query = supabase.from('invoices').select('*')
  const { data: invoice, error } = isNumericId
    ? await query.eq('invoice_number', Number(id)).maybeSingle()
    : await query.eq('id', id).maybeSingle()

  if (error) {
    return NextResponse.json(
      { error: 'Failed to load invoice' },
      { status: 500 }
    )
  }
  if (!invoice) {
    return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
  }

  const items = Array.isArray(invoice.items)
    ? (invoice.items as { name: string; quantity: number; rate: number }[])
    : []

  const [y, m, d] = String(invoice.invoice_date).split('-').map(Number)
  const invoiceDate =
    y && m && d ? new Date(y, m - 1, d) : new Date(invoice.created_at)

  const pdfDoc = generateInvoicePdf({
    senderName: invoice.sender_name,
    billTo: invoice.bill_to,
    invoiceNumber: Number(invoice.invoice_number),
    invoiceDate,
    dateRangeStr: invoice.date_range_str || undefined,
    items: items.map((i) => ({
      name: String(i.name),
      quantity: Number(i.quantity),
      rate: Number(i.rate),
    })),
    taxRate: Number(invoice.tax_rate) || 0,
    bankDetails: parseBankFromNotes(invoice.notes),
  })

  const pdfBuffer = pdfDoc.output('arraybuffer')
  const filename = invoice.date_range_str
    ? `Khoa_Invoice_${invoice.date_range_str}.pdf`
    : `Khoa_Invoice_${invoice.invoice_number}.pdf`

  return new Response(pdfBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Invoice-Number': String(invoice.invoice_number),
      'X-Invoice-Total': Number(invoice.total).toFixed(2),
    },
  })
}
