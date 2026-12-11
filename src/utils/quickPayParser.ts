import { VIETQR_BANKS } from './vietqr'

const BANK_ALIAS_MAP: Record<string, string> = {
  vcb: 'VCB',
  vietcombank: 'VCB',
  tcb: 'TCB',
  techcombank: 'TCB',
  mb: 'MB',
  mbbank: 'MB',
  tpb: 'TPB',
  tpbank: 'TPB',
  acb: 'ACB',
  bidv: 'BIDV',
  icb: 'ICB',
  vietinbank: 'ICB',
  vpb: 'VPB',
  vpbank: 'VPB',
  vib: 'VIB',
  shb: 'SHB',
  msb: 'MSB',
  ocb: 'OCB',
  hdb: 'HDB',
  hdbank: 'HDB',
  stb: 'STB',
  sacombank: 'STB',
  eib: 'EIB',
  eximbank: 'EIB',
  nab: 'NAB',
  lpb: 'LPB',
  vba: 'VBA',
  agribank: 'VBA',
  cake: 'CAKE',
  timo: 'TIMO',
}

for (const bank of VIETQR_BANKS) {
  BANK_ALIAS_MAP[bank.code.toLowerCase()] = bank.code
}

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Parses Vietnamese shorthand money tokens:
 * - "10k", "10.5k", "10,5k" -> 10000, 10500
 * - "2tr", "2m", "1.5tr", "2tr5" -> 2000000, 1500000, 2500000
 * - "500000", "500.000", "500,000" -> 500000
 * Rejects pure digit strings starting with '0' or >= 9 digits (likely account numbers).
 */
export function parseVietnameseAmount(token: string): number | null {
  const clean = token.trim().toLowerCase()
  if (!clean) return null

  // 2tr5 or 1m5 -> 2,500,000 / 1,500,000
  const compoundMillion = clean.match(/^(\d+)(?:tr|m)(\d)$/)
  if (compoundMillion) {
    const whole = Number(compoundMillion[1])
    const tenth = Number(compoundMillion[2])
    const value = whole * 1_000_000 + tenth * 100_000
    return value > 0 ? value : null
  }

  // 2tr, 1.5tr, 2,5m
  const millionMatch = clean.match(/^(\d+(?:[.,]\d+)?)(?:tr|trieu|m)$/)
  if (millionMatch) {
    const num = Number(millionMatch[1].replace(',', '.'))
    const value = Math.round(num * 1_000_000)
    return Number.isFinite(value) && value > 0 ? value : null
  }

  // 10k, 10.5k, 10,5k
  const thousandMatch = clean.match(/^(\d+(?:[.,]\d+)?)k$/)
  if (thousandMatch) {
    const num = Number(thousandMatch[1].replace(',', '.'))
    const value = Math.round(num * 1_000)
    return Number.isFinite(value) && value > 0 ? value : null
  }

  // Grouped digits like 500.000 or 1,500,000
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(clean)) {
    const value = Number(clean.replace(/[.,]/g, ''))
    return Number.isSafeInteger(value) && value > 0 ? value : null
  }

  // Plain digits like 50000 or 500000 (avoid matching account numbers: starts with 0 or >= 9 digits)
  if (/^[1-9]\d{3,7}$/.test(clean)) {
    const value = Number(clean)
    return Number.isSafeInteger(value) && value >= 1000 ? value : null
  }

  return null
}

export interface ParsedQuickPay {
  amountVND: number
  bankCode: string | null
  accountNumber: string | null
  payeeQuery: string
  note: string
}

export function parseQuickPayInput(rawInput: string): ParsedQuickPay | null {
  const trimmed = rawInput.trim().replace(/\s+/g, ' ')
  if (!trimmed) return null

  const tokens = trimmed.split(' ')
  if (tokens.length < 2) return null

  // Find the first amount token (after at least 1 recipient/account token)
  let amountIdx = -1
  let amountVND: number | null = null
  for (let i = 1; i < tokens.length; i += 1) {
    const parsed = parseVietnameseAmount(tokens[i])
    if (parsed !== null) {
      amountIdx = i
      amountVND = parsed
      break
    }
  }

  if (amountIdx === -1 || amountVND === null) {
    return null
  }

  const headTokens = tokens.slice(0, amountIdx)
  const note = tokens.slice(amountIdx + 1).join(' ').trim()

  let bankCode: string | null = null
  let accountNumber: string | null = null
  const remainingPayeeTokens: string[] = []

  for (const tok of headTokens) {
    const norm = normalizeText(tok)
    if (!bankCode && BANK_ALIAS_MAP[norm]) {
      bankCode = BANK_ALIAS_MAP[norm]
      continue
    }
    if (!accountNumber && /^\d{6,20}$/.test(tok)) {
      accountNumber = tok
      continue
    }
    remainingPayeeTokens.push(tok)
  }

  return {
    amountVND,
    bankCode,
    accountNumber,
    payeeQuery: remainingPayeeTokens.join(' ').trim(),
    note,
  }
}
