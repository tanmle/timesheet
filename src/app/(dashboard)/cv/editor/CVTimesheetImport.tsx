'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { getProjectHistoryForCV, type CVProjectHistoryItem } from '../actions'
import type { CVExperience } from '../types'

interface CVTimesheetImportProps {
  onImport: (exp: CVExperience) => void
}

function formatMonthYear(iso: string): string {
  const [y, m] = iso.split('-').map(Number)
  if (!y || !m) return iso
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' })
}

export default function CVTimesheetImport({ onImport }: CVTimesheetImportProps) {
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<CVProjectHistoryItem[] | null>(null)

  const handleLoad = async () => {
    if (items) {
      setItems(null)
      return
    }
    setLoading(true)
    try {
      const res = await getProjectHistoryForCV()
      if (!res.success) {
        toast.error(res.error || 'Could not load timesheet history')
        return
      }
      if (res.data.length === 0) {
        toast.info('No logged timesheet projects found yet')
        return
      }
      setItems(res.data)
    } finally {
      setLoading(false)
    }
  }

  const importItem = (item: CVProjectHistoryItem) => {
    const startLabel = formatMonthYear(item.firstDate)
    const endLabel = formatMonthYear(item.lastDate)
    const period = startLabel === endLabel ? startLabel : `${startLabel} - ${endLabel}`

    onImport({
      id: `exp-ts-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      period,
      role: 'Software Engineer',
      company: item.projectName,
      highlights: [
        item.description
          ? `${item.description} (${item.totalHours}h logged)`
          : `Delivered product features and maintenance across ${item.totalHours} logged hours.`,
      ],
    })
    toast.success(`Imported ${item.projectName} (${item.totalHours}h)`)
    setItems(null)
  }

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={handleLoad}
        disabled={loading}
        style={{ fontSize: '0.78rem', padding: '6px 10px' }}
        title="Import verified project hours from your timesheet"
      >
        {loading ? 'Loading...' : items ? 'Close Import' : 'Import from Timesheet'}
      </button>

      {items && (
        <div
          style={{
            background: 'var(--surface-container-high, #1e293b)',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 10,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            minWidth: 240,
            zIndex: 20,
          }}
        >
          {items.map((item) => (
            <button
              key={item.projectName}
              type="button"
              onClick={() => importItem(item)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '6px 8px',
                borderRadius: 6,
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '0.78rem',
              }}
            >
              <span style={{ fontWeight: 600 }}>{item.projectName}</span>
              <span style={{ opacity: 0.7 }}>{item.totalHours}h</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
