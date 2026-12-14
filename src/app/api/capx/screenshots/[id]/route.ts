import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { createClient } from '@/utils/supabase/server'
import { verifyCapxAuth } from '@/server/services/capx.service'

async function resolveActorUserId(req: Request, admin: ReturnType<typeof createAdminClient>) {
  if (req.headers.get('authorization')) {
    const auth = await verifyCapxAuth(req, admin)
    if (!auth.ok) return { ok: false as const, response: auth.response }
    return { ok: true as const, userId: auth.userId }
  }

  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }
  return { ok: true as const, userId: user.id }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = createAdminClient()
  const actor = await resolveActorUserId(req, admin)
  if (!actor.ok) return actor.response

  const { id } = await context.params

  let selectQuery = admin
    .from('project_screenshots')
    .select('id, storage_path, base_storage_path')
    .eq('id', id)

  if (actor.userId) {
    selectQuery = selectQuery.or(`user_id.eq.${actor.userId},user_id.is.null`)
  }

  const { data: existing, error: findErr } = await selectQuery.single()
  if (findErr || !existing) {
    return NextResponse.json({ error: 'Screenshot not found' }, { status: 404 })
  }

  const pathsToRemove = [existing.storage_path, existing.base_storage_path].filter(
    (p): p is string => typeof p === 'string' && p.length > 0
  )
  if (pathsToRemove.length > 0) {
    await admin.storage.from('project-screenshots').remove(pathsToRemove)
  }

  let deleteQuery = admin.from('project_screenshots').delete().eq('id', id)
  if (actor.userId) {
    deleteQuery = deleteQuery.or(`user_id.eq.${actor.userId},user_id.is.null`)
  }

  const { error: delErr } = await deleteQuery
  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true, id })
}
