import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { resolveShortLinkAndTrackClick } from '@/server/services/affiliate.service'

export const dynamic = 'force-dynamic'

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params
  const targetUrl = await resolveShortLinkAndTrackClick(
    createAdminClient(),
    code,
    {
      referer: req.headers.get('referer'),
      userAgent: req.headers.get('user-agent'),
    }
  )

  if (!targetUrl) {
    return NextResponse.redirect(new URL('/aff', req.url), { status: 302 })
  }

  return NextResponse.redirect(targetUrl, {
    status: 302,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  })
}
