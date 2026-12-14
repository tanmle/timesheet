import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'
import DropClient, { type DropItem, type DropKind } from './DropClient'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'CapX Drop - MyDay',
  description: 'Instant cross-device clipboard, links, text, and file drop.',
}

export default async function DropPage() {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    redirect('/login')
  }

  const admin = createAdminClient()
  const nowIso = new Date().toISOString()
  const { data } = await admin
    .from('capx_drops')
    .select(
      'id, device_name, kind, title, content_text, file_name, mime_type, size_bytes, burn_after_read, expires_at, created_at'
    )
    .or(`user_id.eq.${user.id},user_id.is.null`)
    .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
    .order('created_at', { ascending: false })
    .limit(60)

  const hdrs = await headers()
  const proto = hdrs.get('x-forwarded-proto') ?? 'https'
  const host = hdrs.get('x-forwarded-host') ?? hdrs.get('host') ?? 'www.myday.io.vn'
  const origin = `${proto}://${host}`

  const drops: DropItem[] = (data ?? []).map((row) => ({
    id: String(row.id),
    device_name: String(row.device_name || 'Desktop'),
    kind: (['text', 'link', 'image', 'file'].includes(String(row.kind))
      ? String(row.kind)
      : 'text') as DropKind,
    title: typeof row.title === 'string' ? row.title : null,
    content_text: typeof row.content_text === 'string' ? row.content_text : null,
    file_name: typeof row.file_name === 'string' ? row.file_name : null,
    mime_type: typeof row.mime_type === 'string' ? row.mime_type : null,
    size_bytes: typeof row.size_bytes === 'number' ? row.size_bytes : 0,
    burn_after_read: Boolean(row.burn_after_read),
    expires_at: typeof row.expires_at === 'string' ? row.expires_at : null,
    created_at: String(row.created_at),
    file_url: row.file_name ? `${origin}/api/capx/drops/${row.id}/file` : null,
  }))

  return <DropClient initialDrops={drops} />
}
