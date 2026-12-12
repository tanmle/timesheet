import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/utils/supabase/admin'
import { verifyBearerSecret } from '@/server/auth/apiAuth'
import { convertAffiliateText } from '@/server/services/affiliate.service'

const requestSchema = z.object({
  text: z.string().trim().min(1, 'text or url is required').max(16_000),
  sub_id: z.string().trim().max(64).optional(),
})

export async function POST(req: Request) {
  const auth = verifyBearerSecret(
    req,
    ['AFFILIATE_API_SECRET', 'BANK_NOTIFICATION_SECRET'],
    'Affiliate endpoint secret is not configured'
  )
  if (!auth.ok) return auth.response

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
