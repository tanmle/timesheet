import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { resolveCapxActor, resolvePublicOrigin } from '@/server/services/capx.service'

export const dynamic = 'force-dynamic'

type DropKind = 'text' | 'link' | 'image' | 'file'

function detectTextKind(text: string): DropKind {
  const trimmed = text.trim()
  if (/^https?:\/\/\S+$/i.test(trimmed)) return 'link'
  return 'text'
}

function inferMimeFromFilename(fileName: string, rawMime: string): string {
  if (rawMime && rawMime !== 'application/octet-stream') return rawMime
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    avif: 'image/avif',
    mp4: 'video/mp4',
    pdf: 'application/pdf',
  }
  return map[ext] || rawMime || 'application/octet-stream'
}

function deriveTitle(kind: DropKind, contentText: string | null, fileName: string | null): string {
  if (fileName) return fileName.slice(0, 120)
  if (!contentText) return 'Untitled Drop'
  const firstLine = contentText.trim().split(/\r?\n/)[0] ?? ''
  if (kind === 'link') {
    try {
      const u = new URL(firstLine)
      return `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 120)
    } catch {
      return firstLine.slice(0, 120)
    }
  }
  return firstLine.slice(0, 120) || 'Text Drop'
}

export async function GET(req: Request) {
  const admin = createAdminClient()
  const actor = await resolveCapxActor(req, admin)
  if (!actor.ok) return actor.response

  const { searchParams } = new URL(req.url)
  const kind = searchParams.get('kind')
  const q = searchParams.get('q')?.trim()
  const limitRaw = Number(searchParams.get('limit') ?? '40')
  const limit = Number.isFinite(limitRaw)
    ? Math.min(100, Math.max(1, Math.trunc(limitRaw)))
    : 40

  const nowIso = new Date().toISOString()
  let query = admin
    .from('capx_drops')
    .select(
      'id, device_name, kind, title, content_text, file_name, mime_type, size_bytes, burn_after_read, expires_at, created_at'
    )
    .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (actor.userId) {
    query = query.or(`user_id.eq.${actor.userId},user_id.is.null`)
  }
  if (kind && ['text', 'link', 'image', 'file'].includes(kind)) {
    query = query.eq('kind', kind)
  }
  if (q) {
    query = query.or(`title.ilike.%${q}%,content_text.ilike.%${q}%,file_name.ilike.%${q}%`)
  }

  const { data, error } = await query
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const origin = resolvePublicOrigin(req)
  const drops = (data ?? []).map((row) => ({
    ...row,
    file_url: row.file_name ? `${origin}/api/capx/drops/${row.id}/file` : null,
  }))

  return NextResponse.json(
    { count: drops.length, drops },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  )
}

export async function POST(req: Request) {
  const admin = createAdminClient()
  const actor = await resolveCapxActor(req, admin)
  if (!actor.ok) return actor.response

  const contentType = req.headers.get('content-type') || ''
  let deviceName = 'Web'
  let contentText: string | null = null
  let file: File | null = null
  let burnAfterRead = false
  let expiresInHours: number | null = null
  let explicitKind: DropKind | null = null

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData()
    deviceName = String(form.get('device_name') || 'Desktop').slice(0, 60)
    const rawText = form.get('content_text')
    contentText = typeof rawText === 'string' && rawText.length > 0 ? rawText : null
    const rawFile = form.get('file')
    if (rawFile instanceof File) file = rawFile
    burnAfterRead = String(form.get('burn_after_read') || 'false') === 'true'
    const exp = Number(form.get('expires_in_hours') || 0)
    expiresInHours = Number.isFinite(exp) && exp > 0 ? exp : null
    const k = String(form.get('kind') || '')
    if (['text', 'link', 'image', 'file'].includes(k)) explicitKind = k as DropKind
  } else {
    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }
    deviceName = String(body.device_name || 'Desktop').slice(0, 60)
    contentText = typeof body.content_text === 'string' ? body.content_text : null
    burnAfterRead = Boolean(body.burn_after_read)
    const exp = Number(body.expires_in_hours || 0)
    expiresInHours = Number.isFinite(exp) && exp > 0 ? exp : null
    if (typeof body.kind === 'string' && ['text', 'link', 'image', 'file'].includes(body.kind)) {
      explicitKind = body.kind as DropKind
    }
  }

  if (!file && (!contentText || !contentText.trim())) {
    return NextResponse.json({ error: 'Provide content_text or file' }, { status: 400 })
  }

  let kind: DropKind = explicitKind ?? 'text'
  let storagePath: string | null = null
  let fileBase64: string | null = null
  let fileName: string | null = null
  let mimeType: string | null = null
  let sizeBytes = contentText ? Buffer.byteLength(contentText, 'utf8') : 0

  if (file) {
    fileName = (file.name || 'drop.bin').slice(0, 200)
    mimeType = inferMimeFromFilename(fileName, file.type || 'application/octet-stream')
    kind = explicitKind ?? (mimeType.startsWith('image/') ? 'image' : 'file')
    const buf = Buffer.from(await file.arrayBuffer())
    sizeBytes = buf.byteLength

    const ext = fileName.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin'
    const ownerPrefix = actor.userId ?? 'shared'
    const month = new Date().toISOString().slice(0, 7)
    const candidatePath = `drops/${ownerPrefix}/${month}/${crypto.randomUUID()}.${ext}`

    const { error: uploadErr } = await admin.storage
      .from('project-screenshots')
      .upload(candidatePath, buf, { contentType: mimeType, upsert: true })

    if (!uploadErr) {
      storagePath = candidatePath
    } else if (buf.byteLength <= 3 * 1024 * 1024) {
      fileBase64 = buf.toString('base64')
    } else {
      return NextResponse.json(
        { error: `Storage upload failed: ${uploadErr.message}` },
        { status: 500 }
      )
    }
  } else if (contentText) {
    kind = explicitKind ?? detectTextKind(contentText)
  }

  const title = deriveTitle(kind, contentText, fileName)
  const expiresAt = expiresInHours
    ? new Date(Date.now() + expiresInHours * 3600_000).toISOString()
    : null

  const { data, error } = await admin
    .from('capx_drops')
    .insert({
      user_id: actor.userId,
      device_name: deviceName,
      kind,
      title,
      content_text: contentText,
      storage_path: storagePath,
      file_base64: fileBase64,
      file_name: fileName,
      mime_type: mimeType,
      size_bytes: sizeBytes,
      burn_after_read: burnAfterRead,
      expires_at: expiresAt,
    })
    .select(
      'id, device_name, kind, title, content_text, file_name, mime_type, size_bytes, burn_after_read, expires_at, created_at'
    )
    .single()

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to create drop' },
      { status: 500 }
    )
  }

  const origin = resolvePublicOrigin(req)
  return NextResponse.json(
    {
      ...data,
      file_url: data.file_name ? `${origin}/api/capx/drops/${data.id}/file` : null,
    },
    { status: 201 }
  )
}
