'use client'

import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
  GlassDialogTrigger,
} from '@/components/liquid-glass/glass-dialog'
import { getReportData } from './actions'
import { deleteTimeEntry } from '../actions'
import TeamCalendar from './TeamCalendar'
import { calculateEmployeeSelectedTotals } from '@/utils/payroll'
import { generatePayslipPdf } from '@/utils/generatePayslipPdf'

type Entry = {
  id: string
  user_id: string
  project_id: string
  date: string
  duration_minutes: number
  task_description: string
  is_paid: boolean
  payroll_id?: string | null
  profiles: {
    full_name: string
    hourly_rate: number
    exchange_rate: number
    pricing_type?: string | null
    fixed_salary?: number | null
    bank_name?: string | null
    bank_number?: string | null
  }
  projects: {
    name: string
    rate: number
    exchange_rate: number
    pricing_type?: string | null
    fixed_price?: number | null
  }
}

type ProjectOption = { id: string; name: string }
type ProfileOption = { id: string; full_name: string | null }
type PayrollRecord = {
  id: string
  month_name: string
  created_at: string
  status?: string | null
  total_hours: number
  total_amount: number
}

function DeleteReportEntryButton({
  entryId,
  projectName,
  onSuccess,
}: {
  entryId: string
  projectName: string
  onSuccess: () => void
}) {
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    setDeleting(true)
    const toastId = toast.loading('Deleting entry...')
    try {
      await deleteTimeEntry(entryId)
      toast.success('Entry deleted', { id: toastId })
      setOpen(false)
      onSuccess()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to delete entry'
      toast.error(message, { id: toastId })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <GlassDialog alert open={open} onOpenChange={setOpen}>
      <GlassDialogTrigger asChild>
        <GlassButton
          size="md"
          material="clear"
          className="w-10 !px-0 text-rose-400"
          aria-label="Delete entry"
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
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            </svg>
          }
        />
      </GlassDialogTrigger>
      <GlassDialogContent>
        <GlassDialogTitle>Delete this time entry?</GlassDialogTitle>
        <GlassDialogDescription>
          This permanently removes the logged hours for {projectName}.
        </GlassDialogDescription>
        <GlassDialogFooter>
          <GlassDialogClose disabled={deleting}>Cancel</GlassDialogClose>
          <GlassDialogClose
            variant="solid"
            disabled={deleting}
            onClick={(e) => {
              e.preventDefault()
              void handleDelete()
            }}
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}

