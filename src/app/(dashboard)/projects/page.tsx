import { createClient } from '@/utils/supabase/server'
import { getAuthUser } from '@/utils/getAuthUser'
import { redirect } from 'next/navigation'
import { calculateEmployeeSelectedTotals } from '@/utils/payroll'
import ProjectClient from './ProjectClient'

export const dynamic = 'force-dynamic'

export default async function ProjectsPage() {
  const profile = await getAuthUser()
  if (!profile) redirect('/login')
  if (profile.role !== 'admin') redirect('/')

  const supabase = await createClient()
  
  // Fetch projects and only paid entries (minimal columns) to calculate economics
  const [projectsRes, paidEntriesRes] = await Promise.all([
    supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('time_entries')
      .select('project_id, user_id, date, duration_minutes, is_paid, profiles(hourly_rate, exchange_rate, pricing_type, fixed_salary)')
      .eq('is_paid', true),
  ])

  const projectsData = projectsRes.data || []
  const paidEntriesByProject = new Map<string, any[]>()
  for (const entry of paidEntriesRes.data || []) {
    const list = paidEntriesByProject.get(entry.project_id) || []
    list.push(entry)
    paidEntriesByProject.set(entry.project_id, list)
  }

  const projects = projectsData.map(project => {
    let actualHours = 0
    let totalRevenue = 0
    let totalPaid = 0

    const projXRate = project.exchange_rate || 25000
    const paidEntries = paidEntriesByProject.get(project.id) || []

    const entriesByUser = new Map<string, any[]>()
    for (const entry of paidEntries) {
      const hours = entry.duration_minutes / 60
      actualHours += hours
      // Revenue: hourly projects accumulate per entry; fixed uses flat amount
      if (project.pricing_type !== 'fixed') {
        totalRevenue += hours * (project.rate || 0) * projXRate
      }

      const group = entriesByUser.get(entry.user_id) || []
      group.push({ ...entry, projects: { exchange_rate: projXRate } })
      entriesByUser.set(entry.user_id, group)
    }

    // Cost: calculate both hourly and prorated fixed-salary members consistently with Reports
    for (const userEntries of entriesByUser.values()) {
      const profile = userEntries[0]?.profiles
      totalPaid += calculateEmployeeSelectedTotals(userEntries, profile).totalVND
    }

    // For fixed-price projects, revenue is the flat fixed_price (now in VND)
    if (project.pricing_type === 'fixed') {
      totalRevenue = project.fixed_price || 0
    }

    return {
      ...project,
      actualHours,
      totalRevenue,
      totalPaid,
      totalProfit: totalRevenue - totalPaid
    }
  })

  // Global totals
  const globalStats = {
    totalRevenue: projects.reduce((acc, p) => acc + p.totalRevenue, 0),
    totalPaid: projects.reduce((acc, p) => acc + p.totalPaid, 0),
    totalProfit: projects.reduce((acc, p) => acc + p.totalProfit, 0),
    totalHours: projects.reduce((acc, p) => acc + p.actualHours, 0)
  }

  return <ProjectClient projects={projects} globalStats={globalStats} />
}
