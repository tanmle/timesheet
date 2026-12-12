import type { SupabaseClient } from '@supabase/supabase-js'
import { generateInvoicePdf } from '@/utils/generateInvoicePdf'
import { getInvoiceDefaultsFromEnv } from '@/utils/invoiceConfig'

export {
  EmptyWorklogError,
  generateInvoiceFromWorklog,
  type InvoiceFromWorklogOverrides,
  type InvoiceFromWorklogResult,
} from '@/utils/invoiceFromWorklog'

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

export async function listInvoices(
  supabase: SupabaseClient,
  filters: {
    limit: number
    isPaid?: boolean | null
    invoiceNumber?: number | null
  }
) {
  let query = supabase
    .from('invoices')
    .select(
      'id, invoice_number, sender_name, bill_to, invoice_date, date_range_str, items, subtotal, tax_rate, total, is_paid, created_at'
    )
    .order('invoice_number', { ascending: false })
    .limit(filters.limit)

  if (filters.isPaid === true) query = query.eq('is_paid', true)
  else if (filters.isPaid === false) query = query.eq('is_paid', false)

  if (filters.invoiceNumber) {
    query = query.eq('invoice_number', filters.invoiceNumber)
  }

  const { data, error } = await query
  if (error) throw new Error('Failed to load invoices')
  return data ?? []
}

export async function getInvoicePdfByIdOrNumber(
  supabase: SupabaseClient,
  idOrNumber: string
): Promise<
  | {
      found: true
      pdfBuffer: ArrayBuffer
      filename: string
      invoiceNumber: number
      total: number
    }
  | { found: false }
> {
  const isNumericId = /^\d+$/.test(idOrNumber)
  const query = supabase.from('invoices').select('*')
  const { data: invoice, error } = isNumericId
    ? await query.eq('invoice_number', Number(idOrNumber)).maybeSingle()
    : await query.eq('id', idOrNumber).maybeSingle()

  if (error) throw new Error('Failed to load invoice')
  if (!invoice) return { found: false }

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

  return {
    found: true,
    pdfBuffer,
    filename,
    invoiceNumber: Number(invoice.invoice_number),
    total: Number(invoice.total),
  }
}
