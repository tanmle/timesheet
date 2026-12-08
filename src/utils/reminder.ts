const DEFAULT_ANCHOR = '2026-09-28' // a Monday on which a reminder was sent
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * True on the anchor week and every second week after it.
 * `anchor` is a `YYYY-MM-DD` date (UTC); invalid values fall back to the default.
 */
export function isReminderWeek(now: Date, anchor?: string): boolean {
  let start = new Date(`${anchor || DEFAULT_ANCHOR}T00:00:00Z`)
  if (Number.isNaN(start.getTime())) start = new Date(`${DEFAULT_ANCHOR}T00:00:00Z`)

  const diffDays = Math.floor((now.getTime() - start.getTime()) / DAY_MS)
  if (diffDays < 0) return false
  return Math.floor(diffDays / 7) % 2 === 0
}
