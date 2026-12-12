import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest()
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest()
  return crypto.timingSafeEqual(a, b)
}

function isAuthorized(req: Request): { ok: true } | { ok: false; status: 401 | 500; error: string } {
  const secret =
    process.env.INVOICE_API_SECRET || process.env.BANK_NOTIFICATION_SECRET
  if (!secret) {
    return {
      ok: false,
      status: 500,
      error: 'Invoice API secret is not configured',
    }
  }
  const authHeader = req.headers.get('authorization') ?? ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  const token = match ? match[1].trim() : null
  if (!token || !constantTimeMatch(token, secret)) {
    return { ok: false, status: 401, error: 'Unauthorized' }
  }
  return { ok: true }
}

export async function GET(req: Request) {
  const auth = isAuthorized(req)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const { searchParams } = new URL(req.url)
  const limitRaw = Number(searchParams.get('limit') ?? '20')
  const limit = Number.isFinite(limitRaw)
    ? Math.min(100, Math.max(1, Math.trunc(limitRaw)))
    : 20

  const isPaidParam = searchParams.get('is_paid')
  const invNumberParam = searchParams.get('invoice_number')

  const supabase = createAdminClient()
  let query = supabase
    .from('invoices')
    .select(
      'id, invoice_number, sender_name, bill_to, invoice_date, date_range_str, items, subtotal, tax_rate, total, is_paid, created_at'
    )
    .order('invoice_number', { ascending: false })
    .limit(limit)

  if (isPaidParam === 'true') query = query.eq('is_paid', true)
  else if (isPaidParam === 'false') query = query.eq('is_paid', false)

  if (invNumberParam) {
    const num = Number(invNumberParam)
    if (!Number.isInteger(num) || num < 1) {
      return NextResponse.json(
        { error: 'Invalid invoice_number' },
        { status: 400 }
      )
    }
    query = query.eq('invoice_number', num)
  }

  const { data, error } = await query
  if (error) {
    return NextResponse.json(
      { error: 'Failed to load invoices' },
      { status: 500 }
    )
  }

  return NextResponse.json({
    count: data?.length ?? 0,
    invoices: data ?? [],
  })
}
