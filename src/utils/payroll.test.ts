import { describe, expect, it } from 'vitest'
import {
  calculateEmployeeSelectedTotals,
  calculateFixedPayrollSummary,
  formatPeriodFromDates,
  getBusinessDaysInMonth,
  roundVND,
} from './payroll'

describe('roundVND', () => {
  it('rounds to whole dong', () => {
    expect(roundVND(1234.4)).toBe(1234)
    expect(roundVND(1234.5)).toBe(1235)
  })
  it('treats non-finite values as 0', () => {
    expect(roundVND(NaN)).toBe(0)
    expect(roundVND(Infinity)).toBe(0)
  })
})

describe('getBusinessDaysInMonth', () => {
  it('counts Mon-Fri days', () => {
    expect(getBusinessDaysInMonth(2026, 1)).toBe(20) // Feb 2026
    expect(getBusinessDaysInMonth(2026, 11)).toBe(23) // Dec 2026
  })
})

describe('calculateEmployeeSelectedTotals — hourly', () => {
  const profile = { pricing_type: 'hourly', hourly_rate: 10, exchange_rate: 25000 }

  it('multiplies hours by USD rate and exchange rate', () => {
    const r = calculateEmployeeSelectedTotals(
      [
        { date: '2026-12-01', duration_minutes: 480 },
        { date: '2026-12-02', duration_minutes: 90 },
      ],
      profile
    )
    expect(r.totalHours).toBe(9.5)
    expect(r.totalVND).toBe(9.5 * 10 * 25000)
    expect(r.uniqueDays).toBe(2)
  })

  it('prefers the project exchange rate over the profile one', () => {
    const r = calculateEmployeeSelectedTotals(
      [{ date: '2026-12-01', duration_minutes: 60, projects: { exchange_rate: 26000 } }],
      profile
    )
    expect(r.totalVND).toBe(260000)
  })

  it('returns an integer even when minutes do not divide evenly', () => {
    const r = calculateEmployeeSelectedTotals(
      [{ date: '2026-12-01', duration_minutes: 7 }],
      { pricing_type: 'hourly', hourly_rate: 22.5, exchange_rate: 25450 }
    )
    expect(Number.isInteger(r.totalVND)).toBe(true)
    expect(r.totalVND).toBe(Math.round((7 / 60) * 22.5 * 25450))
  })

  it('pays 0 when no rate is set', () => {
    const r = calculateEmployeeSelectedTotals([{ date: '2026-12-01', duration_minutes: 60 }], null)
    expect(r.totalVND).toBe(0)
  })
})

describe('calculateFixedPayrollSummary', () => {
  it('prorates by worked days / business days of that month', () => {
    // Feb 2026 has 20 business days; 5 worked days → 25%
    const entries = ['2026-02-02', '2026-02-03', '2026-02-04', '2026-02-05', '2026-02-06'].map(date => ({
      date,
      duration_minutes: 480,
    }))
    const r = calculateFixedPayrollSummary(entries, 20_000_000)
    expect(r.uniqueDays).toBe(5)
    expect(r.totalVND).toBe(5_000_000)
  })

  it('counts multiple entries on the same day once', () => {
    const r = calculateFixedPayrollSummary(
      [
        { date: '2026-02-02', duration_minutes: 240 },
        { date: '2026-02-02', duration_minutes: 240 },
      ],
      20_000_000
    )
    expect(r.uniqueDays).toBe(1)
    expect(r.totalVND).toBe(1_000_000)
  })

  it('prorates each month separately across a month boundary', () => {
    // Jan 2026: 22 business days, Feb 2026: 20
    const r = calculateFixedPayrollSummary(
      [
        { date: '2026-01-30', duration_minutes: 480 },
        { date: '2026-02-02', duration_minutes: 480 },
      ],
      22_000_000
    )
    expect(r.totalVND).toBe(Math.round(22_000_000 / 22 + 22_000_000 / 20))
  })

  it('returns integer VND for awkward divisions', () => {
    const r = calculateFixedPayrollSummary([{ date: '2026-12-01', duration_minutes: 480 }], 10_000_000)
    expect(Number.isInteger(r.totalVND)).toBe(true)
  })

  it('handles no entries', () => {
    expect(calculateFixedPayrollSummary([], 10_000_000).totalVND).toBe(0)
  })
})

describe('formatPeriodFromDates', () => {
  it('formats a single month', () => {
    expect(formatPeriodFromDates(['2026-11-03', '2026-11-20'])).toBe('November 2026')
  })
  it('formats a range across months', () => {
    expect(formatPeriodFromDates(['2026-11-20', '2026-10-28'])).toBe('Oct 2026 - Nov 2026')
  })
})
