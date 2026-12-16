import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass'
import { getAuthUser } from '@/utils/getAuthUser'
import { createAdminClient } from '@/utils/supabase/admin'
import { createClient } from '@/utils/supabase/server'
import { seedDemoData } from './actions'
import DeleteEntryButton from './components/DeleteEntryButton'

function StatusPill({ status }: { status: 'completed' | 'in-progress' }) {
  const isCompleted = status === 'completed'
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${
        isCompleted
          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
          : 'border-indigo-400/30 bg-indigo-500/15 text-indigo-300'
      }`}
    >
      {isCompleted ? 'Paid' : 'Unpaid'}
    </span>
  )
}

function ArrowRightIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  )
}

function ClockIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  )
}

function formatDuration(minutes: number) {
  const hrs = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (hrs > 0 && mins === 0) return `${hrs}h`
  if (hrs === 0) return `${mins}m`
  return `${hrs}h ${mins}m`
}

interface RecentEntryRelation {
  name?: string | null
}

interface RecentProfileRelation {
  full_name?: string | null
}

export default async function DashboardPage() {
  const profile = await getAuthUser()
  if (!profile) return null

  if (profile.role !== 'admin') {
    redirect('/add')
  }

  const supabase = await createClient()

  const projectsPromise = supabase
    .from('projects')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(3)

  const recentEntriesPromise = supabase
    .from('time_entries')
    .select('*, projects(name), profiles(full_name)')
    .order('date', { ascending: false })
    .limit(3)

  const formatYMD = (d: Date) => {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  const now = new Date()
  const startOfThisMonthStr = formatYMD(
    new Date(now.getFullYear(), now.getMonth(), 1)
  )
  const startOfLastMonthStr = formatYMD(
    new Date(now.getFullYear(), now.getMonth() - 1, 1)
  )
  const endOfLastMonthStr = formatYMD(
    new Date(now.getFullYear(), now.getMonth(), 0)
  )
  const todayStr = formatYMD(now)

  const dashboardHoursRpcPromise = supabase.rpc('get_dashboard_hours_summary', {
    p_today: todayStr,
    p_this_month_start: startOfThisMonthStr,
    p_last_month_start: startOfLastMonthStr,
    p_last_month_end: endOfLastMonthStr,
  })

  const projectHoursRpcPromise = supabase.rpc('get_project_hours_summary')

  const admin = createAdminClient()
  const monthStartIso = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), 1, -7, 0, 0)
  ).toISOString()

  const [
    projectsRes,
    recentEntriesRes,
    dashboardHoursRpcRes,
    projectHoursRpcRes,
    latestBalanceRes,
    monthTxRes,
    unpaidBillsRes,
    unpaidInvoicesRes,
  ] = await Promise.all([
    projectsPromise,
    recentEntriesPromise,
    dashboardHoursRpcPromise,
    projectHoursRpcPromise,
    admin
      .from('bank_transactions')
      .select('balance, account_number, transaction_at, created_at')
      .not('balance', 'is', null)
      .order('transaction_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from('bank_transactions')
      .select('direction, amount, category')
      .gte('created_at', monthStartIso),
    admin
      .from('payment_bills')
      .select('id, amount, due_date')
      .eq('status', 'unpaid'),
    admin
      .from('invoices')
      .select('id', { count: 'exact', head: true })
      .eq('is_paid', false),
  ])

  let monthInflow = 0
  let monthOutflow = 0
  let uncategorizedTxCount = 0
  for (const tx of monthTxRes.data ?? []) {
    const amt = Number(tx.amount) || 0
    if (tx.direction === 'in') monthInflow += amt
    else monthOutflow += amt
    if ((tx.category ?? 'uncategorized') === 'uncategorized') {
      uncategorizedTxCount += 1
    }
  }

  let overdueBillsCount = 0
  let unpaidBillsTotal = 0
  for (const b of unpaidBillsRes.data ?? []) {
    unpaidBillsTotal += Number(b.amount) || 0
    if (b.due_date && b.due_date < todayStr) overdueBillsCount += 1
  }
  const unpaidBillsCount = unpaidBillsRes.data?.length ?? 0
  const unpaidInvoicesCount = unpaidInvoicesRes.count ?? 0
  const latestVcbBalance =
    latestBalanceRes.data?.balance !== null &&
    latestBalanceRes.data?.balance !== undefined
      ? Number(latestBalanceRes.data.balance)
      : null
  const formatVndCompact = (n: number) =>
    `${new Intl.NumberFormat('vi-VN').format(Math.round(n))} ₫`

  const projects = projectsRes.data || []
  const recentEntries = recentEntriesRes.data || []

  let hoursToday = 0
  let hoursThisMonth = 0
  let hoursLastMonth = 0

  const summaryRow = Array.isArray(dashboardHoursRpcRes.data)
    ? dashboardHoursRpcRes.data[0]
    : dashboardHoursRpcRes.data
  if (!dashboardHoursRpcRes.error && summaryRow) {
    hoursToday = Number(summaryRow.hours_today) || 0
    hoursThisMonth = Number(summaryRow.hours_this_month) || 0
    hoursLastMonth = Number(summaryRow.hours_last_month) || 0
  } else {
    const { data: statsEntries } = await supabase
      .from('time_entries')
      .select('project_id, date, duration_minutes')
      .gte('date', startOfLastMonthStr)

    for (const e of statsEntries || []) {
      const h = e.duration_minutes / 60
      if (e.date === todayStr) hoursToday += h
      if (e.date >= startOfThisMonthStr) hoursThisMonth += h
      if (e.date >= startOfLastMonthStr && e.date <= endOfLastMonthStr) {
        hoursLastMonth += h
      }
    }
  }

  const projectHours: Record<string, number> = {}
  if (!projectHoursRpcRes.error && Array.isArray(projectHoursRpcRes.data)) {
    for (const row of projectHoursRpcRes.data as {
      project_id: string
      total_hours: number
    }[]) {
      projectHours[row.project_id] = Number(row.total_hours) || 0
    }
  } else {
    const { data: allProjectEntries } = await supabase
      .from('time_entries')
      .select('project_id, duration_minutes')

    for (const e of allProjectEntries || []) {
      projectHours[e.project_id] =
        (projectHours[e.project_id] || 0) + e.duration_minutes / 60
    }
  }

  const QUICK_STATS = [
    { label: 'Hours Today', value: hoursToday.toFixed(1), unit: 'hrs' },
    { label: 'This Month', value: hoursThisMonth.toFixed(1), unit: 'hrs' },
    { label: 'Last Month', value: hoursLastMonth.toFixed(1), unit: 'hrs' },
  ]

  const projectColors = [
    'bg-indigo-400',
    'bg-violet-400',
    'bg-emerald-400',
  ]

  const netMonth = monthInflow - monthOutflow

  return (
    <div className="flex flex-col gap-6 pb-24">
      {(!projects || projects.length === 0) && (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
          <p className="text-sm text-slate-300">
            Your dashboard is empty. Let&apos;s add some sample data to see how
            everything looks!
          </p>
          <form action={seedDemoData}>
            <GlassButton
              type="submit"
              size="md"
              material="tinted"
              className="bg-indigo-600 text-white"
            >
              Seed Demo Data
            </GlassButton>
          </form>
        </div>
      )}

      {/* Quick Stats */}
      <section
        className="grid grid-cols-3 gap-3"
        aria-label="Quick statistics"
      >
        {QUICK_STATS.map((stat) => (
          <div
            key={stat.label}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-4 text-center"
          >
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {stat.label}
            </span>
            <span className="text-2xl font-bold tabular-nums text-indigo-300 sm:text-3xl">
              {stat.value}
            </span>
            <span className="text-[10px] font-semibold tracking-widest text-slate-500 uppercase">
              {stat.unit}
            </span>
          </div>
        ))}
      </section>

      {/* Financial Pulse & Action Required */}
      <section className="flex flex-col gap-3" aria-label="Financial pulse">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold tracking-tight text-slate-100">
            Financial Pulse
          </h2>
          <GlassButtonGroup
            size="sm"
            material="clear"
            aria-label="Finance shortcuts"
          >
            <GlassButtonGroupItem asChild>
              <Link href="/transactions">Bank</Link>
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem asChild>
              <Link href="/bills">Bills</Link>
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem asChild>
              <Link href="/invoice">Invoice</Link>
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Link
            href="/transactions"
            className="col-span-2 flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-center transition-colors hover:border-white/20 hover:bg-white/[0.05] sm:col-span-1"
          >
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              VCB Balance
            </span>
            <span className="text-lg font-bold tabular-nums text-slate-100 sm:text-xl">
              {latestVcbBalance !== null
                ? formatVndCompact(latestVcbBalance)
                : '—'}
            </span>
            <span className="text-[11px] text-slate-400">
              {latestBalanceRes.data?.account_number || 'Vietcombank'}
            </span>
          </Link>

          <Link
            href="/transactions"
            className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-center transition-colors hover:border-white/20 hover:bg-white/[0.05]"
          >
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Month Inflow
            </span>
            <span className="text-base font-bold tabular-nums text-emerald-400 sm:text-xl">
              +{formatVndCompact(monthInflow)}
            </span>
            <span className="text-[11px] tabular-nums text-slate-400">
              Net {netMonth >= 0 ? '+' : '-'}
              {formatVndCompact(Math.abs(netMonth))}
            </span>
          </Link>

          <Link
            href="/transactions"
            className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-center transition-colors hover:border-white/20 hover:bg-white/[0.05]"
          >
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Month Outflow
            </span>
            <span className="text-base font-bold tabular-nums text-rose-400 sm:text-xl">
              -{formatVndCompact(monthOutflow)}
            </span>
            <span className="text-[11px] text-slate-400">This month</span>
          </Link>
        </div>

        {(unpaidBillsCount > 0 ||
          uncategorizedTxCount > 0 ||
          unpaidInvoicesCount > 0) && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {unpaidBillsCount > 0 && (
              <GlassButton
                size="sm"
                material="tinted"
                className={
                  overdueBillsCount > 0
                    ? 'bg-rose-600 !text-white'
                    : 'bg-amber-500 !text-slate-950'
                }
                asChild
              >
                <Link href="/bills">
                  {unpaidBillsCount} Unpaid Bill{unpaidBillsCount > 1 ? 's' : ''}{' '}
                  ({formatVndCompact(unpaidBillsTotal)})
                  {overdueBillsCount > 0
                    ? ` · ${overdueBillsCount} Overdue`
                    : ''}
                </Link>
              </GlassButton>
            )}

            {uncategorizedTxCount > 0 && (
              <GlassButton
                size="sm"
                material="tinted"
                className="bg-indigo-600 !text-white"
                asChild
              >
                <Link href="/transactions">
                  {uncategorizedTxCount} Uncategorized Tx
                </Link>
              </GlassButton>
            )}

            {unpaidInvoicesCount > 0 && (
              <GlassButton
                size="sm"
                material="tinted"
                className="bg-emerald-600 !text-white"
                asChild
              >
                <Link href="/invoice">
                  {unpaidInvoicesCount} Unpaid Invoice
                  {unpaidInvoicesCount > 1 ? 's' : ''}
                </Link>
              </GlassButton>
            )}
          </div>
        )}
      </section>

      {/* Active Projects */}
      <section className="flex flex-col gap-3" aria-label="Projects">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold tracking-tight text-slate-100">
            Projects
          </h2>
          <GlassButton
            size="sm"
            material="clear"
            icon={<ArrowRightIcon />}
            iconPosition="end"
            asChild
          >
            <Link href="/projects" id="view-all-projects">
              View All
            </Link>
          </GlassButton>
        </div>

        <div className="flex flex-col gap-2.5">
          {projects.map((project, index) => {
            const userHours = projectHours[project.id] || 0
            const dotClass = projectColors[index % projectColors.length]
            return (
              <div
                key={project.id}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5"
              >
                <span className={`size-2.5 shrink-0 rounded-full ${dotClass}`} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-100">
                    {project.name}
                  </div>
                  <div className="text-xs text-slate-400">
                    {profile.role === 'admin'
                      ? 'Total logged'
                      : 'Total logged by you'}
                  </div>
                </div>
                <span className="text-lg font-bold tabular-nums text-slate-100">
                  {userHours.toFixed(1)}h
                </span>
              </div>
            )
          })}
        </div>
      </section>

      {/* Recent Entries */}
      <section className="flex flex-col gap-3" aria-label="Recent time entries">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold tracking-tight text-slate-100">
            Recent Entries
          </h2>
          <GlassButton
            size="sm"
            material="clear"
            icon={<ArrowRightIcon />}
            iconPosition="end"
            asChild
          >
            <Link href="/reports" id="view-all-entries">
              View All
            </Link>
          </GlassButton>
        </div>

        <div className="flex flex-col gap-2.5">
          {recentEntries.map((entry) => {
            const projectRel = entry.projects as RecentEntryRelation | null
            const profileRel = entry.profiles as RecentProfileRelation | null
            const [y, m, d] = entry.date.split('-').map(Number)
            return (
              <div
                key={entry.id}
                className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-100">
                      {projectRel?.name || 'Unknown Project'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {profile.role === 'admin' && profileRel?.full_name ? (
                        <span className="font-semibold text-indigo-300">
                          {profileRel.full_name.split(' ')[0]}:{' '}
                        </span>
                      ) : null}
                      {entry.task_description}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <StatusPill
                      status={entry.is_paid ? 'completed' : 'in-progress'}
                    />
                    {!entry.is_paid && <DeleteEntryButton entryId={entry.id} />}
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <ClockIcon />
                    {new Date(y, m - 1, d).toLocaleDateString()}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-indigo-300">
                    {formatDuration(entry.duration_minutes)}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
