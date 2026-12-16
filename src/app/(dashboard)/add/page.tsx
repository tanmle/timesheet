import { createClient } from '@/utils/supabase/server'
import { getAuthUser } from '@/utils/getAuthUser'
import MonthlyTimesheetForm from './MonthlyTimesheetForm'

export default async function AddPage() {
  const user = await getAuthUser()
  if (!user) return null

  const supabase = await createClient()

  // Fetch profile projects + current month's time entries in parallel
  const projectIds = user.projects || []
  const now = new Date()
  const currentMonth = now.getMonth()
  const currentYear = now.getFullYear()
  const firstDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`
  const lastDay = new Date(currentYear, currentMonth + 1, 0).getDate()
  const lastDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

  const [projectsRes, entriesRes] = await Promise.all([
    projectIds.length > 0
      ? supabase
          .from('projects')
          .select('*')
          .in('id', projectIds)
          .eq('status', 'active')
      : Promise.resolve({ data: [] }),
    supabase
      .from('time_entries')
      .select('date, duration_minutes, project_id, is_paid')
      .eq('user_id', user.id)
      .gte('date', firstDate)
      .lte('date', lastDate),
  ])

  const activeProjects = projectsRes.data || []
  const timeEntries = entriesRes.data || []

  return (
    <>
      <div className="mb-6 animate-fade-in-up">
        <h1 className="text-xl font-bold tracking-tight text-white">Timesheet</h1>
        <p className="mt-1 text-sm text-white/60">Log your time across active projects.</p>
      </div>
      
      <MonthlyTimesheetForm 
        projects={activeProjects} 
        entries={timeEntries} 
        month={currentMonth} 
        year={currentYear}
        compensation={{
          pricing_type: user.pricing_type,
          hourly_rate: user.hourly_rate,
          fixed_salary: user.fixed_salary,
          exchange_rate: user.exchange_rate,
        }}
      />
    </>
  )
}
