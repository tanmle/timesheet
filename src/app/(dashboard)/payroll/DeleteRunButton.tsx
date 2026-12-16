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
  GlassDialogTrigger,
} from '@/components/liquid-glass/glass-dialog'
import { deletePayrollRun } from './actions'

export default function DeleteRunButton({
  runId,
  monthName,
}: {
  runId: string
  monthName: string
}) {
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    setDeleting(true)
    const toastId = toast.loading('Deleting payroll run...')
    try {
      await deletePayrollRun(runId)
      toast.success('Payroll run deleted', { id: toastId })
      setOpen(false)
    } catch (error) {
      console.error('Delete payroll run error:', error)
      toast.error('Failed to delete payroll run', { id: toastId })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <GlassDialog alert open={open} onOpenChange={setOpen}>
      <GlassDialogTrigger
        asChild
      >
        <GlassButton
          size="md"
          material="clear"
          className="w-10 !px-0 text-rose-400"
          aria-label={`Delete ${monthName}`}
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
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          }
        />
      </GlassDialogTrigger>
      <GlassDialogContent>
        <GlassDialogTitle>Delete “{monthName}”?</GlassDialogTitle>
        <GlassDialogDescription>
          This removes the payroll run and marks its time entries as unpaid.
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
