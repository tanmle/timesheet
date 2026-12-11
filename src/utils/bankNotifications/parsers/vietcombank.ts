import type { BankParser, ParseResult } from '../types'

const OTP_PATTERN =
  /(?:\botp\b|\bsmart\s*otp\b|mã\s*xác\s*thực|ma\s*xac\s*thuc|mã\s*otp|ma\s*otp)/i

const PROMO_PATTERN =
  /(?:ưu\s*đãi|uu\s*dai|khuyến\s*mãi|khuyen\s*mai|tích\s*điểm|tich\s*diem|nhận\s*thưởng|nhan\s*thuong|hoàn\s*tiền|hoan\s*tien|giảm\s*giá|giam\s*gia|\bvoucher\b|trúng\s*thưởng|trung\s*thuong|mở\s*thẻ|mo\s*the)/i

const INFO_ALERT_PATTERN =
  /(?:đăng\s*nhập|dang\s*nhap|thiết\s*bị\s*mới|thiet\s*bi\s*moi|cập\s*nhật\s*chính\s*sách|cap\s*nhat\s*chinh\s*sach|bảo\s*trì|bao\s*tri)/i

// Matches Vietcombank OTT Alert and SMS balance change headers:
// - "Số dư TK VCB xxxxx1234 +50,000 VND lúc ..."
// - "Tin chia sẻ nhận biến động số dư. Số dư TK VCB xxxxx1234 +50,000 VND lúc ..."
// - "SD TK 0071000123456 -1.250.000VND luc ..."
const VCB_TX_HEADER_PATTERN =
  /(?:Số\s*dư\s*TK\s*VCB|So\s*du\s*TK\s*VCB|SD\s*TK(?:\s*VCB)?|TK\s*VCB)\s+([0-9A-Za-z*xX]+)\s*([+-])\s*([0-9][0-9.,]*)\s*(VND|VNĐ|đ)\b/i

