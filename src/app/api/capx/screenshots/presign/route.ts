import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/utils/supabase/admin'
import { verifyCapxAuth } from '@/server/services/capx.service'

const PresignSchema = z.object({
  project_slug: z.string().min(1).max(120),
  file_name: z.string().min(1).max(255),
  mime_type: z.enum(['image/webp', 'image/png', 'image/jpeg']).default('image/webp'),
})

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

  const parsed = PresignSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 }
    )
  }

  const { project_slug, file_name } = parsed.data
  const safeSlug = project_slug.replace(/[^a-z0-9-_]/gi, '-').toLowerCase()
  const ext = file_name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'webp'
  const month = new Date().toISOString().slice(0, 7)
  const ownerPrefix = auth.userId ?? 'shared'
  const storagePath = `${ownerPrefix}/${safeSlug}/${month}/${crypto.randomUUID()}.${ext}`

  const { data, error } = await supabase.storage
    .from('project-screenshots')
    .createSignedUploadUrl(storagePath)

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to create signed upload URL' },
      { status: 500 }
    )
  }

  return NextResponse.json({
    upload_url: data.signedUrl,
    storage_path: storagePath,
  })
}
