'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { getProjectHistoryForCV, type CVProjectHistoryItem } from '../actions'
import { ClockIcon } from '../icons'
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
  const [items, setItems] = useState<CVProjectHistoryItem[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)

  const handleLoad = async () => {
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
      setDialogOpen(true)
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
    setDialogOpen(false)
  }

  return (
    <>
      <GlassButton
        size="sm"
        material="clear"
        icon={<ClockIcon />}
        iconPosition="start"
        onClick={handleLoad}
        disabled={loading}
        title="Import verified project hours from your timesheet"
      >
        {loading ? 'Loading…' : 'Import Timesheet'}
      </GlassButton>

      <GlassDialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <GlassDialogContent>
          <GlassDialogTitle>Import from Timesheet</GlassDialogTitle>
          <GlassDialogDescription>
            Choose a logged project to add its verified hours to your work experience.
          </GlassDialogDescription>

          <div className="min-h-0 max-h-64 overflow-y-auto space-y-1.5 my-2">
            {items.map((item) => (
              <button
                key={item.projectName}
                type="button"
                onClick={() => importItem(item)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-white/[0.1] cursor-pointer"
              >
                <span className="font-medium truncate">{item.projectName}</span>
                <span className="shrink-0 text-xs opacity-70">{item.totalHours}h</span>
              </button>
            ))}
          </div>

          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </>
  )
}
