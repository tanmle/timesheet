import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import SettingsClient from './SettingsClient'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Settings - Personal Timesheet',
  description: 'Manage your personal profile, banking details, and password.',
}

export default async function SettingsPage() {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    redirect('/login')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select(
      'id, full_name, email, role, projects, hourly_rate, exchange_rate, pricing_type, fixed_salary, employment_type, bank_name, bank_number, status'
    )
    .eq('id', user.id)
    .single()

  const projectIds: string[] = Array.isArray(profile?.projects) ? profile.projects : []

  let assignedProjects: { id: string; name: string; status: string }[] = []
  if (projectIds.length > 0) {
    const { data: projData } = await supabase
      .from('projects')
      .select('id, name, status')
      .in('id', projectIds)
      .order('name')

    assignedProjects = projData || []
  }

  return (
    <SettingsClient
      profile={{
        id: user.id,
        full_name: profile?.full_name || '',
        email: profile?.email || user.email || '',
        role: profile?.role || 'user',
        hourly_rate: profile?.hourly_rate ?? 0,
        exchange_rate: profile?.exchange_rate ?? 25000,
        pricing_type: profile?.pricing_type || 'hourly',
        fixed_salary: profile?.fixed_salary ?? 0,
        employment_type: profile?.employment_type || 'full_time',
        bank_name: profile?.bank_name || '',
        bank_number: profile?.bank_number || '',
        status: profile?.status || 'active',
      }}
      assignedProjects={assignedProjects}
    />
  )
}
