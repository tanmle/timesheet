'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass'
import {
  createConfirm,
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { calculateEmployeeSelectedTotals, type PayrollProfileInput } from '@/utils/payroll'
import { createClient } from '@/utils/supabase/client'
import { addTimeEntry, deleteTimeEntries, requestPayment } from './actions'

type Project = { id: string; name: string }
type TimeEntry = { date: string; duration_minutes: number; project_id: string; is_paid: boolean }

interface MonthlyTimesheetFormProps {
  projects: Project[]
  entries: TimeEntry[]
  month: number
  year: number
  compensation?: PayrollProfileInput
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const TASK_PRESETS = ['General Work', 'Feature', 'Bug Fix'] as const

function ChevronLeftIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  )
}

function ChevronRightIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  )
}

function BoltIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  )
}

export default function MonthlyTimesheetForm({
  projects,
  entries: initialEntries,
  month: initialMonth,
  year: initialYear,
  compensation,
}: MonthlyTimesheetFormProps) {
  const [month, setMonth] = useState(initialMonth)
  const [year, setYear] = useState(initialYear)
  const [currentEntries, setCurrentEntries] = useState<TimeEntry[]>(initialEntries)
  const [selectedDates, setSelectedDates] = useState<string[]>([])
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || '')
  const [isDragging, setIsDragging] = useState(false)
  const [fillingWeekdays, setFillingWeekdays] = useState(false)
  const [pendingFillCount, setPendingFillCount] = useState(0)
  const [requestingPayment, setRequestingPayment] = useState(false)
  const [isSubmittingEntry, setIsSubmittingEntry] = useState(false)
  const [taskInput, setTaskInput] = useState('General Work')

  const [confirmFill] = useState(createConfirm)
  const [confirmPayment] = useState(createConfirm)

  const selectedDatesRef = useRef<string[]>([])
  selectedDatesRef.current = selectedDates

  const supabase = useMemo(() => createClient(), [])

  const handleSave = async (formData: FormData) => {
    const res = await addTimeEntry(formData)
    if (res.ok) toast.success('Hours saved')
    else toast.error(res.error)
    return res
  }

  const handleClear = async (formData: FormData) => {
    const res = await deleteTimeEntries(formData)
    if (res.ok) toast.success('Hours cleared')
    else toast.error(res.error)
    return res
  }

  // Month-scoped fetch + Real-time Synchronization
  const fetchMonthEntries = useCallback(async (targetMonth: number, targetYear: number) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const firstDate = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-01`
    const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate()
    const lastDate = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

    const { data } = await supabase
      .from('time_entries')
      .select('date, duration_minutes, project_id, is_paid')
      .eq('user_id', user.id)
      .gte('date', firstDate)
      .lte('date', lastDate)

    if (data) {
      setCurrentEntries(data as TimeEntry[])
    }
  }, [supabase])

  useEffect(() => {
    let active = true

    if (month !== initialMonth || year !== initialYear) {
      fetchMonthEntries(month, year)
    }

    const syncData = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || !active) return

      const channel = supabase
        .channel(`timesheet-sync-${user.id}-${year}-${month}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'time_entries',
            filter: `user_id=eq.${user.id}`,
          },
          async () => {
            await fetchMonthEntries(month, year)
          }
        )
        .subscribe()

      return channel
    }

    const channelPromise = syncData()
    return () => {
      active = false
      channelPromise.then((c) => c && supabase.removeChannel(c))
    }
  }, [month, year, initialMonth, initialYear, fetchMonthEntries, supabase])

  useEffect(() => {
    if (month === initialMonth && year === initialYear) {
      setCurrentEntries(initialEntries)
    }
  }, [initialEntries, month, year, initialMonth, initialYear])

  // Calendar logic helpers
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const hoursByDate: Record<string, number> = {}
  const paidByDate = new Set<string>()

  currentEntries.forEach((e) => {
    if (e.project_id === selectedProjectId) {
      hoursByDate[e.date] = (hoursByDate[e.date] || 0) + e.duration_minutes / 60
      if (e.is_paid) paidByDate.add(e.date)
    }
  })

  const days: (number | null)[] = []
  for (let i = 0; i < firstDay; i++) days.push(null)
  for (let d = 1; d <= daysInMonth; d++) days.push(d)

  const handlePrevMonth = () => {
    if (month === 0) {
      setMonth(11)
      setYear(year - 1)
    } else {
      setMonth(month - 1)
    }
    setSelectedDates([])
    setIsModalOpen(false)
  }

  const handleNextMonth = () => {
    if (month === 11) {
      setMonth(0)
      setYear(year + 1)
    } else {
      setMonth(month + 1)
    }
    setSelectedDates([])
    setIsModalOpen(false)
  }

  // Drag listeners: open entry dialog on pointer release when dates are selected
  useEffect(() => {
    const handleUp = () => {
      if (!isDragging) return
      setIsDragging(false)
      if (selectedDatesRef.current.length > 0) {
        setIsModalOpen(true)
      }
    }
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('touchend', handleUp)
    return () => {
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('touchend', handleUp)
    }
  }, [isDragging])

  const handlePointerDown = (dateStr: string, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (paidByDate.has(dateStr)) {
      toast.info('This record is already paid.')
      return
    }
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setIsDragging(true)
    setSelectedDates((prev) =>
      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr]
    )
  }

  const handlePointerEnter = (dateStr: string) => {
    if (isDragging && !paidByDate.has(dateStr)) {
      setSelectedDates((prev) => (!prev.includes(dateStr) ? [...prev, dateStr] : prev))
    }
  }

  const hasLoggedTimeInSelection = selectedDates.some((d) => (hoursByDate[d] || 0) > 0)

  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`
  const monthEntries = currentEntries.filter((e) => e.date.startsWith(monthPrefix))
  const totalMonthHours = monthEntries.reduce((s, e) => s + e.duration_minutes / 60, 0)
  const paidMonthHours = monthEntries
    .filter((e) => e.is_paid)
    .reduce((s, e) => s + e.duration_minutes / 60, 0)
  const unpaidMonthEntries = monthEntries.filter((e) => !e.is_paid)
  const unpaidPayoutVND = compensation
    ? calculateEmployeeSelectedTotals(unpaidMonthEntries, compensation).totalVND
    : 0

  const projectMonthTotals = useMemo(() => {
    let total = 0
    let paid = 0
    currentEntries.forEach((e) => {
      if (e.project_id === selectedProjectId && e.date.startsWith(monthPrefix)) {
        total += e.duration_minutes / 60
        if (e.is_paid) paid += e.duration_minutes / 60
      }
    })
    return { total, paid }
  }, [currentEntries, selectedProjectId, monthPrefix])

  const selectedProject = projects.find((p) => p.id === selectedProjectId)

  const handleFillWeekdays = async () => {
    if (!selectedProjectId || fillingWeekdays) return
    const emptyWeekdays: string[] = []
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`
      const dow = new Date(year, month, d).getDay()
      const isWeekday = dow !== 0 && dow !== 6
      if (isWeekday && !paidByDate.has(dateStr) && !(hoursByDate[dateStr] > 0)) {
        emptyWeekdays.push(dateStr)
      }
    }
    if (emptyWeekdays.length === 0) {
      toast.info('All weekdays in this month already have logged hours.')
      return
    }
    setPendingFillCount(emptyWeekdays.length)
    if (!(await confirmFill())) return

    setFillingWeekdays(true)
    try {
      const fd = new FormData()
      fd.set('project_id', selectedProjectId)
      fd.set('dates', emptyWeekdays.join(','))
      fd.set('duration', '480')
      fd.set('task', 'General Work')
      const res = await addTimeEntry(fd)
      if (res.ok) {
        toast.success(`Filled 8h on ${emptyWeekdays.length} weekday(s)`)
        await fetchMonthEntries(month, year)
      } else {
        toast.error(res.error)
      }
    } finally {
      setFillingWeekdays(false)
    }
  }

  const handleEntryFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isSubmittingEntry) return
    const formData = new FormData(e.currentTarget)
    setIsSubmittingEntry(true)
    try {
      const res = await handleSave(formData)
      if (res.ok) {
        setIsModalOpen(false)
        setSelectedDates([])
      }
    } finally {
      setIsSubmittingEntry(false)
    }
  }

  const handleClearSelection = async () => {
    if (isSubmittingEntry || selectedDates.length === 0) return
    const fd = new FormData()
    fd.set('project_id', selectedProjectId)
    fd.set('dates', selectedDates.join(','))
    setIsSubmittingEntry(true)
    try {
      const res = await handleClear(fd)
      if (res.ok) {
        setIsModalOpen(false)
        setSelectedDates([])
      }
    } finally {
      setIsSubmittingEntry(false)
    }
  }

  const handleRequestPaymentClick = async () => {
    if (requestingPayment) return
    if (!(await confirmPayment())) return
    setRequestingPayment(true)
    try {
      const res = await requestPayment(MONTH_NAMES[month], year.toString())
      if (res.success) toast.success('Payment request sent!')
    } finally {
      setRequestingPayment(false)
    }
  }

  const allPaid = currentEntries.length > 0 && currentEntries.every((e) => e.is_paid)
  const todayStr = new Date().toISOString().split('T')[0]

  const statusPillClass =
    monthEntries.length === 0
      ? 'border-white/10 bg-white/5 text-white/70'
      : unpaidMonthEntries.length === 0
        ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
        : 'border-amber-500/30 bg-amber-500/15 text-amber-300'

  const statusLabel =
    monthEntries.length === 0
      ? 'No entries'
      : unpaidMonthEntries.length === 0
        ? 'All Paid'
        : 'Pending Payout'

  return (
    <div className="flex flex-col gap-5">
      {/* 0. Personal Monthly Summary */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              {MONTH_NAMES[month]} Logged
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-white">
              {totalMonthHours.toFixed(1)}h
            </div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              Paid
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-emerald-400">
              {paidMonthHours.toFixed(1)}h
            </div>
          </div>
          {unpaidPayoutVND > 0 && (
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                Est. Unpaid
              </div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-indigo-400">
                {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(
                  unpaidPayoutVND
                )}
              </div>
            </div>
          )}
        </div>

        <span
          className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold tracking-wide ${statusPillClass}`}
        >
          {statusLabel}
        </span>
      </section>

      {/* 1. Project Selection */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/60">
          1. Select Project
        </div>
        {projects.length === 0 ? (
          <p className="text-sm text-white/50">No active projects assigned to your profile.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {projects.map((project) => {
              const isSelected = selectedProjectId === project.id
              return (
                <GlassButton
                  key={project.id}
                  type="button"
                  size="md"
                  material={isSelected ? 'tinted' : 'clear'}
                  className={isSelected ? 'bg-indigo-600 !text-white' : ''}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedProjectId(project.id)
                    setSelectedDates([])
                    setIsModalOpen(false)
                  }}
                >
                  {project.name}
                </GlassButton>
              )
            })}
          </div>
        )}
      </section>

      {/* 2. Calendar Grid */}
      <section
        className={`rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 transition-opacity ${
          selectedProjectId ? 'opacity-100' : 'pointer-events-none opacity-50'
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/60">
            2. Tap Days to Log Time
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton
              type="button"
              size="md"
              material="clear"
              icon={<BoltIcon />}
              onClick={handleFillWeekdays}
              disabled={fillingWeekdays || !selectedProjectId}
              title="Fill 8h on all unlogged Mon-Fri days in this month"
            >
              {fillingWeekdays ? 'Filling...' : 'Fill 8h Weekdays'}
            </GlassButton>
            <div className="inline-flex h-10 items-center rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3.5 text-xs font-semibold tabular-nums text-indigo-300">
              {projectMonthTotals.paid.toFixed(1)}h / {projectMonthTotals.total.toFixed(1)}h paid
            </div>
          </div>
        </div>

        {/* Month Navigation Row */}
        <div className="mb-4 flex items-center justify-between gap-2">
          <GlassButton
            type="button"
            size="md"
            material="clear"
            className="w-10 !px-0"
            aria-label="Previous month"
            onClick={handlePrevMonth}
            icon={<ChevronLeftIcon />}
          />
          <h2 className="text-lg font-bold tracking-tight text-white">
            {MONTH_NAMES[month]} {year}
          </h2>
          <GlassButton
            type="button"
            size="md"
            material="clear"
            className="w-10 !px-0"
            aria-label="Next month"
            onClick={handleNextMonth}
            icon={<ChevronRightIcon />}
          />
        </div>

        {/* Weekday Headers */}
        <div className="mb-2 grid grid-cols-7 gap-2 text-center text-xs font-semibold text-white/50">
          {WEEKDAY_LABELS.map((label) => (
            <div key={label}>{label}</div>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-2 touch-none">
          {days.map((day, idx) => {
            if (!day) return <div key={`empty-${idx}`} />
            const dateStr = `${monthPrefix}-${String(day).padStart(2, '0')}`
            const isToday = dateStr === todayStr
            const isSelected = selectedDates.includes(dateStr)
            const loggedHours = hoursByDate[dateStr] || 0
            const isPaidDay = paidByDate.has(dateStr)

            let cellClass =
              'border border-white/10 bg-white/[0.03] text-white/85 hover:border-white/20 hover:bg-white/[0.07] cursor-pointer'
            if (isSelected) {
              cellClass =
                'border-2 border-indigo-400 bg-indigo-500/20 text-indigo-200 font-bold cursor-pointer'
            } else if (isPaidDay) {
              cellClass =
                'border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 font-semibold cursor-default'
            } else if (isToday) {
              cellClass =
                'border-2 border-indigo-400/70 bg-white/[0.04] text-indigo-300 font-bold cursor-pointer hover:bg-white/[0.08]'
            }

            return (
              <button
                key={dateStr}
                type="button"
                onPointerDown={(e) => handlePointerDown(dateStr, e)}
                onPointerEnter={() => handlePointerEnter(dateStr)}
                className={`flex aspect-square w-full flex-col items-center justify-center rounded-xl text-sm transition-all select-none ${cellClass}`}
              >
                <span>{day}</span>
                {loggedHours > 0 && (
                  <span
                    className={`mt-0.5 text-[11px] font-bold tabular-nums ${
                      isPaidDay ? 'text-emerald-300' : 'text-indigo-300'
                    }`}
                  >
                    {isPaidDay ? '✓ ' : ''}
                    {loggedHours.toFixed(1)}h
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </section>

      {/* 3. Request Payment Footer */}
      {currentEntries.length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <div>
            <h3 className="text-sm font-semibold text-white">End of Month?</h3>
            <p className="mt-0.5 text-xs text-white/60">
              Request payment for your logged hours.
            </p>
          </div>
          <GlassButton
            type="button"
            size="md"
            material={allPaid ? 'clear' : 'tinted'}
            className={allPaid ? '' : 'bg-indigo-600 !text-white'}
            disabled={allPaid || requestingPayment}
            onClick={handleRequestPaymentClick}
          >
            {allPaid ? 'Already Paid' : requestingPayment ? 'Requesting...' : 'Request Payment'}
          </GlassButton>
        </section>
      )}

      {/* Time Entry Dialog */}
      <GlassDialog
        open={isModalOpen && selectedDates.length > 0}
        onOpenChange={(open) => {
          setIsModalOpen(open)
          if (!open) setSelectedDates([])
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>
            {selectedDates.length > 1
              ? `Log Hours (${selectedDates.length} Days)`
              : `Log Hours — ${selectedDates[0] || ''}`}
          </GlassDialogTitle>
          <GlassDialogDescription>
            {selectedProject ? `Project: ${selectedProject.name}` : 'Enter duration and task.'}
          </GlassDialogDescription>

          <form onSubmit={handleEntryFormSubmit} className="flex flex-col gap-3">
            <input type="hidden" name="dates" value={selectedDates.join(',')} />
            <input type="hidden" name="project_id" value={selectedProjectId} />

            <DurationPickerSmall
              key={selectedDates.join(',')}
              initialMins={
                selectedDates.length === 1
                  ? Math.round((hoursByDate[selectedDates[0]] || 0) * 60)
                  : 0
              }
            />

            <div className="flex flex-col gap-2">
              <label htmlFor="timesheet-task" className="text-xs font-medium text-white/70">
                Task Description
              </label>
              <GlassInput
                id="timesheet-task"
                name="task"
                size="md"
                value={taskInput}
                onValueChange={setTaskInput}
                placeholder="What did you work on?"
                className="w-full"
              />
              <GlassTabs
                aria-label="Task presets"
                size="sm"
                value={
                  TASK_PRESETS.includes(taskInput as (typeof TASK_PRESETS)[number])
                    ? (taskInput as (typeof TASK_PRESETS)[number])
                    : null
                }
                onValueChange={(v) => setTaskInput(v)}
                options={TASK_PRESETS.map((preset) => ({ value: preset, label: preset }))}
              />
            </div>

            <GlassDialogFooter>
              <GlassDialogClose
                onClick={() => {
                  setIsModalOpen(false)
                  setSelectedDates([])
                }}
              >
                Cancel
              </GlassDialogClose>
              {hasLoggedTimeInSelection && (
                <GlassDialogClose
                  disabled={isSubmittingEntry}
                  onClick={handleClearSelection}
                >
                  Clear
                </GlassDialogClose>
              )}
              <GlassDialogClose type="submit" variant="solid" disabled={isSubmittingEntry}>
                {isSubmittingEntry ? 'Saving...' : 'Save Entry'}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Fill 8h Weekdays Confirmation */}
      <GlassDialog alert controller={confirmFill.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>Fill 8h Weekdays?</GlassDialogTitle>
          <GlassDialogDescription>
            Fill 8h for {pendingFillCount} unlogged weekday(s) in {MONTH_NAMES[month]}?
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              Fill Hours
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Request Payment Confirmation */}
      <GlassDialog alert controller={confirmPayment.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>Request Payment?</GlassDialogTitle>
          <GlassDialogDescription>
            Send a payment request for {MONTH_NAMES[month]} {year}?
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              Request
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}

function DurationPickerSmall({ initialMins = 0 }: { initialMins?: number }) {
  const [h, setH] = useState(initialMins > 0 ? Math.floor(initialMins / 60).toString() : '')
  const [m, setM] = useState(initialMins > 0 ? (initialMins % 60).toString() : '')
  const totalMins = Number(h || 0) * 60 + Number(m || 0)

  const handleChipClick = (hours: string) => {
    setH(hours)
    setM('0')
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-white/70">Duration</span>
        <GlassButtonGroup aria-label="Quick duration presets" material="clear" size="sm">
          {['1', '2', '4', '8'].map((val, idx) => (
            <React.Fragment key={val}>
              {idx > 0 && <GlassButtonGroupSeparator />}
              <GlassButtonGroupItem onClick={() => handleChipClick(val)}>
                {val}h
              </GlassButtonGroupItem>
            </React.Fragment>
          ))}
        </GlassButtonGroup>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <GlassInput
          type="number"
          size="md"
          min="0"
          max="24"
          placeholder="0"
          value={h}
          onValueChange={setH}
          end="h"
          clearable={false}
          aria-label="Hours"
          className="w-full"
        />
        <GlassInput
          type="number"
          size="md"
          min="0"
          max="59"
          placeholder="0"
          value={m}
          onValueChange={setM}
          end="m"
          clearable={false}
          aria-label="Minutes"
          className="w-full"
        />
      </div>

      <input type="hidden" name="duration" value={totalMins > 0 ? totalMins : ''} required />
    </div>
  )
}
