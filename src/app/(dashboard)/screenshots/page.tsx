import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'
import ScreenshotsClient, { type ScreenshotItem } from './ScreenshotsClient'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Screenshots - MyDay',
  description: 'CapX screenshot gallery with OCR search, project filters, and link management.',
}

export default async function ScreenshotsPage() {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    redirect('/login')
  }

  const admin = createAdminClient()
  const { data } = await admin
    .from('project_screenshots')
    .select(
      'id, short_code, project_slug, project_name, mime_type, width, height, size_bytes, note, ocr_text, expires_at, created_at'
    )
    .or(`user_id.eq.${user.id},user_id.is.null`)
    .order('created_at', { ascending: false })
    .limit(200)

  const hdrs = await headers()
  const proto = hdrs.get('x-forwarded-proto') ?? 'https'
  const host = hdrs.get('x-forwarded-host') ?? hdrs.get('host') ?? 'www.myday.io.vn'
  const origin = `${proto}://${host}`

  const screenshots: ScreenshotItem[] = (data ?? []).map((row) => ({
    id: String(row.id),
    short_code: String(row.short_code),
    project_slug: String(row.project_slug || 'inbox'),
    project_name: String(row.project_name || row.project_slug || 'Inbox'),
    mime_type: typeof row.mime_type === 'string' ? row.mime_type : 'image/webp',
    width: typeof row.width === 'number' ? row.width : null,
    height: typeof row.height === 'number' ? row.height : null,
    size_bytes: typeof row.size_bytes === 'number' ? row.size_bytes : 0,
    note: typeof row.note === 'string' ? row.note : null,
    ocr_text: typeof row.ocr_text === 'string' ? row.ocr_text : null,
    expires_at: typeof row.expires_at === 'string' ? row.expires_at : null,
    created_at: String(row.created_at),
  }))

  return <ScreenshotsClient initialScreenshots={screenshots} origin={origin} />
}
