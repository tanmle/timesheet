'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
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

const ALL_MEMBERS_VALUE = '__all__'

export default function TimesheetInvoicePicker({ members, onLoaded }: TimesheetInvoicePickerProps) {
  const initial = defaultRange()
  const [startDate, setStartDate] = useState(initial.start)
  const [endDate, setEndDate] = useState(initial.end)
  const [userId, setUserId] = useState('')
  const [loading, setLoading] = useState(false)

  const memberOptions = [
    { value: ALL_MEMBERS_VALUE, label: 'All Team Members' },
    ...members.map((m) => ({ value: m.id, label: m.full_name })),
  ]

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
    <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="mb-4">
        <h3 className="text-base font-bold text-slate-100">Or Generate Directly from Timesheet</h3>
        <p className="mt-1 text-xs text-slate-400">
          Pull logged hours straight from your database — no Excel export needed.
        </p>
      </div>

      {/* 48px row: GlassSelect is always 48px, so inputs and button use size="lg" */}
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr_auto]">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-neutral-900 dark:text-white">From</span>
          <GlassInput
            size="lg"
            type="date"
            clearable={false}
            material="clear"
            className="w-full"
            inputClassName="[color-scheme:dark]"
            value={startDate}
            onValueChange={setStartDate}
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-neutral-900 dark:text-white">To</span>
          <GlassInput
            size="lg"
            type="date"
            clearable={false}
            material="clear"
            className="w-full"
            inputClassName="[color-scheme:dark]"
            value={endDate}
            onValueChange={setEndDate}
          />
        </label>

        <GlassSelect
          label="Team Member"
          className="w-full"
          value={userId || ALL_MEMBERS_VALUE}
          onValueChange={(val) => setUserId(!val || val === ALL_MEMBERS_VALUE ? '' : val)}
          options={memberOptions}
        />

        <GlassButton
          size="lg"
          material="tinted"
          className="w-full bg-indigo-500 text-white lg:w-auto"
          onClick={handleLoad}
          disabled={loading}
        >
          {loading ? 'Loading...' : 'Load from Timesheet'}
        </GlassButton>
      </div>
    </div>
  )
}
