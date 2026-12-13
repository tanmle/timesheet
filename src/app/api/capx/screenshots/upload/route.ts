import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import {
  buildScreenshotUrls,
  generateShortCode,
  resolvePublicOrigin,
  verifyCapxAuth,
} from '@/server/services/capx.service'

export async function POST(req: Request) {
  const supabase = createAdminClient()
  const auth = await verifyCapxAuth(req, supabase)
  if (!auth.ok) return auth.response

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Expected multipart/form-data' }, { status: 400 })
  }

  const file = formData.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Missing file field' }, { status: 400 })
  }

  const projectSlug = String(formData.get('project_slug') || 'inbox')
    .replace(/[^a-z0-9-_]/gi, '-')
    .toLowerCase()
  const projectName = String(formData.get('project_name') || 'Inbox').slice(0, 120)
  const remoteProjectIdRaw = formData.get('remote_project_id')
  const remoteProjectId =
    typeof remoteProjectIdRaw === 'string' && remoteProjectIdRaw.trim().length > 0
      ? remoteProjectIdRaw.trim()
      : null
  const width = Number(formData.get('width') || 0) || null
  const height = Number(formData.get('height') || 0) || null
  const noteRaw = formData.get('note')
  const note = typeof noteRaw === 'string' && noteRaw.trim() ? noteRaw.trim().slice(0, 1000) : null

  const mimeType = file.type || 'image/webp'
  const ext = file.name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'webp'
  const month = new Date().toISOString().slice(0, 7)
  const ownerPrefix = auth.userId ?? 'shared'
  const storagePath = `${ownerPrefix}/${projectSlug}/${month}/${crypto.randomUUID()}.${ext}`

  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  const { error: uploadErr } = await supabase.storage
    .from('project-screenshots')
    .upload(storagePath, buffer, {
      contentType: mimeType,
      upsert: true,
    })

  // Fallback to inline base64 in Postgres if Storage backend fails (e.g. xattr unsupported).
  const storedInBucket = !uploadErr
  const imageBase64 = storedInBucket ? null : buffer.toString('base64')

  const shortCode = generateShortCode(7)
  const { data, error: dbErr } = await supabase
    .from('project_screenshots')
    .insert({
      user_id: auth.userId,
      remote_project_id: remoteProjectId,
      project_slug: projectSlug,
      project_name: projectName,
      short_code: shortCode,
      visibility: 'unlisted',
      storage_path: storedInBucket ? storagePath : null,
      image_base64: imageBase64,
      file_name: file.name || `capx.${ext}`,
      mime_type: mimeType,
      size_bytes: buffer.byteLength,
      width,
      height,
      note,
    })
    .select('id, short_code')
    .single()

  if (dbErr || !data) {
    return NextResponse.json(
      { error: dbErr?.message ?? 'Failed to save screenshot metadata' },
      { status: 500 }
    )
  }

  const origin = resolvePublicOrigin(req)
  return NextResponse.json(
    {
      id: data.id,
      ...buildScreenshotUrls(data.short_code, origin),
    },
    { status: 201 }
  )
}
