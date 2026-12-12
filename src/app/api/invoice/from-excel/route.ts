import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import {
  EmptyWorklogError,
  generateInvoiceFromWorklog,
  type InvoiceFromWorklogOverrides,
} from '@/utils/invoiceFromWorklog'

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 // 5 MB

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest()
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest()
  return crypto.timingSafeEqual(a, b)
}

function parseOptionalNumber(
  raw: FormDataEntryValue | null,
  field: string,
  { integer = false, min = 0 }: { integer?: boolean; min?: number } = {}
): { value?: number; error?: string } {
  if (raw === null) return {}
  if (typeof raw !== 'string') return { error: `${field} must be a string` }
  const trimmed = raw.trim()
  if (!trimmed) return {}
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num < min || (integer && !Number.isInteger(num))) {
    return { error: `Invalid ${field}` }
  }
  return { value: num }
}

function parseOptionalDate(raw: FormDataEntryValue | null): {
  value?: Date
  error?: string
} {
  if (raw === null) return {}
  if (typeof raw !== 'string') return { error: 'date must be a string' }
  const trimmed = raw.trim()
  if (!trimmed) return {}

  // Support YYYY-MM-DD cleanly without UTC-shift surprises
  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (ymd) {
    const d = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))
    if (Number.isNaN(d.getTime())) return { error: 'Invalid date' }
    return { value: d }
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    return { error: 'Invalid date format (use YYYY-MM-DD or ISO 8601)' }
  }
  return { value: parsed }
}

export async function POST(req: Request) {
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

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json(
      { error: 'Expected multipart/form-data request' },
      { status: 400 }
    )
  }

  const fileEntry = formData.get('file')
  if (!fileEntry || typeof fileEntry === 'string') {
    return NextResponse.json(
      { error: 'Missing required multipart field: file' },
      { status: 400 }
    )
  }

  const filename = fileEntry.name || 'worklog.xlsx'
  if (!filename.toLowerCase().endsWith('.xlsx') && !filename.toLowerCase().endsWith('.xls')) {
    return NextResponse.json(
      { error: 'Invalid file type. Expected .xlsx or .xls' },
      { status: 400 }
    )
  }

  if (fileEntry.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: 'File exceeds 5 MB limit' },
      { status: 413 }
    )
  }

  const saveRaw = formData.get('save')
  const save =
    typeof saveRaw === 'string' && saveRaw.trim().toLowerCase() === 'false'
      ? false
      : true

  const invNumRes = parseOptionalNumber(
    formData.get('invoice_number'),
    'invoice_number',
    { integer: true, min: 1 }
  )
  if (invNumRes.error) {
    return NextResponse.json({ error: invNumRes.error }, { status: 400 })
  }

  const dateRes = parseOptionalDate(formData.get('date'))
  if (dateRes.error) {
    return NextResponse.json({ error: dateRes.error }, { status: 400 })
  }

  const rateRes = parseOptionalNumber(formData.get('hourly_rate'), 'hourly_rate', {
    min: 0,
  })
  if (rateRes.error) {
    return NextResponse.json({ error: rateRes.error }, { status: 400 })
  }

  const maxHrsRes = parseOptionalNumber(formData.get('max_hours'), 'max_hours', {
    min: 0.01,
  })
  if (maxHrsRes.error) {
    return NextResponse.json({ error: maxHrsRes.error }, { status: 400 })
  }

  const taxRes = parseOptionalNumber(formData.get('tax_rate'), 'tax_rate', {
    min: 0,
  })
  if (taxRes.error) {
    return NextResponse.json({ error: taxRes.error }, { status: 400 })
  }

  const senderRaw = formData.get('sender_name')
  const billToRaw = formData.get('bill_to')

  const overrides: InvoiceFromWorklogOverrides = {
    invoiceNumber: invNumRes.value,
    invoiceDate: dateRes.value,
    hourlyRate: rateRes.value,
    maxHours: maxHrsRes.value,
    taxRate: taxRes.value,
    senderName:
      typeof senderRaw === 'string' && senderRaw.trim()
        ? senderRaw.trim()
        : undefined,
    billTo:
      typeof billToRaw === 'string' && billToRaw.trim()
        ? billToRaw.trim()
        : undefined,
  }

  try {
    const arrayBuffer = await fileEntry.arrayBuffer()
    const supabase = createAdminClient()
    const result = await generateInvoiceFromWorklog(supabase, {
      arrayBuffer,
      filename,
      save,
      overrides,
    })

    return new Response(result.pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${result.pdfFilename}"`,
        'X-Invoice-Number': String(result.invoiceNumber),
        'X-Invoice-Total': result.total.toFixed(2),
        'X-Invoice-Saved': String(result.saved),
      },
    })
  } catch (err) {
    if (err instanceof EmptyWorklogError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    console.error('Invoice from-excel generation failed:', err)
    return NextResponse.json(
      { error: 'Failed to generate invoice PDF' },
      { status: 500 }
    )
  }
}
