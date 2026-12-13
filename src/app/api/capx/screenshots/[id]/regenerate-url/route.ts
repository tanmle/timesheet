import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import {
  buildScreenshotUrls,
  generateShortCode,
  resolvePublicOrigin,
  verifyCapxAuth,
} from '@/server/services/capx.service'

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = createAdminClient()
  const auth = await verifyCapxAuth(req, supabase)
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const newShortCode = generateShortCode(7)

  let query = supabase
    .from('project_screenshots')
    .update({ short_code: newShortCode })
    .eq('id', id)

  if (auth.userId) {
    query = query.eq('user_id', auth.userId)
  }

  const { data, error } = await query.select('id, short_code').single()
  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? 'Screenshot not found' },
      { status: 404 }
    )
  }

  const origin = resolvePublicOrigin(req)
  return NextResponse.json({
    id: data.id,
    ...buildScreenshotUrls(data.short_code, origin),
  })
}
