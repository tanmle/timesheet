import type { SupabaseClient } from '@supabase/supabase-js'
import { parseWorklogExcel } from '@/utils/parseWorklog'
import { generateInvoicePdf, type InvoiceData } from '@/utils/generateInvoicePdf'
import { getInvoiceDefaultsFromEnv } from '@/utils/invoiceConfig'

export interface InvoiceFromWorklogOverrides {
  invoiceNumber?: number
  invoiceDate?: Date
  hourlyRate?: number
  maxHours?: number
  taxRate?: number
  senderName?: string
  billTo?: string
}

export interface InvoiceFromWorklogResult {
  pdfBuffer: ArrayBuffer
  pdfFilename: string
  invoiceNumber: number
  subtotal: number
  total: number
  totalActualHours: number
  maxBillableHours: number
  saved: boolean
  dbError: string | null
}

export class EmptyWorklogError extends Error {
  constructor() {
    super('No worklog data found in the Excel file')
    this.name = 'EmptyWorklogError'
  }
}

export async function generateInvoiceFromWorklog(
  supabase: SupabaseClient,
  params: {
    arrayBuffer: ArrayBuffer
    filename?: string
    save?: boolean
    overrides?: InvoiceFromWorklogOverrides
  }
): Promise<InvoiceFromWorklogResult> {
  const defaults = getInvoiceDefaultsFromEnv()
  const projectMapping = defaults.projectMapping
  const senderName =
    params.overrides?.senderName || defaults.senderName || 'Sender'
  const billTo = params.overrides?.billTo || defaults.billTo || 'Client'
  const hourlyRate = params.overrides?.hourlyRate ?? defaults.hourlyRate
  const maxBillableHours =
    params.overrides?.maxHours ?? (defaults.maxBillableHours || Infinity)
  const taxRate = params.overrides?.taxRate ?? 0
  const bankDetails = defaults.bank

  const parsedData = parseWorklogExcel(params.arrayBuffer)
  if (parsedData.length === 0) {
    throw new EmptyWorklogError()
  }

  const userData = parsedData[0]
  let totalActualHours = 0
  let projects = userData.projects.map((p) => {
    totalActualHours += p.totalHours
    return {
      name: projectMapping[p.name] || p.name,
      actualHours: p.totalHours,
      billableHours: p.totalHours,
    }
  })

  if (totalActualHours > maxBillableHours) {
    const ratio = maxBillableHours / totalActualHours
    projects = projects.map((p) => ({
      ...p,
      billableHours: Math.round(p.actualHours * ratio * 100) / 100,
    }))
  }

  let dateRangeStr = ''
  let invoiceDate = params.overrides?.invoiceDate ?? new Date()
  const fileName = params.filename ?? ''
  const dateMatch = fileName.match(
    /(\d{2}\.\d{2}\.\d{4})_(\d{2}\.\d{2}\.\d{4})/
  )
  if (dateMatch) {
    dateRangeStr = `${dateMatch[1]}_${dateMatch[2]}`
    if (!params.overrides?.invoiceDate) {
      const [d, m, y] = dateMatch[2].split('.')
      invoiceDate = new Date(Number(y), Number(m) - 1, Number(d))
    }
  }

  let invoiceNumber = params.overrides?.invoiceNumber
  if (!invoiceNumber) {
    const { data: numData } = await supabase
      .from('invoices')
      .select('invoice_number')
      .order('invoice_number', { ascending: false })
      .limit(1)
    invoiceNumber =
      numData && numData.length > 0 ? Number(numData[0].invoice_number) + 1 : 1
  }

  const invoiceDataPayload: InvoiceData = {
    senderName,
    billTo,
    invoiceNumber,
    invoiceDate,
    dateRangeStr,
    items: projects.map((p) => ({
      name: p.name,
      quantity: p.billableHours,
      rate: hourlyRate,
    })),
    taxRate,
    bankDetails,
  }

  const pdfDoc = generateInvoicePdf(invoiceDataPayload)
  const pdfBuffer = pdfDoc.output('arraybuffer')

  const subtotal = invoiceDataPayload.items.reduce(
    (sum, i) => sum + i.quantity * i.rate,
    0
  )
  const total = subtotal * (1 + taxRate / 100)

  let saved = false
  let dbErrorMessage: string | null = null

  if (params.save !== false) {
    const { error: dbError } = await supabase.from('invoices').insert({
      invoice_number: invoiceNumber,
      sender_name: senderName,
      bill_to: billTo,
      invoice_date: invoiceDate.toISOString().split('T')[0],
      date_range_str: dateRangeStr,
      items: invoiceDataPayload.items.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        rate: i.rate,
        amount: i.quantity * i.rate,
      })),
      subtotal,
      tax_rate: taxRate,
      total,
      notes: `Bank Name: ${bankDetails.bankName}\nAddress: ${bankDetails.address}\nRouting Number: ${bankDetails.routingNumber}\nAccount Number: ${bankDetails.accountNumber}`,
      is_paid: false,
    })

    if (dbError) {
      dbErrorMessage = dbError.message
    } else {
      saved = true
    }
  }

  const pdfFilename = dateRangeStr
    ? `Khoa_Invoice_${dateRangeStr}.pdf`
    : `Khoa_Invoice_${invoiceDate.getTime()}.pdf`

  return {
    pdfBuffer,
    pdfFilename,
    invoiceNumber,
    subtotal,
    total,
    totalActualHours,
    maxBillableHours,
    saved,
    dbError: dbErrorMessage,
  }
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
