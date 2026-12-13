import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { verifyCapxAuth } from '@/server/services/capx.service'

export async function GET(req: Request) {
  const supabase = createAdminClient()
  const auth = await verifyCapxAuth(req, supabase)
  if (!auth.ok) return auth.response

  const { data, error } = await supabase
    .from('projects')
    .select('id, name, status')
    .eq('status', 'active')
    .order('name', { ascending: true })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json(data ?? [])
}
