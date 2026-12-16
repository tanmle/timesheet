'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  processEmployeePayroll,
  createPendingPayrollRun,
  confirmPendingPayrollRun,
  cancelPendingPayrollRun,
} from './actions'
import { calculateEmployeeSelectedTotals } from '@/utils/payroll'
import { getVietQRUrl } from '@/utils/vietqr'
import { createClient } from '@/utils/supabase/client'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'

type Profile = {
  id: string
  full_name: string
  avatar_url: string | null
  hourly_rate: number
  exchange_rate: number
  pricing_type?: string
  fixed_salary?: number
  bank_name: string | null
  bank_number: string | null
}

type TimeEntry = {
  id: string
  date: string
  duration_minutes: number
  task_description: string
  projects?: { exchange_rate?: number | null } | null
}

type EmployeeData = {
  profile: Profile
  totalHours: number
  totalAmountUSD: number
  totalAmountVND: number
  isFixed?: boolean
  entries: TimeEntry[]
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export default function RunClient({
  employeeDataObj,
  initialParams,
  businessDaysInMonth = 22,
}: {
  employeeDataObj: Record<string, EmployeeData>
  initialParams?: { user_id?: string; month?: string; year?: string }
  businessDaysInMonth?: number
}) {
  const router = useRouter()
  const [payingEmpId, setPayingEmpId] = useState<string | null>(null)
  const [transferNote, setTransferNote] = useState('')
  const [qrError, setQrError] = useState(false)
  const [pendingRun, setPendingRun] = useState<{
    runId: string
    paymentCode: string
    empId: string
    periodLabel: string
    amountVND: number
  } | null>(null)
  const [creatingPending, setCreatingPending] = useState(false)
  const [filterMode, setFilterMode] = useState<'all' | 'hourly' | 'fixed' | 'missing-bank'>('all')

  // Listen for auto-mark-paid via Supabase Realtime when a pending QR run is open
  useEffect(() => {
    if (!pendingRun) return
    const supabase = createClient()
    const channel = supabase
      .channel(`payroll-auto-paid-${pendingRun.runId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'payroll',
          filter: `id=eq.${pendingRun.runId}`,
        },
        (payload) => {
          const updated = payload.new as { status?: string }
          if (updated?.status === 'paid') {
            toast.success(`Auto-marked PAID via VCB (${pendingRun.paymentCode})!`)
            setPendingRun(null)
            setPayingEmpId(null)
            router.refresh()
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [pendingRun, router])

  // Track selected IDs for all entries across all employees
  const allInitialIds = Object.values(employeeDataObj).flatMap(emp =>
    emp.entries.map(e => e.id)
  )
  const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(
    new Set(allInitialIds)
  )

  const employeeData = Object.values(employeeDataObj)

  const handlePayClick = (empId: string) => {
    const emp = employeeDataObj[empId]
    const firstDate = emp?.entries.find((e) => selectedEntryIds.has(e.id))?.date
    const qrMonth =
      initialParams?.month !== undefined
        ? String(Number(initialParams.month) + 1).padStart(2, '0')
        : firstDate
          ? firstDate.slice(5, 7)
          : String(new Date().getMonth() + 1).padStart(2, '0')
    const qrYear =
      initialParams?.year ??
      (firstDate ? firstDate.slice(0, 4) : String(new Date().getFullYear()))
    setTransferNote(`Thanh toan luong T${qrMonth}/${qrYear}`)
    setQrError(false)
    setPayingEmpId(empId)
  }

  const closePayModal = () => {
    setPayingEmpId(null)
    setQrError(false)
    setPendingRun(null)
  }

  const handleStartAutoMatchQR = async (empId: string) => {
    const emp = employeeDataObj[empId]
    if (!emp) return
    const selectedForThisEmp = emp.entries.filter(e => selectedEntryIds.has(e.id))
    const entryIds = selectedForThisEmp.map(e => e.id)
    if (entryIds.length === 0) {
      toast.error('No entries selected for this payout.')
      return
    }
    const { totalVND: selectedTotalVND } = calculateEmployeeSelectedTotals(
      selectedForThisEmp,
      emp.profile,
      businessDaysInMonth
    )

    setCreatingPending(true)
    try {
      const res = await createPendingPayrollRun(empId, entryIds, selectedTotalVND)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      const baseNote = transferNote.replace(/\s*MDPAY[A-Z0-9]+$/i, '').trim()
      setTransferNote(`${baseNote} ${res.paymentCode}`.trim())
      setQrError(false)
      setPendingRun({
        runId: res.runId,
        paymentCode: res.paymentCode,
        empId,
        periodLabel: res.periodLabel,
        amountVND: res.amountVND,
      })
      toast.success(`QR ready with code ${res.paymentCode} — waiting for VCB transfer`)
    } finally {
      setCreatingPending(false)
    }
  }

  const handleCancelPending = async () => {
    if (!pendingRun) {
      closePayModal()
      return
    }
    const res = await cancelPendingPayrollRun(pendingRun.runId)
    if (!res.ok) {
      toast.error(res.error || 'Failed to cancel pending run')
      return
    }
    toast.info('Pending payroll cancelled')
    closePayModal()
    router.refresh()
  }

  const handleCopyAccount = async (accountNumber: string) => {
    try {
      await navigator.clipboard.writeText(accountNumber)
      toast.success('Account number copied')
    } catch {
      toast.error('Failed to copy account number')
    }
  }

  const toggleEntry = (id: string) => {
    const next = new Set(selectedEntryIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedEntryIds(next)
  }

  const handleMarkAsPaid = async (empId: string) => {
    const emp = employeeDataObj[empId]
    if (!emp) return

    const toastId = toast.loading(`Processing payroll for ${emp.profile.full_name}...`)

    try {
      if (pendingRun && pendingRun.empId === empId) {
        const res = await confirmPendingPayrollRun(
          pendingRun.runId,
          empId,
          pendingRun.periodLabel,
          pendingRun.amountVND
        )
        if (!res.ok) {
          toast.error(res.error || 'Failed to confirm payment', { id: toastId })
          return
        }
        toast.success(`Payroll processed for ${emp.profile.full_name}!`, { id: toastId })
        closePayModal()
        router.refresh()
        return
      }

      const selectedForThisEmp = emp.entries.filter(e => selectedEntryIds.has(e.id))
      const entryIds = selectedForThisEmp.map(e => e.id)

      if (entryIds.length === 0) {
        toast.error('No entries selected for this payout.', { id: toastId })
        return
      }

      const { totalVND: selectedTotalVND } = calculateEmployeeSelectedTotals(
        selectedForThisEmp,
        emp.profile,
        businessDaysInMonth
      )

      const res = await processEmployeePayroll(emp.profile.id, selectedTotalVND, entryIds)
      if (!res.ok) {
        toast.error(res.error, { id: toastId })
        return
      }

      toast.success(`Payroll processed for ${emp.profile.full_name}`, { id: toastId })
      closePayModal()
      router.refresh()
    } catch (error) {
      toast.error('Failed to process payment. Please try again.', { id: toastId })
      console.error(error)
    }
  }

  const periodOptions = [
    { value: 'all', label: 'All Unpaid' },
    ...MONTHS.map((m, i) => ({ value: String(i), label: m })),
  ]

  const payingEmp = payingEmpId ? employeeDataObj[payingEmpId] : null
  const selectedForPayingEmp = payingEmp
    ? payingEmp.entries.filter(e => selectedEntryIds.has(e.id))
    : []
  const payingTotalVND = payingEmp
    ? calculateEmployeeSelectedTotals(
        selectedForPayingEmp,
        payingEmp.profile,
        businessDaysInMonth
      ).totalVND
    : 0
  const payingFirstDate = selectedForPayingEmp[0]?.date
  const payingQrMonth =
    initialParams?.month !== undefined
      ? String(Number(initialParams.month) + 1).padStart(2, '0')
      : payingFirstDate
        ? payingFirstDate.slice(5, 7)
        : String(new Date().getMonth() + 1).padStart(2, '0')
  const payingQrYear =
    initialParams?.year ??
    (payingFirstDate ? payingFirstDate.slice(0, 4) : String(new Date().getFullYear()))

  return (
    <div className="flex flex-col gap-6 pb-24">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <GlassButton
            asChild
            size="lg"
            material="clear"
            className="w-12 !px-0"
            aria-label="Back to payroll"
          >
            <Link href="/payroll">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </Link>
          </GlassButton>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">Run Payroll</h1>
            <p className="text-sm text-white/60">Review and process payouts securely.</p>
          </div>
        </div>

        <GlassSelect
          label="Period"
          value={initialParams?.month ?? 'all'}
          onValueChange={(val) => {
            const url = new URL(window.location.href)
            if (val && val !== 'all') url.searchParams.set('month', val)
            else url.searchParams.delete('month')
            if (!url.searchParams.has('year')) {
              url.searchParams.set('year', new Date().getFullYear().toString())
            }
            router.push(url.pathname + url.search)
          }}
          options={periodOptions}
          className="w-48"
        />
      </header>

      {employeeData.length === 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
          <p className="text-sm text-white/60">No unbilled time entries found.</p>
        </div>
      )}

      {/* Summary & Quick Filters */}
      {employeeData.length > 0 && (() => {
        let grandTotalVND = 0
        let missingBankCount = 0
        for (const emp of employeeData) {
          const sel = emp.entries.filter(e => selectedEntryIds.has(e.id))
          grandTotalVND += calculateEmployeeSelectedTotals(
            sel,
            emp.profile,
            businessDaysInMonth
          ).totalVND
          if (!emp.profile.bank_name || !emp.profile.bank_number) missingBankCount++
        }
        return (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                  Total Selected Payout
                </div>
                <div className="tabular-nums text-xl font-extrabold text-teal-300">
                  {new Intl.NumberFormat('vi-VN', {
                    style: 'currency',
                    currency: 'VND',
                  }).format(grandTotalVND)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                  Employees
                </div>
                <div className="tabular-nums text-lg font-bold text-white">
                  {employeeData.length}
                </div>
              </div>
              {missingBankCount > 0 && (
                <span className="rounded-full border border-amber-400/25 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                  {missingBankCount} missing bank info
                </span>
              )}
            </div>

            <GlassTabs
              aria-label="Filter employees"
              size="md"
              value={filterMode}
              onValueChange={(v) => setFilterMode(v as typeof filterMode)}
              options={[
                { value: 'all', label: 'All' },
                { value: 'hourly', label: 'Hourly' },
                { value: 'fixed', label: 'Fixed' },
                { value: 'missing-bank', label: 'Missing Bank' },
              ]}
            />
          </section>
        )
      })()}

      {/* Employee List */}
      <div className="flex flex-col gap-4">
        {employeeData
          .filter(emp => {
            if (filterMode === 'hourly') return emp.profile.pricing_type !== 'fixed'
            if (filterMode === 'fixed') return emp.profile.pricing_type === 'fixed'
            if (filterMode === 'missing-bank') {
              return !emp.profile.bank_name || !emp.profile.bank_number
            }
            return true
          })
          .map((emp) => {
            const initials = (emp.profile.full_name || 'U')
              .split(' ')
              .map((n: string) => n[0])
              .join('')
              .substring(0, 2)

            const selectedEntries = emp.entries.filter(e => selectedEntryIds.has(e.id))
            const {
              totalVND: currentTotalVND,
              totalHours: currentTotalHours,
              uniqueDays,
              businessDaysDisplay,
            } = calculateEmployeeSelectedTotals(
              selectedEntries,
              emp.profile,
              businessDaysInMonth
            )

            const isFixed = emp.isFixed || emp.profile.pricing_type === 'fixed'

            return (
              <section
                key={emp.profile.id}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-teal-500 text-base font-extrabold text-white">
                      <span>{initials}</span>
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold text-white">
                          {emp.profile.full_name}
                        </h2>
                        {initialParams?.user_id === emp.profile.id && (
                          <span className="rounded border border-yellow-400/30 bg-yellow-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-yellow-300">
                            Request Target
                          </span>
                        )}
                        {isFixed && (
                          <span className="rounded border border-purple-400/30 bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-purple-300">
                            Fixed Salary
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm text-white/60">
                        {isFixed ? (
                          <>
                            Fixed:{' '}
                            <strong className="text-white">
                              {uniqueDays} / {businessDaysDisplay} days
                            </strong>{' '}
                            selected ({selectedEntries.length} items)
                          </>
                        ) : (
                          <>
                            Selected:{' '}
                            <strong className="text-white">
                              {currentTotalHours.toFixed(1)}h
                            </strong>{' '}
                            ({selectedEntries.length} items)
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span
                      className={`tabular-nums text-2xl font-extrabold ${
                        currentTotalVND > 0 ? 'text-emerald-400' : 'text-white/35'
                      }`}
                    >
                      {new Intl.NumberFormat('vi-VN', {
                        style: 'currency',
                        currency: 'VND',
                      }).format(currentTotalVND)}
                    </span>
                    <GlassButton
                      size="md"
                      material="tinted"
                      className="bg-blue-600 text-white"
                      onClick={() => handlePayClick(emp.profile.id)}
                      disabled={currentTotalVND === 0}
                    >
                      Pay Selected
                    </GlassButton>
                  </div>
                </div>

                {/* Individual Entries Breakdown with Checkboxes */}
                <div className="mt-4 divide-y divide-white/[0.06] border-t border-white/10 pt-2">
                  {emp.entries.map((entry) => {
                    const isChecked = selectedEntryIds.has(entry.id)
                    const [y, m, d] = entry.date.split('-').map(Number)
                    const formattedDate = new Date(y, m - 1, d).toLocaleDateString(
                      undefined,
                      { month: 'short', day: 'numeric' }
                    )

                    return (
                      <div
                        key={entry.id}
                        className="flex items-center gap-3 py-2.5"
                      >
                        <Checkbox
                          checked={isChecked}
                          onChange={() => toggleEntry(entry.id)}
                          size="sm"
                          label=""
                        />
                        <button
                          type="button"
                          onClick={() => toggleEntry(entry.id)}
                          className="flex flex-1 cursor-pointer items-center justify-between gap-3 text-left text-sm"
                        >
                          <div
                            className={`flex items-center gap-3 ${
                              isChecked ? 'text-white' : 'text-white/40'
                            }`}
                          >
                            <span className="min-w-[72px] font-semibold">
                              {formattedDate}
                            </span>
                            <span>{entry.task_description}</span>
                          </div>
                          <span
                            className={`tabular-nums font-bold ${
                              isChecked ? 'text-emerald-400' : 'text-white/40'
                            }`}
                          >
                            {entry.duration_minutes / 60}h
                          </span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
      </div>

      {/* Payment Dialog */}
      <GlassDialog
        open={Boolean(payingEmpId && payingEmp)}
        onOpenChange={(open) => {
          if (!open) closePayModal()
        }}
      >
        {payingEmp && payingEmpId && (
          <GlassDialogContent>
            <GlassDialogTitle>
              Scan to Pay {payingEmp.profile.full_name}
            </GlassDialogTitle>
            <GlassDialogDescription>
              Amount due ({selectedForPayingEmp.length} items):{' '}
              {new Intl.NumberFormat('vi-VN', {
                style: 'currency',
                currency: 'VND',
              }).format(payingTotalVND)}
            </GlassDialogDescription>

            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
              {payingEmp.profile.bank_name && payingEmp.profile.bank_number ? (
                qrError ? (
                  <div className="rounded-xl border border-red-400/25 bg-red-500/10 p-4 text-center text-red-300">
                    <p className="text-sm font-semibold">Could not load VietQR</p>
                    <p className="mt-1 text-xs opacity-80">
                      Check that Bank Name ({payingEmp.profile.bank_name}) is a valid
                      VietQR bank code (e.g. VCB, TCB, MB, TPB).
                    </p>
                  </div>
                ) : (
                  <div className="mx-auto rounded-2xl bg-white p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getVietQRUrl({
                        bankName: payingEmp.profile.bank_name,
                        bankNumber: payingEmp.profile.bank_number,
                        amount: payingTotalVND,
                        addInfo:
                          transferNote ||
                          `Thanh toan luong T${payingQrMonth}/${payingQrYear}`,
                        accountName: payingEmp.profile.full_name,
                      })}
                      alt="VietQR code"
                      onError={() => setQrError(true)}
                      className="block size-[220px]"
                    />
                  </div>
                )
              ) : (
                <div className="rounded-xl border border-red-400/25 bg-red-500/10 p-4 text-center text-red-300">
                  <p className="text-sm font-semibold">Missing Bank Details</p>
                  <p className="mt-1 text-xs opacity-80">
                    This employee has not linked a valid bank account for VietQR
                    processing.
                  </p>
                </div>
              )}

              {payingEmp.profile.bank_name && payingEmp.profile.bank_number && (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="vietqr-transfer-note"
                    className="text-xs font-medium opacity-75"
                  >
                    Transfer Note
                  </label>
                  <GlassInput
                    id="vietqr-transfer-note"
                    size="md"
                    material="clear"
                    className="w-full"
                    value={transferNote}
                    onValueChange={(val) => {
                      setQrError(false)
                      setTransferNote(val)
                    }}
                    placeholder={`Thanh toan luong T${payingQrMonth}/${payingQrYear}`}
                    clearLabel="Clear transfer note"
                  />
                </div>
              )}

              <div className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="opacity-65">Bank Name</span>
                  <strong>{payingEmp.profile.bank_name || 'N/A'}</strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="opacity-65">Account Number</span>
                  <div className="flex items-center gap-2">
                    <strong className="tabular-nums">
                      {payingEmp.profile.bank_number || 'N/A'}
                    </strong>
                    {payingEmp.profile.bank_number && (
                      <GlassButton
                        size="sm"
                        material="clear"
                        onClick={() =>
                          handleCopyAccount(payingEmp.profile.bank_number!)
                        }
                      >
                        Copy
                      </GlassButton>
                    )}
                  </div>
                </div>
              </div>

              {pendingRun && pendingRun.empId === payingEmpId && (
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                  <strong>Waiting for VCB transfer…</strong>
                  <p className="mt-1 opacity-90">
                    Scan QR above. Code <code>{pendingRun.paymentCode}</code> will
                    auto-mark this payroll as Paid when VCB notifies.
                  </p>
                </div>
              )}

              {payingEmp.profile.bank_name &&
                payingEmp.profile.bank_number &&
                !pendingRun && (
                  <GlassButton
                    size="md"
                    material="tinted"
                    className="w-full bg-indigo-600 !text-white"
                    onClick={() => handleStartAutoMatchQR(payingEmpId)}
                    disabled={creatingPending}
                  >
                    {creatingPending
                      ? 'Generating Auto-Match QR…'
                      : 'Enable Auto-Mark Paid (Embed Code in QR)'}
                  </GlassButton>
                )}
            </div>

            <GlassDialogFooter>
              <GlassDialogClose
                onClick={(e) => {
                  if (pendingRun) {
                    e.preventDefault()
                    void handleCancelPending()
                  }
                }}
              >
                {pendingRun ? 'Cancel Pending' : 'Cancel'}
              </GlassDialogClose>
              <GlassDialogClose
                variant="solid"
                onClick={(e) => {
                  e.preventDefault()
                  void handleMarkAsPaid(payingEmpId)
                }}
              >
                {pendingRun ? 'Confirm Manually' : 'Mark As Paid'}
              </GlassDialogClose>
            </GlassDialogFooter>
          </GlassDialogContent>
        )}
      </GlassDialog>
    </div>
  )
}
