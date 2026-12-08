/**
 * Round a VND amount to a whole dong. VND has no minor unit, so every amount we
 * show, store or pay must be an integer; doing it in one place keeps the UI,
 * the QR code and the stored payroll total in agreement.
 */
export function roundVND(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  return Math.round(amount)
}

/**
 * Count weekday business days (Monday-Friday) in a 0-indexed month.
 */
export function getBusinessDaysInMonth(year: number, monthIndex: number): number {
  let days = 0
  const d = new Date(year, monthIndex, 1)
  while (d.getMonth() === monthIndex) {
    if (d.getDay() !== 0 && d.getDay() !== 6) days++
    d.setDate(d.getDate() + 1)
  }
  return days
}

/**
 * Calculate prorated fixed salary across the calendar months present in `entries`.
 * Each month's unique worked days are divided by that month's actual business days.
 */
export function calculateFixedPayrollSummary(
  entries: { date: string; duration_minutes: number }[],
  fixedSalary: number,
  fallbackBusinessDays = 22
): { totalVND: number; totalHours: number; uniqueDays: number; businessDaysDisplay: number } {
  if (entries.length === 0) {
    return { totalVND: 0, totalHours: 0, uniqueDays: 0, businessDaysDisplay: fallbackBusinessDays }
  }

  let totalHours = 0
  const monthDates = new Map<string, Set<string>>()

  for (const entry of entries) {
    totalHours += entry.duration_minutes / 60
    const monthKey = entry.date.slice(0, 7) // YYYY-MM
    let dates = monthDates.get(monthKey)
    if (!dates) {
      dates = new Set<string>()
      monthDates.set(monthKey, dates)
    }
    dates.add(entry.date)
  }

  let totalVND = 0
  let uniqueDays = 0
  let businessDaysDisplay = 0

  for (const [monthKey, dates] of monthDates.entries()) {
    const [yStr, mStr] = monthKey.split('-')
    const year = parseInt(yStr, 10)
    const monthIndex = parseInt(mStr, 10) - 1
    const bizDays =
      Number.isFinite(year) && Number.isFinite(monthIndex)
        ? getBusinessDaysInMonth(year, monthIndex)
        : fallbackBusinessDays

    uniqueDays += dates.size
    businessDaysDisplay += bizDays
    totalVND += fixedSalary * (dates.size / (bizDays || fallbackBusinessDays))
  }

  return { totalVND: roundVND(totalVND), totalHours, uniqueDays, businessDaysDisplay }
}

export interface PayrollEntryInput {
  date: string
  duration_minutes: number
  projects?: {
    exchange_rate?: number | null
  } | null
}

export interface PayrollProfileInput {
  pricing_type?: string | null
  fixed_salary?: number | null
  hourly_rate?: number | null
  exchange_rate?: number | null
}

/**
 * Calculate total VND and hours for a set of entries belonging to one employee.
 */
export function calculateEmployeeSelectedTotals(
  entries: PayrollEntryInput[],
  profile: PayrollProfileInput | null | undefined,
  fallbackBusinessDays = 22
): { totalVND: number; totalHours: number; uniqueDays: number; businessDaysDisplay: number } {
  if (profile?.pricing_type === 'fixed') {
    return calculateFixedPayrollSummary(entries, profile.fixed_salary || 0, fallbackBusinessDays)
  }

  let totalVND = 0
  let totalHours = 0
  for (const entry of entries) {
    const hrs = entry.duration_minutes / 60
    const usdRate = profile?.hourly_rate || 0
    const xRate = entry.projects?.exchange_rate || profile?.exchange_rate || 25000
    totalVND += hrs * usdRate * xRate
    totalHours += hrs
  }

  return {
    totalVND: roundVND(totalVND),
    totalHours,
    uniqueDays: new Set(entries.map((e) => e.date)).size,
    businessDaysDisplay: fallbackBusinessDays,
  }
}

/**
 * Format a human-readable period label (e.g. "November 2026" or "Oct - Nov 2026")
 * from a list of `YYYY-MM-DD` entry dates.
 */
export function formatPeriodFromDates(dates: string[]): string {
  if (dates.length === 0) {
    return new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' })
  }

  const sorted = [...dates].sort()
  const [firstY, firstM] = sorted[0].split('-').map(Number)
  const [lastY, lastM] = sorted[sorted.length - 1].split('-').map(Number)

  if (firstY === lastY && firstM === lastM) {
    return new Date(firstY, firstM - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' })
  }

  const firstLabel = new Date(firstY, firstM - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' })
  const lastLabel = new Date(lastY, lastM - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' })
  return `${firstLabel} - ${lastLabel}`
}
