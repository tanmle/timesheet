import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { resolveCapxActor } from '@/server/services/capx.service'

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = createAdminClient()
  const actor = await resolveCapxActor(req, admin)
  if (!actor.ok) return actor.response

  const { id } = await context.params

  let selectQuery = admin
    .from('capx_drops')
    .select('id, storage_path')
    .eq('id', id)

  if (actor.userId) {
    selectQuery = selectQuery.or(`user_id.eq.${actor.userId},user_id.is.null`)
  }

  const { data: existing } = await selectQuery.single()
  if (!existing) {
    return NextResponse.json({ error: 'Drop not found' }, { status: 404 })
  }

  if (existing.storage_path) {
    await admin.storage.from('project-screenshots').remove([existing.storage_path])
  }

  let delQuery = admin.from('capx_drops').delete().eq('id', id)
  if (actor.userId) {
    delQuery = delQuery.or(`user_id.eq.${actor.userId},user_id.is.null`)
  }

  const { error } = await delQuery
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true, id })
}
