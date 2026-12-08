import { describe, expect, it } from 'vitest'
import { describeDbError, parseDatesInput, parseDurationMinutes } from './timesheet'
import { parseDuration } from './parseWorklog'

describe('parseDatesInput', () => {
  it('parses and de-duplicates valid dates', () => {
    expect(parseDatesInput('2026-12-01, 2026-12-02,2026-12-01')).toEqual(['2026-12-01', '2026-12-02'])
  })
  it('rejects empty or missing input', () => {
    expect(parseDatesInput(null)).toBeNull()
    expect(parseDatesInput('')).toBeNull()
  })
  it('rejects malformed or impossible dates', () => {
    expect(parseDatesInput('2026-12-01,yesterday')).toBeNull()
    expect(parseDatesInput('2026-02-30')).toBeNull()
    expect(parseDatesInput('2026-1-5')).toBeNull()
  })
})

describe('parseDurationMinutes', () => {
  it('accepts 1..1440', () => {
    expect(parseDurationMinutes('480')).toBe(480)
    expect(parseDurationMinutes('1440')).toBe(1440)
  })
  it('rejects out of range or non-integers', () => {
    expect(parseDurationMinutes('0')).toBeNull()
    expect(parseDurationMinutes('1441')).toBeNull()
    expect(parseDurationMinutes('7.5')).toBeNull()
    expect(parseDurationMinutes('abc')).toBeNull()
    expect(parseDurationMinutes(null)).toBeNull()
  })
})

describe('describeDbError', () => {
  it('explains locked paid entries', () => {
    expect(describeDbError({ message: 'Already paid: 2026-12-01', hint: 'PAID_ENTRY_LOCKED' })).toContain(
      'already paid'
    )
  })
  it('does not leak raw database messages', () => {
    expect(describeDbError({ message: 'relation "x" does not exist' })).toBe(
      'Something went wrong. Please try again.'
    )
  })
})

describe('parseDuration (Clockify)', () => {
  it('converts w/d/h/m to hours', () => {
    expect(parseDuration('1w 1d 2h 30m')).toBe(40 + 8 + 2 + 0.5)
    expect(parseDuration('45m')).toBe(0.75)
    expect(parseDuration('')).toBe(0)
  })
})
