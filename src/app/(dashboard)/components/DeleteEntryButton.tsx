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
import { deleteTimeEntry } from '../actions'

export default function DeleteEntryButton({
  entryId,
  onSuccess,
}: {
  entryId: string
  onSuccess?: () => void
}) {
  const [isDeleting, setIsDeleting] = useState(false)

  const handleDelete = async () => {
    setIsDeleting(true)
    const toastId = toast.loading('Deleting entry...')

    try {
      await deleteTimeEntry(entryId)
      toast.success('Entry deleted', { id: toastId })
      if (onSuccess) onSuccess()
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete entry'
      toast.error(message, { id: toastId })
      setIsDeleting(false)
    }
  }

  return (
    <GlassDialog alert>
      <GlassDialogTrigger asChild>
        <GlassButton
          type="button"
          size="sm"
          material="clear"
          disabled={isDeleting}
          className="w-8 !px-0 text-rose-400"
          aria-label="Delete entry"
          title="Delete entry"
          icon={
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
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
        <GlassDialogDescription>This action cannot be undone.</GlassDialogDescription>
        <GlassDialogFooter>
          <GlassDialogClose disabled={isDeleting}>Cancel</GlassDialogClose>
          <GlassDialogClose variant="solid" action={handleDelete} disabled={isDeleting}>
            Delete
          </GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}
