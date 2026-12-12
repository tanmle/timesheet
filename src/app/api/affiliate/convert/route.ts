import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/utils/supabase/admin'
import { convertAffiliateText } from '@/utils/affiliate/service'

const requestSchema = z.object({
  text: z.string().trim().min(1, 'text or url is required').max(16_000),
  sub_id: z.string().trim().max(64).optional(),
})

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest()
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest()
  return crypto.timingSafeEqual(a, b)
}

export async function POST(req: Request) {
  const secret =
    process.env.AFFILIATE_API_SECRET || process.env.BANK_NOTIFICATION_SECRET
  if (!secret) {
    return NextResponse.json(
      { error: 'Affiliate endpoint secret is not configured' },
      { status: 500 }
    )
  }

  const authHeader = req.headers.get('authorization') ?? ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  const token = match ? match[1].trim() : null
  if (!token || !constantTimeMatch(token, secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid payload' },
      { status: 400 }
    )
  }

  const supabase = createAdminClient()
  const result = await convertAffiliateText(supabase, {
    text: parsed.data.text,
    subId: parsed.data.sub_id,
  })

  if (result.items.length === 0) {
    return NextResponse.json(
      { error: result.warnings[0] || 'No supported Shopee/Lazada links found' },
      { status: 400 }
    )
  }

  return NextResponse.json({
    affiliate_url: result.items[0].affiliate_url,
    converted_text: result.convertedText,
    count: result.items.length,
    warnings: result.warnings,
    items: result.items,
  })
}
