import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params
  const supabase = createAdminClient()

  const { data: shot, error } = await supabase
    .from('project_screenshots')
    .select('storage_path, visibility, expires_at')
    .eq('short_code', code)
    .single()

  if (error || !shot) {
    return new NextResponse('Not Found', { status: 404 })
  }

  if (shot.expires_at && new Date(shot.expires_at).getTime() < Date.now()) {
    return new NextResponse('Link Expired', { status: 410 })
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from('project-screenshots')
    .createSignedUrl(shot.storage_path, 120)

  if (signErr || !signed?.signedUrl) {
    return new NextResponse('Failed to load image', { status: 500 })
  }

  return NextResponse.redirect(signed.signedUrl, {
    status: 302,
    headers: {
      'Cache-Control': 'private, max-age=60',
    },
  })
}
