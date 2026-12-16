'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { createClient } from '@/utils/supabase/client'
import { GlassButton } from '@/components/liquid-glass'

type CalendarEntry = {
  date: string
  duration_minutes: number
  task_description: string
  project_id: string
  profiles: { full_name?: string | null } | null
  projects: { name?: string | null } | null
}

interface TeamCalendarProps {
  isAdmin: boolean
  month?: number
  year?: number
  entries?: CalendarEntry[]
  loading?: boolean
  onMonthChange?: (month0Indexed: number, year: number) => void
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const DAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function getHeatClasses(hours: number, maxHours: number): string {
  if (hours === 0) return 'border-transparent bg-transparent'
  const intensity = Math.min(hours / Math.max(maxHours, 1), 1)
  if (intensity < 0.25) return 'border-indigo-400/15 bg-indigo-400/10'
  if (intensity < 0.5) return 'border-indigo-400/30 bg-indigo-400/20'
  if (intensity < 0.75) return 'border-indigo-400/45 bg-indigo-400/35'
  return 'border-teal-400/40 bg-teal-400/30'
}

function formatYMD(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default function TeamCalendar({
  isAdmin,
  month: controlledMonth,
  year: controlledYear,
  entries: controlledEntries,
  loading: controlledLoading,
  onMonthChange,
}: TeamCalendarProps) {
  const now = new Date()
  const [localMonth, setLocalMonth] = useState(now.getMonth())
  const [localYear, setLocalYear] = useState(now.getFullYear())
  const [fetchedEntries, setFetchedEntries] = useState<CalendarEntry[]>([])
  const [localLoading, setLocalLoading] = useState(true)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const supabase = useMemo(() => createClient(), [])

  const month = controlledMonth ?? localMonth
  const year = controlledYear ?? localYear
  const isControlledEntries = controlledEntries !== undefined
  const entries = isControlledEntries ? controlledEntries : fetchedEntries
  const loading = isControlledEntries ? (controlledLoading ?? false) : localLoading

  // Fetch entries only when parent doesn't supply them (e.g. All Months / Life Time)
  useEffect(() => {
    if (isControlledEntries) return

    let active = true
    const fetchEntries = async () => {
      const firstDate = `${year}-${String(month + 1).padStart(2, '0')}-01`
      const lastDay = new Date(year, month + 1, 0).getDate()
      const lastDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

      let query = supabase
        .from('time_entries')
        .select('date, duration_minutes, task_description, project_id, profiles(full_name), projects(name)')
        .gte('date', firstDate)
        .lte('date', lastDate)
        .order('date', { ascending: true })

      if (!isAdmin) {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          query = query.eq('user_id', user.id)
        }
      }

      const { data } = await query
      if (!active) return
      setFetchedEntries((data as unknown as CalendarEntry[]) || [])
      setLocalLoading(false)
    }

    void fetchEntries()
    return () => {
      active = false
    }
  }, [month, year, isAdmin, isControlledEntries, supabase])

  // Close popover on outside click or Escape
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setSelectedDate(null)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedDate(null)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const firstDayOfWeek = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const todayStr = formatYMD(now)

  const { hoursByDate, entriesByDate } = useMemo(() => {
    const hMap: Record<string, number> = {}
    const eMap: Record<string, CalendarEntry[]> = {}

    entries.forEach((e) => {
      const h = e.duration_minutes / 60
      hMap[e.date] = (hMap[e.date] || 0) + h
      if (!eMap[e.date]) eMap[e.date] = []
      eMap[e.date].push(e)
    })

    return { hoursByDate: hMap, entriesByDate: eMap }
  }, [entries])

  const maxHoursInMonth = Math.max(...Object.values(hoursByDate), 0)

  const selectedDayDetails = useMemo(() => {
    if (!selectedDate || !entriesByDate[selectedDate]) return []
    const byPerson: Record<
      string,
      { name: string; hours: number; tasks: { project: string; desc: string; hours: number }[] }
    > = {}

    entriesByDate[selectedDate].forEach((e) => {
      const personName = e.profiles?.full_name || 'You'
      if (!byPerson[personName]) {
        byPerson[personName] = { name: personName, hours: 0, tasks: [] }
      }
      const h = e.duration_minutes / 60
      byPerson[personName].hours += h
      byPerson[personName].tasks.push({
        project: e.projects?.name || 'Unknown',
        desc: e.task_description,
        hours: h,
      })
    })

    return Object.values(byPerson).sort((a, b) => b.hours - a.hours)
  }, [selectedDate, entriesByDate])

  const totalSelectedHours = selectedDayDetails.reduce((acc, p) => acc + p.hours, 0)

  const days: (number | null)[] = []
  for (let i = 0; i < firstDayOfWeek; i++) days.push(null)
  for (let d = 1; d <= daysInMonth; d++) days.push(d)

  const handlePrev = () => {
    setSelectedDate(null)
    const nextMonth = month === 0 ? 11 : month - 1
    const nextYear = month === 0 ? year - 1 : year
    if (onMonthChange) onMonthChange(nextMonth, nextYear)
    else {
      setLocalLoading(true)
      setLocalMonth(nextMonth)
      setLocalYear(nextYear)
    }
  }

  const handleNext = () => {
    setSelectedDate(null)
    const nextMonth = month === 11 ? 0 : month + 1
    const nextYear = month === 11 ? year + 1 : year
    if (onMonthChange) onMonthChange(nextMonth, nextYear)
    else {
      setLocalLoading(true)
      setLocalMonth(nextMonth)
      setLocalYear(nextYear)
    }
  }

  const totalMonthHours = Object.values(hoursByDate).reduce((a, b) => a + b, 0)
  const activeDays = Object.keys(hoursByDate).length

  return (
    <section aria-label="Activity calendar" className="relative rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-white">
            {isAdmin ? 'Team Activity' : 'Your Activity'}
          </h3>
          <p className="text-xs text-white/50">
            {activeDays} active day{activeDays !== 1 ? 's' : ''} · {totalMonthHours.toFixed(1)}h total
          </p>
        </div>
        {/* Legend */}
        <div className="flex items-center gap-1">
          <span className="mr-1 text-[10px] text-white/50">Less</span>
          {[0.1, 0.3, 0.6, 1.0].map((i, idx) => (
            <div
              key={idx}
              className={`size-3 rounded-[3px] border ${getHeatClasses(i * 10, 10)}`}
            />
          ))}
          <span className="ml-1 text-[10px] text-white/50">More</span>
        </div>
      </div>

      {/* Month Navigation */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <GlassButton
          size="md"
          material="clear"
          className="w-10 !px-0"
          onClick={handlePrev}
          aria-label="Previous month"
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
              <polyline points="15 18 9 12 15 6" />
            </svg>
          }
        />
        <h2 className="text-lg font-bold tracking-tight text-white">
          {MONTH_NAMES[month]} {year}
        </h2>
        <GlassButton
          size="md"
          material="clear"
          className="w-10 !px-0"
          onClick={handleNext}
          aria-label="Next month"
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
              <polyline points="9 18 15 12 9 6" />
            </svg>
          }
        />
      </div>

      {/* Day Labels */}
      <div className="mb-2 grid grid-cols-7 gap-1 text-center">
        {DAY_LABELS.map((d) => (
          <div key={d} className="py-1 text-[11px] font-semibold text-white/45">
            {d}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      {loading ? (
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="aspect-square animate-pulse rounded-xl bg-white/[0.06]" />
          ))}
        </div>
      ) : (
        <div className="relative grid grid-cols-7 gap-1">
          {days.map((day, idx) => {
            if (day === null) return <div key={`e-${idx}`} />

            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
            const hours = hoursByDate[dateStr] || 0
            const isToday = dateStr === todayStr
            const isSelected = dateStr === selectedDate
            const isWeekend = idx % 7 === 0 || idx % 7 === 6

            return (
              <div key={idx} className="relative">
                <button
                  type="button"
                  onClick={() => hours > 0 && setSelectedDate(isSelected ? null : dateStr)}
                  className={`relative flex aspect-square w-full flex-col items-center justify-center gap-0.5 rounded-xl border text-[13px] transition ${
                    isSelected
                      ? 'border-2 border-indigo-400 bg-indigo-400/20'
                      : isToday
                        ? 'border-2 border-indigo-400/40 ' + getHeatClasses(hours, maxHoursInMonth)
                        : getHeatClasses(hours, maxHoursInMonth)
                  } ${
                    isWeekend && hours === 0
                      ? 'text-white/25'
                      : hours > 0
                        ? 'cursor-pointer font-bold text-white hover:brightness-110'
                        : 'cursor-default font-normal text-white/60'
                  } ${isToday ? 'font-bold' : ''}`}
                >
                  <span>{day}</span>
                  {hours > 0 && (
                    <span
                      className={`text-[10px] font-extrabold leading-none tabular-nums ${
                        hours >= maxHoursInMonth * 0.75 ? 'text-teal-300' : 'text-indigo-300'
                      }`}
                    >
                      {hours.toFixed(1)}h
                    </span>
                  )}
                  {isToday && (
                    <span className="absolute bottom-1 size-1 rounded-full bg-indigo-400" />
                  )}
                </button>

                {/* Popover for selected day */}
                {isSelected && hours > 0 && (
                  <div
                    ref={popoverRef}
                    className="absolute bottom-[calc(100%+10px)] left-1/2 z-50 w-60 -translate-x-1/2 rounded-2xl border border-indigo-400/20 bg-[#091328]/95 p-3.5 shadow-2xl backdrop-blur-xl"
                  >
                    <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-bold text-white">
                        {new Date(year, month, day).toLocaleDateString('en-US', {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300 tabular-nums">
                        {totalSelectedHours.toFixed(1)}h
                      </span>
                    </div>

                    <div className="flex max-h-48 flex-col gap-2 overflow-y-auto">
                      {selectedDayDetails.map((person, pIdx) => (
                        <div key={pIdx}>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                              <span
                                className="inline-block size-1.5 rounded-full"
                                style={{ background: `hsl(${pIdx * 60 + 230}, 80%, 70%)` }}
                              />
                              {person.name}
                            </span>
                            <span className="text-[11px] font-bold text-white/70 tabular-nums">
                              {person.hours.toFixed(1)}h
                            </span>
                          </div>
                          {person.tasks.map((task, tIdx) => (
                            <div
                              key={tIdx}
                              className="mb-0.5 flex items-center justify-between gap-2 pl-3 text-[11px] text-white/55"
                            >
                              <span className="truncate">
                                {task.project} — {task.desc}
                              </span>
                              <span className="shrink-0 font-semibold tabular-nums">
                                {task.hours.toFixed(1)}h
                              </span>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
