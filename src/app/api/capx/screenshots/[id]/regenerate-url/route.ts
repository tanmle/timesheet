import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { createClient } from '@/utils/supabase/server'
import {
  buildScreenshotUrls,
  generateShortCode,
  resolvePublicOrigin,
  verifyCapxAuth,
} from '@/server/services/capx.service'

async function resolveActor(req: Request, supabase: ReturnType<typeof createAdminClient>) {
  if (req.headers.get('authorization')) {
    const auth = await verifyCapxAuth(req, supabase)
    if (!auth.ok) return { ok: false as const, response: auth.response }
    return { ok: true as const, userId: auth.userId }
  }
  const sessionClient = await createClient()
  const {
    data: { user },
    error,
  } = await sessionClient.auth.getUser()
  if (error || !user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }
  return { ok: true as const, userId: user.id }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = createAdminClient()
  const auth = await resolveActor(req, supabase)
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const newShortCode = generateShortCode(7)

  let query = supabase
    .from('project_screenshots')
    .update({ short_code: newShortCode })
    .eq('id', id)

  if (auth.userId) {
    query = query.or(`user_id.eq.${auth.userId},user_id.is.null`)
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
