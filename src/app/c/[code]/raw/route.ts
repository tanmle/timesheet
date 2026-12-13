import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params
  const url = new URL(req.url)
  const wantBase = url.searchParams.get('base') === '1'
  const supabase = createAdminClient()

  const { data: shot, error } = await supabase
    .from('project_screenshots')
    .select(
      'storage_path, image_base64, base_storage_path, base_image_base64, mime_type, visibility, expires_at'
    )
    .eq('short_code', code)
    .single()

  if (error || !shot) {
    return new NextResponse('Not Found', { status: 404 })
  }

  if (shot.expires_at && new Date(shot.expires_at).getTime() < Date.now()) {
    return new NextResponse('Link Expired', { status: 410 })
  }

  const inlineB64 =
    wantBase && shot.base_image_base64
      ? shot.base_image_base64
      : shot.image_base64

  if (inlineB64) {
    const buffer = Buffer.from(inlineB64, 'base64')
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': shot.mime_type || 'image/webp',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  }

  const targetPath =
    wantBase && shot.base_storage_path
      ? shot.base_storage_path
      : shot.storage_path

  if (!targetPath) {
    return new NextResponse('Image data missing', { status: 404 })
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from('project-screenshots')
    .createSignedUrl(targetPath, 120)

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
