import { createClient } from '@/utils/supabase/server'
import { getAuthUser } from '@/utils/getAuthUser'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import DownloadPayslipButton from './DownloadPayslipButton'
import DeleteRunButton from './DeleteRunButton'
import { calculateEmployeeSelectedTotals } from '@/utils/payroll'
import { GlassButton } from '@/components/liquid-glass'

export const dynamic = 'force-dynamic'

export default async function PayrollDashboardPage() {
  const profile = await getAuthUser()
  if (!profile) redirect('/login')
  if (profile.role !== 'admin') redirect('/')

  const supabase = await createClient()

  // Parallelize payroll runs + unpaid entries fetch
  const [runsRes, unpaidRes] = await Promise.all([
    supabase
      .from('payroll')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('time_entries')
      .select('duration_minutes, date, user_id, projects(exchange_rate), profiles(hourly_rate, exchange_rate, pricing_type, fixed_salary)')
      .eq('is_paid', false),
  ])

  const runs = runsRes.data || []
  const unpaidEntries = unpaidRes.data || []
  const pendingPayroll = runs.find(r => r.status === 'draft')

  let unbilledHours = 0
  let unbilledAmountVND = 0

  type UnpaidEntry = {
    duration_minutes: number
    date: string
    user_id: string
    projects: { exchange_rate?: number | null } | null
    profiles: {
      hourly_rate?: number | null
      exchange_rate?: number | null
      pricing_type?: string | null
      fixed_salary?: number | null
    } | null
  }

  const userGroups = new Map<string, { profile: UnpaidEntry['profiles']; entries: UnpaidEntry[] }>()

  for (const entry of unpaidEntries as unknown as UnpaidEntry[]) {
    unbilledHours += entry.duration_minutes / 60
    const group = userGroups.get(entry.user_id) || { profile: entry.profiles, entries: [] }
    group.entries.push(entry)
    userGroups.set(entry.user_id, group)
  }

  for (const group of userGroups.values()) {
    unbilledAmountVND += calculateEmployeeSelectedTotals(group.entries, group.profile).totalVND
  }

  const pastRuns = runs.filter(r => r.status !== 'draft')
  const lastPaidMonth = runs.find(r => r.status === 'paid')?.month_name || 'N/A'

  return (
    <div className="flex flex-col gap-6 pb-24">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-bold tracking-tight text-white">Payroll History</h1>
        <p className="text-sm text-white/60">Track and manage your organization&apos;s payouts.</p>
      </header>

      {/* Hero Action Card */}
      <section
        aria-label="Current payroll status"
        className="flex flex-col items-center gap-5 rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-8 text-center"
      >
        <div className="flex flex-col items-center gap-2">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <h2 className="text-2xl font-bold tracking-tight text-white">
              {pendingPayroll ? pendingPayroll.month_name : 'Current Period'}
            </h2>
            <span className="rounded-full border border-amber-400/25 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
              Requires Action
            </span>
          </div>
          <p className="text-sm text-white/60">Unbilled hours are awaiting processing.</p>
        </div>

        <div className="tabular-nums text-4xl font-extrabold tracking-tight text-white">
          {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(unbilledAmountVND)}
        </div>

        <GlassButton
          asChild
          material="tinted"
          size="lg"
          className="bg-emerald-600 !text-white"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          }
        >
          <Link href="/payroll/run">Generate Payroll</Link>
        </GlassButton>
      </section>

      {/* Quick Stats Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">Pending Total</p>
          <p className="mt-1 tabular-nums text-xl font-bold text-emerald-400">
            {new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(unbilledAmountVND)}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">Unbilled Hrs</p>
          <p className="mt-1 tabular-nums text-xl font-bold text-white">{unbilledHours.toFixed(1)}h</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">Last Paid</p>
          <p className="mt-1 truncate text-xl font-bold text-teal-300">{lastPaidMonth}</p>
        </div>
      </div>

      {/* Past Payroll Runs */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white/60">Previous Runs</h3>
          <span className="text-xs text-white/40">{pastRuns.length} runs</span>
        </div>

        {pastRuns.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-white/50">
            No past payroll runs.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {pastRuns.map(run => (
              <div
                key={run.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/70">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="2" y="5" width="20" height="14" rx="2" />
                      <line x1="2" y1="10" x2="22" y2="10" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h4 className="truncate text-base font-semibold text-white">{run.month_name}</h4>
                    <p className="text-xs text-white/55">
                      {run.employee_count} Employees • {run.total_hours} hrs
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                  <div className="text-left sm:text-right">
                    <span className="block tabular-nums text-base font-bold text-white">
                      {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(run.total_amount)}
                    </span>
                    <span
                      className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                        run.status === 'paid'
                          ? 'border border-emerald-400/25 bg-emerald-500/15 text-emerald-300'
                          : 'border border-sky-400/25 bg-sky-500/15 text-sky-300'
                      }`}
                    >
                      {run.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <DownloadPayslipButton runId={run.id} />
                    <DeleteRunButton runId={run.id} monthName={run.month_name} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
