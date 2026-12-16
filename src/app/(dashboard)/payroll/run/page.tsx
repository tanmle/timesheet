import { createClient } from '@/utils/supabase/server'
import { getAuthUser } from '@/utils/getAuthUser'
import { redirect } from 'next/navigation'
import RunClient from './RunClient'
import { calculateEmployeeSelectedTotals, getBusinessDaysInMonth } from '@/utils/payroll'

export const dynamic = 'force-dynamic'

export default async function PayrollDetailsPage({ searchParams }: { searchParams: Promise<{ user_id?: string, month?: string, year?: string }> }) {
  const profile = await getAuthUser()
  if (!profile) redirect('/login')
  if (profile.role !== 'admin') redirect('/')

  const supabase = await createClient()

  const { user_id, month, year } = await searchParams
  
  let query = supabase
    .from('time_entries')
    .select('*, projects(name, rate, exchange_rate, pricing_type, fixed_price), profiles!inner(id, full_name, avatar_url, hourly_rate, exchange_rate, pricing_type, fixed_salary, employment_type, bank_name, bank_number)')
    .eq('is_paid', false)

  // Filter by user if provided
  if (user_id) query = query.eq('user_id', user_id)

  // Filter by month/year if provided
  if (month !== undefined && year !== undefined) {
    const m = parseInt(month)
    const y = parseInt(year)
    const firstDate = `${y}-${String(m + 1).padStart(2, '0')}-01`
    const lastDay = new Date(y, m + 1, 0).getDate()
    const lastDate = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
    
    query = query.gte('date', firstDate).lte('date', lastDate)
  }

  const { data: entries = [] } = await query.order('date', { ascending: true })
  
  const unpaidEntries = entries || []

  type EmployeeProfile = {
    id: string
    full_name: string
    avatar_url: string | null
    hourly_rate: number
    exchange_rate: number
    pricing_type?: string
    fixed_salary?: number
    employment_type?: string
    bank_name: string | null
    bank_number: string | null
  }
  type RunEntry = {
    id: string
    user_id: string
    date: string
    duration_minutes: number
    task_description: string
    projects: {
      name?: string
      rate?: number
      exchange_rate?: number | null
      pricing_type?: string
      fixed_price?: number
    } | null
    profiles: EmployeeProfile
  }
  type EmployeeGroup = {
    profile: EmployeeProfile
    totalHours: number
    totalAmountUSD: number
    totalAmountVND: number
    isFixed: boolean
    entries: RunEntry[]
  }

  // Group unpaid entries by employee in O(N), then compute totals once per employee
  const employeeData: Record<string, EmployeeGroup> = {}
  
  let businessDaysInMonth = 22 // default fallback
  if (month !== undefined && year !== undefined) {
    businessDaysInMonth = getBusinessDaysInMonth(parseInt(year), parseInt(month))
  }

  for (const entry of unpaidEntries) {
    const pId = entry.user_id
    if (!employeeData[pId]) {
      employeeData[pId] = {
        profile: entry.profiles,
        totalHours: 0,
        totalAmountUSD: 0,
        totalAmountVND: 0,
        isFixed: entry.profiles?.pricing_type === 'fixed',
        entries: [],
      }
    }
    employeeData[pId].entries.push(entry)
  }

  for (const emp of Object.values(employeeData)) {
    const { totalVND, totalHours } = calculateEmployeeSelectedTotals(
      emp.entries,
      emp.profile,
      businessDaysInMonth
    )
    const fallbackXRate = emp.profile?.exchange_rate || 25000
    emp.totalHours = totalHours
    emp.totalAmountVND = totalVND
    emp.totalAmountUSD = totalVND / fallbackXRate
  }

  return <RunClient employeeDataObj={employeeData} initialParams={{ user_id, month, year }} businessDaysInMonth={businessDaysInMonth} />
}