const TIMESTAMP_PATTERNS = [
  // DD-MM-YYYY HH:mm(:ss)? or DD/MM/YYYY HH:mm(:ss)?
  /\b(?:lúc|luc)\s+(\d{2})[-/](\d{2})[-/](\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/i,
  // HH:mm(:ss)? DD-MM-YYYY or HH:mm(:ss)? DD/MM/YYYY
  /\b(?:lúc|luc)\s+(\d{2}):(\d{2})(?::(\d{2}))?\s+(\d{2})[-/](\d{2})[-/](\d{4})/i,
]

const BALANCE_PATTERN =
  /\b(?:Số\s*dư|So\s*du|SD)\s*:?\s*([0-9][0-9.,]*)\s*(?:VND|VNĐ|đ)\b/i

const REF_SECTION_PATTERN = /\bRef\s*[:.]?\s*(.+)$/i
const FT_CODE_PATTERN = /\b(FT\d{10,})\b/i
const MBVCB_CODE_PATTERN = /\b(MBVCB\.\d+)\b/i

/**
 * Parses a Vietnamese integer/grouped currency string such as "50,000" or "1.250.000".
 * Returns null if the string is not a valid positive number.
 */
function parseVndAmount(raw: string): number | null {
  const cleaned = raw.trim()
  if (!/^\d{1,3}(?:[.,]\d{3})+$|^\d+$/.test(cleaned)) {
    return null
  }
  const digits = cleaned.replace(/[.,]/g, '')
  const value = Number(digits)
  if (!Number.isSafeInteger(value) || value <= 0) {
    return null
  }
  return value
}

/**
 * Extracts a Vietcombank timestamp in Vietnam time (UTC+07:00) and converts it to ISO UTC.
 */
function parseVcbTimestamp(text: string): string | null {
  const dmyFirst = text.match(TIMESTAMP_PATTERNS[0])
  if (dmyFirst) {
    const [, dd, mm, yyyy, hh, min, ss = '00'] = dmyFirst
    return toVietnamIso(yyyy, mm, dd, hh, min, ss)
  }

  const timeFirst = text.match(TIMESTAMP_PATTERNS[1])
  if (timeFirst) {
    const [, hh, min, ss = '00', dd, mm, yyyy] = timeFirst
    return toVietnamIso(yyyy, mm, dd, hh, min, ss)
  }

  return null
}

function toVietnamIso(
  yyyy: string,
  mm: string,
  dd: string,
  hh: string,
  min: string,
  ss: string
): string | null {
  const isoCandidate = `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+07:00`
  const date = new Date(isoCandidate)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return date.toISOString()
}

function extractReferenceAndDescription(text: string): {
  reference: string | null
  description: string | null
} {
  const refMatch = text.match(REF_SECTION_PATTERN)
  let rawTail = refMatch ? refMatch[1].trim() : null

  // If no explicit "Ref" label, check for trailing text after timestamp / balance
  if (!rawTail) {
    let remainder = text
    const balMatch = remainder.match(BALANCE_PATTERN)
    if (balMatch && balMatch.index !== undefined) {
      remainder = remainder.slice(balMatch.index + balMatch[0].length)
    } else {
      for (const pattern of TIMESTAMP_PATTERNS) {
        const tsMatch = remainder.match(pattern)
        if (tsMatch && tsMatch.index !== undefined) {
          remainder = remainder.slice(tsMatch.index + tsMatch[0].length)
          break
        }
      }
    }
    const cleanedTail = remainder.replace(/^[.\s:;,-]+/, '').trim()
    rawTail = cleanedTail.length > 0 ? cleanedTail : null
  }

  if (!rawTail) {
    return { reference: null, description: null }
  }

  const normalizedDesc = rawTail.replace(/\.+$/, '').trim()

  // Prefer explicit VCB FT code or MBVCB reference token when present
  const ftMatch = normalizedDesc.match(FT_CODE_PATTERN)
  if (ftMatch) {
    return { reference: ftMatch[1].toUpperCase(), description: normalizedDesc }
  }

  const mbvcbMatch = normalizedDesc.match(MBVCB_CODE_PATTERN)
  if (mbvcbMatch) {
    return { reference: mbvcbMatch[1].toUpperCase(), description: normalizedDesc }
  }

  // Fallback: if Ref starts with a structured dot-separated trace code (e.g. 065896.071024.151624...)
  const traceMatch = normalizedDesc.match(/^(\d{4,}\.\d{6}\.\d{6})\b/)
  if (traceMatch) {
    return { reference: traceMatch[1], description: normalizedDesc }
  }

  return { reference: null, description: normalizedDesc }
}

export const vietcombankParser: BankParser = {
  bankId: 'vietcombank',
  displayName: 'Vietcombank',
  supportedApps: ['vietcombank', 'vcb', 'vcb digibank'],

  parse(rawNotification: string): ParseResult {
    const text = rawNotification.normalize('NFC').replace(/\s+/g, ' ').trim()

    if (!text) {
      return { kind: 'unrecognized', reason: 'Empty notification text' }
    }

    // Check explicit transaction header first
    const headerMatch = text.match(VCB_TX_HEADER_PATTERN)

    if (!headerMatch) {
      if (OTP_PATTERN.test(text)) {
        return { kind: 'ignored', reason: 'OTP notification' }
      }
      if (PROMO_PATTERN.test(text)) {
        return { kind: 'ignored', reason: 'Promotional notification' }
      }
      if (INFO_ALERT_PATTERN.test(text)) {
        return { kind: 'ignored', reason: 'Informational alert' }
      }
      return {
        kind: 'unrecognized',
        reason: 'Notification does not match Vietcombank transaction format',
      }
    }

    // Guard against spoofed/OTP messages that somehow include a balance-like snippet
    if (OTP_PATTERN.test(text)) {
      return { kind: 'ignored', reason: 'OTP notification' }
    }

    const [, accountNumber, sign, rawAmount] = headerMatch
    const amount = parseVndAmount(rawAmount)
    if (amount === null) {
      return {
        kind: 'unrecognized',
        reason: 'Unable to parse transaction amount',
      }
    }

    const direction = sign === '+' ? 'in' : 'out'
    const transactionAt = parseVcbTimestamp(text)

    // Search for ending balance only after the header match to avoid matching "Số dư TK VCB"
    const afterHeader = text.slice(
      (headerMatch.index ?? 0) + headerMatch[0].length
    )
    const balanceMatch = afterHeader.match(BALANCE_PATTERN)
    const balance = balanceMatch ? parseVndAmount(balanceMatch[1]) : null

    const { reference, description } = extractReferenceAndDescription(text)

    return {
      kind: 'transaction',
      transaction: {
        direction,
        amount,
        currency: 'VND',
        accountNumber,
        balance,
        description,
        reference,
        transactionAt,
      },
    }
  },
}