export default function ReportClient({
  initialProjects,
  initialProfiles,
  isAdmin,
}: {
  initialProjects: ProjectOption[]
  initialProfiles: ProfileOption[]
  isAdmin: boolean
}) {
  const [selectedProject, setSelectedProject] = useState('all')
  const [selectedUser, setSelectedUser] = useState('all')
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1)
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear())
  const [entries, setEntries] = useState<Entry[]>([])
  const [payrolls, setPayrolls] = useState<PayrollRecord[]>([])
  const [projectTotalHours, setProjectTotalHours] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar')

  const years = Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i)
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ]

  const loadReport = useCallback(
    async (project: string, user: string, month: number, year: number) => {
      const response = await getReportData(project, isAdmin ? user : 'all', month, year)
      if (response.success) {
        setEntries((response.data as Entry[]) || [])
        setPayrolls((response.payrolls as PayrollRecord[]) || [])
        setProjectTotalHours(response.projectTotalHours || {})
      }
      setLoading(false)
    },
    [isAdmin]
  )

  useEffect(() => {
    let active = true
    void getReportData(
      selectedProject,
      isAdmin ? selectedUser : 'all',
      selectedMonth,
      selectedYear
    ).then((response) => {
      if (!active) return
      if (response.success) {
        setEntries((response.data as Entry[]) || [])
        setPayrolls((response.payrolls as PayrollRecord[]) || [])
        setProjectTotalHours(response.projectTotalHours || {})
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [selectedProject, selectedUser, selectedMonth, selectedYear, isAdmin])

  const refreshReport = () => {
    setLoading(true)
    void loadReport(selectedProject, selectedUser, selectedMonth, selectedYear)
  }

  const formatVND = (amount: number) =>
    new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount)

  const getEntryRevenue = (entry: Entry) => {
    const entryHours = entry.duration_minutes / 60
    if (entry.projects?.pricing_type === 'fixed') {
      const totalProjHours = projectTotalHours[entry.project_id] || 0
      return totalProjHours > 0 ? (entry.projects?.fixed_price || 0) * (entryHours / totalProjHours) : 0
    }
    const xRate = entry.projects?.exchange_rate || entry.profiles?.exchange_rate || 25000
    return entryHours * (entry.projects?.rate || 0) * xRate
  }

  const totalRevenue = entries.reduce((acc, e) => acc + getEntryRevenue(e), 0)

  const computeEarningsForEntries = (list: Entry[]) => {
    const byUser = new Map<string, Entry[]>()
    for (const entry of list) {
      const group = byUser.get(entry.user_id) || []
      group.push(entry)
      byUser.set(entry.user_id, group)
    }

    let total = 0
    for (const userEntries of byUser.values()) {
      const profile = userEntries[0]?.profiles
      total += calculateEmployeeSelectedTotals(userEntries, profile).totalVND
    }
    return total
  }

  const totalEarnings = computeEarningsForEntries(entries)
  const paidEarnings = computeEarningsForEntries(entries.filter((e) => e.is_paid))
  const pendingEarnings = totalEarnings - paidEarnings
  const totalHours = entries.reduce((acc, e) => acc + e.duration_minutes / 60, 0)
  const totalProfit = totalRevenue - totalEarnings

  const handleDownloadPayslip = async (pay: PayrollRecord) => {
    const toastId = toast.loading('Generating payslip PDF...')
    try {
      const runEntries = entries.filter((e) => e.payroll_id === pay.id)
      const firstProfile = runEntries[0]?.profiles
      const employeeName = firstProfile?.full_name || pay.month_name.split(' - ')[0] || 'Employee'

      const doc = await generatePayslipPdf({
        payrollId: pay.id,
        periodLabel: pay.month_name,
        paidAt: pay.created_at,
        status: pay.status || 'paid',
        employeeName,
        pricingType: firstProfile?.pricing_type,
        hourlyRate: firstProfile?.hourly_rate,
        fixedSalary: firstProfile?.fixed_salary,
        exchangeRate: firstProfile?.exchange_rate,
        bankName: firstProfile?.bank_name,
        bankNumber: firstProfile?.bank_number,
        totalHours: Number(pay.total_hours) || 0,
        totalAmountVND: Number(pay.total_amount) || 0,
        entries: runEntries.map((e) => ({
          date: e.date,
          projectName: e.projects?.name || '-',
          taskDescription: e.task_description,
          hours: e.duration_minutes / 60,
        })),
      })

      const safeName = pay.month_name.replace(/[^a-zA-Z0-9_-]+/g, '_')
      doc.save(`Payslip_${safeName}.pdf`)
      toast.success('Payslip downloaded', { id: toastId })
    } catch (err) {
      console.error('Payslip PDF error:', err)
      toast.error('Failed to generate payslip PDF', { id: toastId })
    }
  }

  const yearOptions = [
    { value: '0', label: 'Life Time' },
    ...years.map((y) => ({ value: String(y), label: String(y) })),
  ]

  const monthOptions = [
    { value: '0', label: 'All Months' },
    ...months.map((m, idx) => ({ value: String(idx + 1), label: m })),
  ]

  const projectOptions = [
    { value: 'all', label: 'Every Project' },
    ...initialProjects.map((p) => ({ value: p.id, label: p.name })),
  ]

  const userOptions = [
    { value: 'all', label: 'Every User' },
    ...initialProfiles.map((p) => ({ value: p.id, label: p.full_name || 'Unnamed' })),
  ]

  return (
    <div className="flex flex-col gap-6 pb-24">
      {/* Header */}
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-bold tracking-tight text-white">Reports</h1>
        <p className="text-sm text-white/60">Analyze your project economics and earnings.</p>
      </header>

      {/* Filters Panel */}
      <section
        aria-label="Report filters"
        className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <GlassSelect
            label="Year"
            className="w-full"
            value={String(selectedYear)}
            onValueChange={(val) => {
              if (val !== null) {
                setLoading(true)
                setSelectedYear(parseInt(val, 10))
              }
            }}
            options={yearOptions}
          />
          <GlassSelect
            label="Month"
            className="w-full"
            value={String(selectedMonth)}
            onValueChange={(val) => {
              if (val !== null) {
                setLoading(true)
                setSelectedMonth(parseInt(val, 10))
              }
            }}
            disabled={selectedYear === 0}
            options={monthOptions}
          />
        </div>
        <div className={`grid grid-cols-1 gap-4 ${isAdmin ? 'sm:grid-cols-2' : ''}`}>
          <GlassSelect
            label="Project"
            className="w-full"
            value={selectedProject}
            onValueChange={(val) => {
              if (val !== null) {
                setLoading(true)
                setSelectedProject(val)
              }
            }}
            options={projectOptions}
          />
          {isAdmin && (
            <GlassSelect
              label="User"
              className="w-full"
              value={selectedUser}
              onValueChange={(val) => {
                if (val !== null) {
                  setLoading(true)
                  setSelectedUser(val)
                }
              }}
              options={userOptions}
            />
          )}
        </div>
      </section>

      {/* View Toggle */}
      <div className="flex items-center justify-between gap-2">
        <GlassTabs
          aria-label="Report view"
          size="md"
          value={viewMode}
          onValueChange={setViewMode}
          options={[
            {
              value: 'calendar',
              label: 'Calendar',
              icon: (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              ),
            },
            {
              value: 'list',
              label: 'List',
              icon: (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="8" y1="6" x2="21" y2="6" />
                  <line x1="8" y1="12" x2="21" y2="12" />
                  <line x1="8" y1="18" x2="21" y2="18" />
                  <line x1="3" y1="6" x2="3.01" y2="6" />
                  <line x1="3" y1="12" x2="3.01" y2="12" />
                  <line x1="3" y1="18" x2="3.01" y2="18" />
                </svg>
              ),
            },
          ]}
        />
      </div>

      {/* Calendar View */}
      {viewMode === 'calendar' && (
        <TeamCalendar
          isAdmin={isAdmin}
          month={selectedMonth > 0 ? selectedMonth - 1 : undefined}
          year={selectedYear > 0 ? selectedYear : undefined}
          entries={selectedMonth > 0 && selectedYear > 0 ? entries : undefined}
          loading={loading}
          onMonthChange={(nextMonth0, nextYear) => {
            setLoading(true)
            setSelectedMonth(nextMonth0 + 1)
            setSelectedYear(nextYear)
          }}
        />
      )}

      {/* KPI Stats Summary */}
      <section aria-label="Summary statistics" className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            {isAdmin ? 'Total Revenue' : 'Total Earnings'}
          </p>
          <p className="mt-1.5 text-lg font-extrabold text-emerald-400 tabular-nums sm:text-xl">
            {formatVND(isAdmin ? totalRevenue : totalEarnings)}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            {isAdmin ? 'Total Paid' : 'Paid Earnings'}
          </p>
          <p className="mt-1.5 text-lg font-extrabold text-amber-400 tabular-nums sm:text-xl">
            {formatVND(isAdmin ? totalEarnings : paidEarnings)}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            Total Hours
          </p>
          <p className="mt-1.5 text-xl font-extrabold text-white tabular-nums sm:text-2xl">
            {totalHours.toFixed(1)}h
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            {isAdmin ? 'Net Profit' : 'Pending Payout'}
          </p>
          <p className="mt-1.5 text-lg font-extrabold text-violet-400 tabular-nums sm:text-xl">
            {formatVND(isAdmin ? totalProfit : pendingEarnings)}
          </p>
        </div>
      </section>

      {/* Work Logs */}
      <section aria-label="Work logs" className="flex flex-col gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-white/50">
          Work Logs
        </h2>

        {loading ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]"
              />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
            <p className="text-sm text-white/50">No records found for this period.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {entries.map((entry) => {
              const entryHours = entry.duration_minutes / 60
              const earningsXRate = entry.profiles?.exchange_rate || 25000
              const entryRevenue = getEntryRevenue(entry)
              const entryEarnings = entryHours * (entry.profiles?.hourly_rate || 0) * earningsXRate
              const [y, m, d] = entry.date.split('-').map(Number)
              const formattedDate = new Date(y, m - 1, d).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })

              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-white">{formattedDate}</span>
                      <span className="rounded-full border border-indigo-400/25 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300">
                        {entry.projects?.name}
                      </span>
                    </div>
                    <p className="truncate text-sm text-white/60">
                      {entry.task_description.length > 50
                        ? `${entry.task_description.substring(0, 50)}...`
                        : entry.task_description}
                    </p>
                    {isAdmin && (
                      <p className="mt-1 text-xs font-semibold text-white/45">
                        {entry.profiles?.full_name}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-extrabold text-white tabular-nums">
                        {entryHours.toFixed(1)}h
                      </span>
                      {!entry.is_paid && (
                        <DeleteReportEntryButton
                          entryId={entry.id}
                          projectName={entry.projects?.name || 'this project'}
                          onSuccess={refreshReport}
                        />
                      )}
                    </div>
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        entry.is_paid ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {isAdmin
                        ? formatVND(entryRevenue)
                        : entry.profiles?.pricing_type === 'fixed'
                          ? entry.is_paid
                            ? 'Paid'
                            : 'Pending'
                          : formatVND(entryEarnings)}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Payout History Section */}
      {payrolls.length > 0 && (
        <section aria-label="Payout history" className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-white/50">
            Payout History
          </h2>
          <div className="flex flex-col gap-3">
            {payrolls.map((pay) => (
              <div
                key={pay.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-l-4 border-white/10 border-l-emerald-500 bg-white/[0.03] p-4"
              >
                <div>
                  <h3 className="text-sm font-bold text-white">{pay.month_name}</h3>
                  <p className="mt-1 text-xs text-white/50">
                    Successfully processed on {new Date(pay.created_at).toLocaleDateString()}
                  </p>
                </div>

                <div className="ml-auto flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-base font-extrabold text-emerald-400 tabular-nums">
                      {formatVND(pay.total_amount)}
                    </p>
                    <p className="text-xs text-white/50 tabular-nums">{pay.total_hours}h total</p>
                  </div>
                  <GlassButton
                    size="md"
                    material="clear"
                    onClick={() => void handleDownloadPayslip(pay)}
                    aria-label={`Download Payslip PDF for ${pay.month_name}`}
                    iconPosition="start"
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
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                    }
                  >
                    Payslip PDF
                  </GlassButton>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
