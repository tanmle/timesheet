import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { createClient as createSessionClient } from '@/utils/supabase/server'
import {
  buildScreenshotUrls,
  resolvePublicOrigin,
  verifyCapxAuth,
} from '@/server/services/capx.service'

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params
  const supabaseAdmin = createAdminClient()
  const { data: shot, error } = await supabaseAdmin
    .from('project_screenshots')
    .select('id, project_slug, project_name, width, height, annotations_json, base_storage_path, base_image_base64')
    .eq('short_code', code)
    .single()

  if (error || !shot) {
    return NextResponse.json({ error: 'Screenshot not found' }, { status: 404 })
  }

  const origin = resolvePublicOrigin(req)
  const hasBase = Boolean(shot.base_storage_path || shot.base_image_base64)
  return NextResponse.json({
    id: shot.id,
    project_slug: shot.project_slug,
    project_name: shot.project_name,
    width: shot.width,
    height: shot.height,
    annotations: Array.isArray(shot.annotations_json) ? shot.annotations_json : [],
    base_url: `${origin}/c/${code}/raw${hasBase ? '?base=1' : ''}`,
    raw_url: `${origin}/c/${code}/raw`,
  })
}

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params
  const supabaseAdmin = createAdminClient()

  // Allow either CapX Bearer token OR logged-in web session cookie
  let authorized = false
  if (req.headers.get('authorization')) {
    const auth = await verifyCapxAuth(req, supabaseAdmin)
    authorized = auth.ok
  }
  if (!authorized) {
    const sessionClient = await createSessionClient()
    const { data } = await sessionClient.auth.getUser()
    if (data.user) authorized = true
  }
  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized: please sign in to save changes' }, { status: 401 })
  }

  const { data: existing, error: findErr } = await supabaseAdmin
    .from('project_screenshots')
    .select('id, user_id, project_slug, storage_path, file_name')
    .eq('short_code', code)
    .single()

  if (findErr || !existing) {
    return NextResponse.json({ error: 'Screenshot not found' }, { status: 404 })
  }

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

  const width = Number(formData.get('width') || 0) || null
  const height = Number(formData.get('height') || 0) || null
  const annotationsRaw = formData.get('annotations_json')
  let annotationsJson: unknown[] | undefined
  if (typeof annotationsRaw === 'string' && annotationsRaw.trim()) {
    try {
      const parsed = JSON.parse(annotationsRaw)
      if (Array.isArray(parsed)) annotationsJson = parsed
    } catch {
      // ignore invalid json
    }
  }
  const mimeType = file.type || 'image/webp'
  const ext = file.name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'webp'
  const month = new Date().toISOString().slice(0, 7)
  const ownerPrefix = existing.user_id ?? 'shared'
  const storagePath =
    existing.storage_path || `${ownerPrefix}/${existing.project_slug}/${month}/${crypto.randomUUID()}.${ext}`

  const buffer = Buffer.from(await file.arrayBuffer())
  const { error: uploadErr } = await supabaseAdmin.storage
    .from('project-screenshots')
    .upload(storagePath, buffer, {
      contentType: mimeType,
      upsert: true,
    })

  const finalStoragePath = uploadErr ? null : storagePath
  const imageBase64 = uploadErr ? buffer.toString('base64') : null

  const updatePayload: Record<string, unknown> = {
    storage_path: finalStoragePath,
    image_base64: imageBase64,
    mime_type: mimeType,
    size_bytes: buffer.byteLength,
    width,
    height,
  }
  if (annotationsJson !== undefined) {
    updatePayload.annotations_json = annotationsJson
  }

  const { error: updateErr } = await supabaseAdmin
    .from('project_screenshots')
    .update(updatePayload)
    .eq('id', existing.id)

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 })
  }

  const origin = resolvePublicOrigin(req)
  return NextResponse.json({
    id: existing.id,
    ...buildScreenshotUrls(code, origin),
  })
}
