'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import styles from './page.module.css'
import { getTimesheetSummaryForInvoice, type TimesheetInvoiceProject } from './actions'

interface TimesheetInvoicePickerProps {
  members: { id: string; full_name: string }[]
  onLoaded: (result: {
    projects: TimesheetInvoiceProject[]
    startDate: string
    endDate: string
    label: string
  }) => void
}

function defaultRange() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const lastDay = String(new Date(y, now.getMonth() + 1, 0).getDate()).padStart(2, '0')
  return { start: `${y}-${m}-01`, end: `${y}-${m}-${lastDay}` }
}

export default function TimesheetInvoicePicker({ members, onLoaded }: TimesheetInvoicePickerProps) {
  const initial = defaultRange()
  const [startDate, setStartDate] = useState(initial.start)
  const [endDate, setEndDate] = useState(initial.end)
  const [userId, setUserId] = useState('')
  const [loading, setLoading] = useState(false)

  const handleLoad = async () => {
    setLoading(true)
    try {
      const projects = await getTimesheetSummaryForInvoice({
        startDate,
        endDate,
        userId: userId || undefined,
      })
      if (projects.length === 0) {
        toast.error('No logged hours found for that period')
        return
      }
      const memberName = userId
        ? members.find((m) => m.id === userId)?.full_name || 'Member'
        : 'All Team'
      onLoaded({ projects, startDate, endDate, label: `${memberName} (${startDate} → ${endDate})` })
      toast.success(`Loaded ${projects.length} project(s) from timesheet`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load timesheet')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={`glass-card ${styles.parsedCard}`} style={{ marginTop: 'var(--space-4)' }}>
      <div className={styles.parsedHeader}>
        <div>
          <h3 className={styles.parsedTitle}>Or Generate Directly from Timesheet</h3>
          <p className="text-muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
            Pull logged hours straight from your database — no Excel export needed.
          </p>
        </div>
      </div>
      <div className={styles.formGrid} style={{ alignItems: 'end' }}>
        <div className={styles.formGroup}>
          <label className={styles.formLabel}>From</label>
          <input
            type="date"
            className={styles.formInput}
            style={{ colorScheme: 'dark' }}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>
        <div className={styles.formGroup}>
          <label className={styles.formLabel}>To</label>
          <input
            type="date"
            className={styles.formInput}
            style={{ colorScheme: 'dark' }}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
        <div className={styles.formGroup}>
          <label className={styles.formLabel}>Team Member</label>
          <select
            className={styles.formInput}
            style={{ colorScheme: 'dark' }}
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
          >
            <option value="" style={{ background: '#0f172a', color: '#f1f5f9' }}>All Team Members</option>
            {members.map((m) => (
              <option key={m.id} value={m.id} style={{ background: '#0f172a', color: '#f1f5f9' }}>
                {m.full_name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.formGroup}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ height: '42px', width: '100%' }}
            onClick={handleLoad}
            disabled={loading}
          >
            {loading ? 'Loading...' : 'Load from Timesheet'}
          </button>
        </div>
      </div>
    </div>
  )
}
