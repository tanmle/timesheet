const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export type ActionResult = { ok: true } | { ok: false; error: string }

/**
 * Parse the comma-separated `dates` field posted by the timesheet form.
 * Returns unique, valid `YYYY-MM-DD` strings, or null if any entry is malformed.
 */
export function parseDatesInput(raw: FormDataEntryValue | null): string[] | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null

  const dates = new Set<string>()
  for (const part of raw.split(',')) {
    const d = part.trim()
    if (!ISO_DATE.test(d)) return null
    const parsed = new Date(`${d}T00:00:00Z`)
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== d) return null
    dates.add(d)
  }
  return dates.size > 0 ? [...dates] : null
}

/** Parse a duration in minutes; valid range is 1..1440. */
export function parseDurationMinutes(raw: FormDataEntryValue | null): number | null {
  if (typeof raw !== 'string') return null
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0 || n > 24 * 60) return null
  return n
}

/** Turn a Postgres/PostgREST error into a message safe to show the user. */
export function describeDbError(error: { message?: string; hint?: string | null } | null | undefined): string {
  if (!error) return 'Unknown error'
  if (error.hint === 'PAID_ENTRY_LOCKED') {
    return `Cannot change hours that are already paid. ${error.message ?? ''}`.trim()
  }
  if (error.hint === 'PAID_ENTRY_IN_RUN') {
    return 'This entry belongs to a payroll run. Delete the run instead.'
  }
  if (error.hint === 'ENTRIES_CHANGED') {
    return 'Some selected entries were already paid or changed. Refresh and try again.'
  }
  return 'Something went wrong. Please try again.'
}
