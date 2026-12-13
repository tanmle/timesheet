import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/utils/supabase/admin'
import {
  buildScreenshotUrls,
  generateShortCode,
  resolvePublicOrigin,
  verifyCapxAuth,
} from '@/server/services/capx.service'

const CreateScreenshotSchema = z.object({
  remote_project_id: z.string().uuid().nullable().optional(),
  project_slug: z.string().min(1).max(120).default('inbox'),
  project_name: z.string().min(1).max(120).default('Inbox'),
  storage_path: z.string().min(1),
  file_name: z.string().min(1).max(255),
  mime_type: z.string().default('image/webp'),
  size_bytes: z.number().int().positive(),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
  ocr_text: z.string().max(20000).nullable().optional(),
  visibility: z.enum(['unlisted', 'private']).default('unlisted'),
  expires_in_hours: z.number().int().positive().max(24 * 365).nullable().optional(),
})

export async function GET(req: Request) {
  const supabase = createAdminClient()
  const auth = await verifyCapxAuth(req, supabase)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const projectSlug = searchParams.get('project_slug')
  const q = searchParams.get('q')?.trim()
  const limitRaw = Number(searchParams.get('limit') ?? '30')
  const limit = Number.isFinite(limitRaw)
    ? Math.min(100, Math.max(1, Math.trunc(limitRaw)))
    : 30

  let query = supabase
    .from('project_screenshots')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (projectSlug) {
    query = query.eq('project_slug', projectSlug)
  }
  if (q) {
    query = query.or(`note.ilike.%${q}%,ocr_text.ilike.%${q}%`)
  }

  const { data, error } = await query
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const origin = resolvePublicOrigin(req)
  const items = (data ?? []).map((row) => ({
    ...row,
    ...buildScreenshotUrls(row.short_code, origin),
  }))

  return NextResponse.json({ count: items.length, screenshots: items })
}

export async function POST(req: Request) {
  const supabase = createAdminClient()
  const auth = await verifyCapxAuth(req, supabase)
  if (!auth.ok) return auth.response

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const parsed = CreateScreenshotSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 }
    )
  }

  const input = parsed.data
  const shortCode = generateShortCode(7)
  const expiresAt = input.expires_in_hours
    ? new Date(Date.now() + input.expires_in_hours * 3600_000).toISOString()
    : null

  const { data, error } = await supabase
    .from('project_screenshots')
    .insert({
      user_id: auth.userId,
      remote_project_id: input.remote_project_id ?? null,
      project_slug: input.project_slug,
      project_name: input.project_name,
      short_code: shortCode,
      visibility: input.visibility,
      expires_at: expiresAt,
      storage_path: input.storage_path,
      file_name: input.file_name,
      mime_type: input.mime_type,
      size_bytes: input.size_bytes,
      width: input.width ?? null,
      height: input.height ?? null,
      note: input.note ?? null,
      ocr_text: input.ocr_text ?? null,
    })
    .select('id, short_code')
    .single()

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to save screenshot metadata' },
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
