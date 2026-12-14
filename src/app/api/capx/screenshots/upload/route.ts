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
  const baseFile = formData.get('base_file')
  const annotationsRaw = formData.get('annotations_json')
  let annotationsJson: unknown[] = []
  if (typeof annotationsRaw === 'string' && annotationsRaw.trim()) {
    try {
      const parsed = JSON.parse(annotationsRaw)
      if (Array.isArray(parsed)) annotationsJson = parsed
    } catch {
      annotationsJson = []
    }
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
  const ocrRaw = formData.get('ocr_text')
  const ocrText =
    typeof ocrRaw === 'string' && ocrRaw.trim() ? ocrRaw.trim().slice(0, 20000) : null
  const expiresHoursRaw = Number(formData.get('expires_in_hours') || 0)
  const expiresAt =
    Number.isFinite(expiresHoursRaw) && expiresHoursRaw > 0
      ? new Date(Date.now() + expiresHoursRaw * 3600_000).toISOString()
      : null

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

  // Fallback to inline base64 in Postgres if self-hosted Storage volume lacks xattr support.
  const finalStoragePath = uploadErr ? null : storagePath
  const imageBase64 = uploadErr ? buffer.toString('base64') : null

  let baseStoragePath: string | null = null
  let baseImageBase64: string | null = null
  if (baseFile instanceof File) {
    const baseBuf = Buffer.from(await baseFile.arrayBuffer())
    const basePath = `${ownerPrefix}/${projectSlug}/${month}/${crypto.randomUUID()}_base.${ext}`
    const { error: baseErr } = await supabase.storage
      .from('project-screenshots')
      .upload(basePath, baseBuf, { contentType: mimeType, upsert: true })
    if (!baseErr) {
      baseStoragePath = basePath
    } else {
      baseImageBase64 = baseBuf.toString('base64')
    }
  }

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
      storage_path: finalStoragePath,
      image_base64: imageBase64,
      base_storage_path: baseStoragePath,
      base_image_base64: baseImageBase64,
      annotations_json: annotationsJson,
      file_name: file.name || `capx.${ext}`,
      mime_type: mimeType,
      size_bytes: buffer.byteLength,
      width,
      height,
      note,
      ocr_text: ocrText,
      expires_at: expiresAt,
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
