import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { resolveCapxActor } from '@/server/services/capx.service'

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = createAdminClient()
  const actor = await resolveCapxActor(req, admin)
  if (!actor.ok) return actor.response

  const { id } = await context.params
  const url = new URL(req.url)
  const wantDownload = url.searchParams.get('download') === '1'
  const consume = url.searchParams.get('consume') === '1'

  let query = admin
    .from('capx_drops')
    .select('id, storage_path, file_base64, file_name, mime_type, burn_after_read, expires_at')
    .eq('id', id)

  if (actor.userId) {
    query = query.or(`user_id.eq.${actor.userId},user_id.is.null`)
  }

  const { data: drop, error } = await query.single()
  if (error || !drop) {
    return NextResponse.json({ error: 'Drop not found' }, { status: 404 })
  }

  if (drop.expires_at && new Date(drop.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: 'Drop expired' }, { status: 410 })
  }

  let buffer: Buffer | null = null
  if (drop.file_base64) {
    buffer = Buffer.from(drop.file_base64, 'base64')
  } else if (drop.storage_path) {
    const { data: blob, error: dlErr } = await admin.storage
      .from('project-screenshots')
      .download(drop.storage_path)
    if (!dlErr && blob) {
      buffer = Buffer.from(await blob.arrayBuffer())
    }
  }

  if (!buffer) {
    return NextResponse.json({ error: 'File unavailable' }, { status: 404 })
  }

  if (consume && drop.burn_after_read) {
    if (drop.storage_path) {
      await admin.storage.from('project-screenshots').remove([drop.storage_path])
    }
    await admin.from('capx_drops').delete().eq('id', drop.id)
  }

  const fileName = (drop.file_name || 'drop.bin').replace(/"/g, '')
  const headers: Record<string, string> = {
    'Content-Type': drop.mime_type || 'application/octet-stream',
    'Cache-Control': 'private, max-age=60',
  }
  if (wantDownload) {
    headers['Content-Disposition'] = `attachment; filename="${fileName}"`
  }

  return new NextResponse(new Uint8Array(buffer), { status: 200, headers })
}
