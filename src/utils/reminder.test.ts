import { describe, expect, it } from 'vitest'
import { isReminderWeek } from './reminder'

describe('isReminderWeek', () => {
  const at = (iso: string) => new Date(iso)

  it('fires on the anchor week and every other week', () => {
    expect(isReminderWeek(at('2026-09-28T02:00:00Z'))).toBe(true)
    expect(isReminderWeek(at('2026-10-05T02:00:00Z'))).toBe(false)
    expect(isReminderWeek(at('2026-10-12T02:00:00Z'))).toBe(true)
    expect(isReminderWeek(at('2026-12-07T02:00:00Z'))).toBe(true) // 10 weeks later
  })

  it('never fires before the anchor', () => {
    expect(isReminderWeek(at('2026-09-21T02:00:00Z'))).toBe(false)
  })

  it('honours a custom anchor and ignores invalid ones', () => {
    expect(isReminderWeek(at('2026-10-05T02:00:00Z'), '2026-10-05')).toBe(true)
    expect(isReminderWeek(at('2026-09-28T02:00:00Z'), 'not-a-date')).toBe(true)
  })
})
