'use client'

import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { toast } from 'sonner'
import styles from './page.module.css'
import { addTimeEntry, deleteTimeEntries, requestPayment } from './actions'
import { createClient } from '@/utils/supabase/client'
import { calculateEmployeeSelectedTotals, type PayrollProfileInput } from '@/utils/payroll'

type Project = { id: string, name: string }
type TimeEntry = { date: string, duration_minutes: number, project_id: string, is_paid: boolean }

interface MonthlyTimesheetFormProps {
  projects: Project[]
  entries: TimeEntry[]
  month: number
  year: number
  compensation?: PayrollProfileInput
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

  const handleSave = async (formData: FormData) => {
    const res = await addTimeEntry(formData)
    if (res.ok) toast.success('Hours saved')
    else toast.error(res.error)
  }

  const handleClear = async (formData: FormData) => {
    const res = await deleteTimeEntries(formData)
    if (res.ok) toast.success('Hours cleared')
    else toast.error(res.error)
  }
  const supabase = useMemo(() => createClient(), [])

  // 1. Month-scoped fetch + Real-time Synchronization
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

      // Specific channel for THIS user to avoid global noise
      const channel = supabase
        .channel(`timesheet-sync-${user.id}-${year}-${month}`)
        .on(
          'postgres_changes',
          {
            event: '*', // Listen for any changes (INSERT, UPDATE, DELETE)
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
      channelPromise.then(c => c && supabase.removeChannel(c))
    }
  }, [month, year, initialMonth, initialYear, fetchMonthEntries, supabase])

  // Sync state if initialEntries prop changes (e.g. after server action revalidation on initial month)
  useEffect(() => {
    if (month === initialMonth && year === initialYear) {
      setCurrentEntries(initialEntries)
    }
  }, [initialEntries, month, year, initialMonth, initialYear])

  // Calendar logic helpers
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

  // Group entries for rendering
  const hoursByDate: Record<string, number> = {}
  const paidByDate = new Set<string>()

  currentEntries.forEach(e => {
    if (e.project_id === selectedProjectId) {
      hoursByDate[e.date] = (hoursByDate[e.date] || 0) + (e.duration_minutes / 60)
      if (e.is_paid) paidByDate.add(e.date)
    }
  })

  const days = []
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

  const [isDragging, setIsDragging] = useState(false)

  // Drag listeners
  useEffect(() => {
    const handleUp = () => setIsDragging(false)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('touchend', handleUp)
    return () => {
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('touchend', handleUp)
    }
  }, [])

  const handlePointerDown = (dateStr: string, e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (paidByDate.has(dateStr)) {
      toast.info('This record is already paid.')
      return
    }
    e.target && (e.target as HTMLElement).releasePointerCapture(e.pointerId)
    setIsDragging(true)
    setSelectedDates(prev => prev.includes(dateStr) ? prev.filter(d => d !== dateStr) : [...prev, dateStr])
    setIsModalOpen(true)
  }

  const handlePointerEnter = (dateStr: string) => {
    if (isDragging && !paidByDate.has(dateStr)) {
      setSelectedDates(prev => !prev.includes(dateStr) ? [...prev, dateStr] : prev)
    }
  }

  const hasLoggedTimeInSelection = selectedDates.some(d => (hoursByDate[d] || 0) > 0)
  const [fillingWeekdays, setFillingWeekdays] = useState(false)
  const [taskInput, setTaskInput] = useState('General Work')

  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`
  const monthEntries = currentEntries.filter(e => e.date.startsWith(monthPrefix))
  const totalMonthHours = monthEntries.reduce((s, e) => s + e.duration_minutes / 60, 0)
  const paidMonthHours = monthEntries.filter(e => e.is_paid).reduce((s, e) => s + e.duration_minutes / 60, 0)
  const unpaidMonthEntries = monthEntries.filter(e => !e.is_paid)
  const unpaidPayoutVND = compensation
    ? calculateEmployeeSelectedTotals(unpaidMonthEntries, compensation).totalVND
    : 0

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
    if (!window.confirm(`Fill 8h for ${emptyWeekdays.length} unlogged weekday(s) in ${monthNames[month]}?`)) {
      return
    }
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      {/* 0. Personal Monthly Summary */}
      <section className="glass-card animate-fade-in-up" style={{ padding: 'var(--space-4)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)', alignItems: 'center' }}>
          <div>
            <div className="text-muted" style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase' }}>{monthNames[month]} Logged</div>
            <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 800 }}>{totalMonthHours.toFixed(1)}h</div>
          </div>
          <div>
            <div className="text-muted" style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase' }}>Paid</div>
            <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--tertiary)' }}>{paidMonthHours.toFixed(1)}h</div>
          </div>
          {unpaidPayoutVND > 0 && (
            <div>
              <div className="text-muted" style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase' }}>Est. Unpaid</div>
              <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--primary)' }}>
                {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(unpaidPayoutVND)}
              </div>
            </div>
          )}
        </div>
        <span className={`badge ${monthEntries.length === 0 ? 'badge-info' : unpaidMonthEntries.length === 0 ? 'badge-success' : 'badge-warning'}`}>
          {monthEntries.length === 0 ? 'No entries' : unpaidMonthEntries.length === 0 ? 'All Paid' : 'Pending Payout'}
        </span>
      </section>

      {/* 1. Project Selection */}
      <section className="animate-fade-in-up">
        <label className="input-label" style={{ marginBottom: 'var(--space-3)', display: 'block' }}>1. SELECT PROJECT</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
          {projects.map((project) => {
            const isSelected = selectedProjectId === project.id
            return (
              <label key={project.id} className={styles.projectRadio} style={{ margin: 0 }}>
                <input type="radio" name="project_id" value={project.id} checked={isSelected} onChange={() => { setSelectedProjectId(project.id); setSelectedDates([]); setIsModalOpen(false) }} className="sr-only" required />
                <div style={{ 
                  padding: '10px 20px', borderRadius: 'var(--radius-full)', 
                  border: isSelected ? '2px solid var(--primary)' : '1px solid var(--outline-variant)', 
                  background: isSelected ? 'rgba(var(--primary-rgb), 0.1)' : 'var(--surface-container)', 
                  display: 'flex', alignItems: 'center', gap: 'var(--space-2)', cursor: 'pointer', transition: 'all 0.2s'
                }}>
                  <div style={{ width: '16px', height: '16px', borderRadius: '50%', border: isSelected ? '4px solid var(--primary)' : '1px solid var(--outline)' }} />
                  <span style={{ fontWeight: isSelected ? 600 : 400, color: isSelected ? 'var(--on-surface)' : 'var(--on-surface-variant)' }}>{project.name}</span>
                </div>
              </label>
            )
          })}
        </div>
      </section>

      {/* 2. Calendar Grid */}
      <section className="glass-card-elevated animate-fade-in-up delay-1" style={{ padding: 'var(--space-5)', opacity: selectedProjectId ? 1 : 0.5, pointerEvents: selectedProjectId ? 'auto' : 'none' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: 'var(--space-4)' }}>
          <p className="text-muted" style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600 }}>2. TAP DAYS TO LOG TIME</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleFillWeekdays}
              disabled={fillingWeekdays}
              style={{ fontSize: '0.75rem', padding: '5px 10px', borderRadius: '999px' }}
              title="Fill 8h on all unlogged Mon-Fri days in this month"
            >
              {fillingWeekdays ? 'Filling...' : '⚡ Fill 8h Weekdays'}
            </button>
            <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '4px 12px', borderRadius: '100px', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
              <span className="tabular-nums" style={{ color: '#60A5FA', fontWeight: 700, fontSize: '0.85rem' }}>
                {(() => {
                  const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`
                  let total = 0, paid = 0
                  currentEntries.forEach(e => {
                    if (e.project_id === selectedProjectId && e.date.startsWith(monthStr)) {
                      total += e.duration_minutes / 60
                      if (e.is_paid) paid += e.duration_minutes / 60
                    }
                  })
                  return `${paid.toFixed(1)}h / ${total.toFixed(1)}h paid`
                })()}
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
           <button type="button" onClick={handlePrevMonth} className="btn-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
           <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>{monthNames[month]} {year}</h2>
           <button type="button" onClick={handleNextMonth} className="btn-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 'var(--space-2)', textAlign: 'center', fontWeight: 600, color: 'var(--on-surface-variant)', marginBottom: 'var(--space-3)', fontSize: '0.85rem' }}>
          <div>Su</div><div>Mo</div><div>Tu</div><div>We</div><div>Th</div><div>Fr</div><div>Sa</div>
        </div>
        
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 'var(--space-2)', touchAction: 'none' }}>
          {days.map((day, idx) => {
            if (!day) return <div key={`empty-${idx}`} />
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
            const isToday = dateStr === new Date().toISOString().split('T')[0]
            const isSelected = selectedDates.includes(dateStr)
            const isLastSelected = selectedDates[selectedDates.length - 1] === dateStr
            const loggedHours = hoursByDate[dateStr] || 0
            const isPaidDay = paidByDate.has(dateStr)

            return (
              <div key={idx} style={{ position: 'relative' }}>
                <button type="button" onPointerDown={(e) => handlePointerDown(dateStr, e)} onPointerEnter={() => handlePointerEnter(dateStr)}
                  style={{
                    width: '100%', aspectRatio: '1', borderRadius: '12px',
                    border: isToday ? '2px solid var(--primary)' : (isSelected ? '2px solid var(--primary)' : (isPaidDay ? '1px solid rgba(34, 197, 94, 0.35)' : '1px solid transparent')),
                    background: isSelected ? 'rgba(var(--primary-rgb), 0.14)' : (isPaidDay ? 'rgba(34, 197, 94, 0.08)' : (isToday ? 'transparent' : 'var(--surface-container)')),
                    color: isSelected ? 'var(--primary)' : (isToday ? 'var(--primary)' : (isPaidDay ? 'var(--tertiary)' : 'inherit')),
                    fontWeight: isToday || isSelected || isPaidDay ? 700 : 500, cursor: isPaidDay ? 'default' : 'pointer',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s ease'
                  }}
                >
                  <span>{day}</span>
                  {loggedHours > 0 && <span style={{ fontSize: '0.7rem', color: isPaidDay ? 'var(--tertiary)' : 'var(--primary)', fontWeight: 800 }}>{isPaidDay ? '✓ ' : ''}{loggedHours.toFixed(1)}h</span>}
                </button>

                {isLastSelected && isModalOpen && (
                  <div style={{
                    position: 'absolute', bottom: 'calc(100% + 12px)', left: '50%', transform: 'translateX(-50%)',
                    background: 'rgba(15, 23, 42, 0.94)', backdropFilter: 'blur(16px)', borderRadius: '20px', padding: '16px', 
                    boxShadow: '0 20px 50px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.1)', zIndex: 9999, width: '248px', maxWidth: '88vw',
                    border: '1px solid rgba(255,255,255,0.08)', animation: 'popIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
                  }}>
                    <form action={handleSave} onSubmit={() => setTimeout(() => { setIsModalOpen(false); setSelectedDates([]) }, 500)} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <input type="hidden" name="dates" value={selectedDates.join(',')} />
                      <input type="hidden" name="project_id" value={selectedProjectId} />
                      
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {selectedDates.length > 1 ? `${selectedDates.length} Days Selected` : 'Log hours'}
                        </span>
                        {hasLoggedTimeInSelection && (
                          <button 
                            type="submit"
                            formAction={handleClear}
                            onClick={() => setTimeout(() => { setIsModalOpen(false); setSelectedDates([]) }, 500)}
                            style={{ background: 'rgba(239, 68, 68, 0.1)', border: 'none', color: '#f87171', fontSize: '0.6rem', fontWeight: 700, cursor: 'pointer', padding: '4px 8px', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '4px', transition: 'all 0.2s' }}
                          >
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                            CLEAR
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '8px' }}>
                        <DurationPickerSmall initialMins={selectedDates.length === 1 ? Math.round((hoursByDate[selectedDates[0]] || 0) * 60) : 0} />
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <input
                          type="text"
                          name="task"
                          value={taskInput}
                          onChange={(e) => setTaskInput(e.target.value)}
                          placeholder="What did you work on?"
                          style={{
                            width: '100%',
                            height: '34px',
                            padding: '0 10px',
                            borderRadius: '10px',
                            background: 'rgba(255,255,255,0.04)',
                            border: '1px solid rgba(255,255,255,0.1)',
                            color: '#fff',
                            fontSize: '0.78rem',
                            outline: 'none',
                          }}
                        />
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {['General Work', 'Feature', 'Bug Fix'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setTaskInput(preset)}
                              style={{
                                fontSize: '0.62rem',
                                padding: '2px 6px',
                                borderRadius: '6px',
                                border: '1px solid rgba(255,255,255,0.1)',
                                background: taskInput === preset ? 'rgba(129, 140, 248, 0.25)' : 'rgba(255,255,255,0.04)',
                                color: 'rgba(255,255,255,0.75)',
                                cursor: 'pointer',
                              }}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                        <button 
                          type="button" 
                          onClick={() => { setIsModalOpen(false); setSelectedDates([]) }} 
                          style={{ flex: 1, height: '40px', borderRadius: '12px', background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', fontSize: '0.8125rem', fontWeight: 600, transition: 'all 0.2s' }}
                          onMouseOver={(e) => (e.currentTarget.style.color = '#fff')}
                          onMouseOut={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.4)')}
                        >
                          Cancel
                        </button>
                        <button 
                          type="submit" 
                          className="btn btn-primary"
                          style={{ flex: 2, height: '40px', minHeight: '40px', fontSize: '0.8125rem' }}
                        >
                          Save Entry
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* 3. Request Payment Footer */}
      {currentEntries.length > 0 && (
        <section className="animate-fade-in-up delay-2">
          <div className="glass-card" style={{ padding: 'var(--space-4)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(159, 167, 255, 0.05)' }}>
            <div>
              <h4 style={{ margin: 0, fontSize: '0.9375rem', fontWeight: 600 }}>End of Month?</h4>
              <p className="text-muted" style={{ fontSize: '0.75rem', margin: 0 }}>Request payment for your logged hours.</p>
            </div>
            <button 
              type="button"
              className="btn-primary"
              disabled={currentEntries.every(e => e.is_paid)}
              style={{ padding: '8px 16px', opacity: currentEntries.every(e => e.is_paid) ? 0.5 : 1 }}
              onClick={async () => {
                if (window.confirm(`Request payment for ${monthNames[month]} ${year}?`)) {
                  const res = await requestPayment(monthNames[month], year.toString())
                  if (res.success) toast.success('Payment request sent!')
                }
              }}
            >
              {currentEntries.every(e => e.is_paid) ? 'Already Paid 💰' : 'Request Payment'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}

function DurationPickerSmall({ initialMins = 0 }: { initialMins?: number }) {
  const [h, setH] = useState(initialMins > 0 ? Math.floor(initialMins / 60).toString() : '')
  const [m, setM] = useState(initialMins > 0 ? (initialMins % 60).toString() : '')
  const totalMins = (Number(h || 0) * 60) + Number(m || 0)
  
  const inputStyle: React.CSSProperties = {
    width: '100%', height: '40px', background: 'rgba(255,255,255,0.03)', 
    borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', 
    color: '#fff', textAlign: 'center', fontSize: '0.9375rem', fontWeight: 600,
    outline: 'none', appearance: 'none', MozAppearance: 'textfield', transition: 'all 0.2s'
  }

  const chipStyle: React.CSSProperties = {
    flex: 1, height: '24px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', 
    fontSize: '0.65rem', fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s',
    display: 'flex', alignItems: 'center', justifyContent: 'center'
  }

  const labelStyle: React.CSSProperties = {
    position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)',
    fontSize: '0.6rem', color: 'rgba(255,255,255,0.2)', fontWeight: 800, pointerEvents: 'none',
    letterSpacing: '0.05em'
  }

  const handleChipClick = (hours: string) => {
    setH(hours)
    setM('0')
  }

  return (
    <>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {/* Quick Suggestions */}
        <div style={{ display: 'flex', gap: '6px' }}>
          {['1', '2', '4'].map(val => (
            <button key={val} type="button" onClick={() => handleChipClick(val)} className="time-chip" style={chipStyle}>
              {val}h
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <div style={{ flex: 1, position: 'relative' }}>
             <input type="number" value={h} onChange={e => setH(e.target.value)} placeholder="0" style={inputStyle} min="0" />
             <span style={labelStyle}>H</span>
          </div>
          <div style={{ flex: 1, position: 'relative' }}>
             <input type="number" value={m} onChange={e => setM(e.target.value)} placeholder="0" style={inputStyle} min="0" max="59" />
             <span style={labelStyle}>M</span>
          </div>
        </div>
      </div>
      <input type="hidden" name="duration" value={totalMins > 0 ? totalMins : ''} required />
    </>
  )
}
