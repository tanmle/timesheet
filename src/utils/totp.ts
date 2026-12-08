const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export type TotpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512'

export type ParsedOtpAuth = {
  issuer: string
  accountLabel: string
  secret: string
  algorithm: TotpAlgorithm
  digits: 6 | 8
  period: 15 | 30 | 60
}

/** Normalize and decode an RFC 4648 Base32 secret (ignoring spaces/hyphens/padding). */
export function base32ToBytes(input: string): Uint8Array {
  const cleaned = input.toUpperCase().replace(/[\s\-=]/g, '')
  if (!cleaned) throw new Error('Secret is empty')

  let bits = 0
  let value = 0
  const out: number[] = []

  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch)
    if (idx === -1) {
      throw new Error('Invalid Base32 character in secret')
    }
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }

  return new Uint8Array(out)
}

/** Parse a standard `otpauth://totp/...` URI. */
export function parseOtpAuthUri(raw: string): ParsedOtpAuth {
  const trimmed = raw.trim()
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error('Invalid otpauth:// URI')
  }

  if (url.protocol !== 'otpauth:' || url.hostname.toLowerCase() !== 'totp') {
    throw new Error('Only otpauth://totp/ URIs are supported')
  }

  const secret = (url.searchParams.get('secret') || '').trim().toUpperCase()
  if (!secret) throw new Error('Missing secret in otpauth URI')
  base32ToBytes(secret) // validate Base32

  const rawLabel = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
  let issuer = (url.searchParams.get('issuer') || '').trim()
  let accountLabel = rawLabel

  if (rawLabel.includes(':')) {
    const [prefix, ...rest] = rawLabel.split(':')
    if (!issuer) issuer = prefix.trim()
    accountLabel = rest.join(':').trim()
  }

  const algParam = (url.searchParams.get('algorithm') || 'SHA1').toUpperCase()
  const algorithm: TotpAlgorithm =
    algParam === 'SHA256' || algParam === 'SHA512' ? algParam : 'SHA1'

  const digitsParam = Number(url.searchParams.get('digits') || 6)
  const digits: 6 | 8 = digitsParam === 8 ? 8 : 6

  const periodParam = Number(url.searchParams.get('period') || 30)
  const period: 15 | 30 | 60 =
    periodParam === 15 || periodParam === 60 ? periodParam : 30

  return {
    issuer: issuer || accountLabel || 'Unknown',
    accountLabel,
    secret,
    algorithm,
    digits,
    period,
  }
}

function mapHashName(alg: TotpAlgorithm): 'SHA-1' | 'SHA-256' | 'SHA-512' {
  if (alg === 'SHA256') return 'SHA-256'
  if (alg === 'SHA512') return 'SHA-512'
  return 'SHA-1'
}

async function hotpAtCounter(
  keyBytes: Uint8Array,
  counter: number,
  digits: number,
  algorithm: TotpAlgorithm
): Promise<string> {
  const counterBuf = new ArrayBuffer(8)
  const view = new DataView(counterBuf)
  const high = Math.floor(counter / 0x100000000)
  const low = counter >>> 0
  view.setUint32(0, high, false)
  view.setUint32(4, low, false)

  const keyCopy = new Uint8Array(keyBytes)
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyCopy,
    { name: 'HMAC', hash: mapHashName(algorithm) },
    false,
    ['sign']
  )

  const sig = new Uint8Array(
    await globalThis.crypto.subtle.sign('HMAC', cryptoKey, counterBuf)
  )
  const offset = sig[sig.length - 1] & 0x0f
  const binary =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff)

  const mod = 10 ** digits
  return String(binary % mod).padStart(digits, '0')
}

export type TotpSnapshot = {
  code: string
  nextCode: string
  remainingSeconds: number
  period: number
}

/** Generate the current and next RFC 6238 TOTP code using WebCrypto. */
export async function generateTotp(
  secretBase32: string,
  options: {
    digits?: number
    period?: number
    algorithm?: TotpAlgorithm
    timestampMs?: number
  } = {}
): Promise<TotpSnapshot> {
  const digits = options.digits === 8 ? 8 : 6
  const period = options.period && options.period > 0 ? options.period : 30
  const algorithm = options.algorithm || 'SHA1'
  const nowSec = Math.floor((options.timestampMs ?? Date.now()) / 1000)
  const counter = Math.floor(nowSec / period)
  const remainingSeconds = period - (nowSec % period)

  const keyBytes = base32ToBytes(secretBase32)
  const [code, nextCode] = await Promise.all([
    hotpAtCounter(keyBytes, counter, digits, algorithm),
    hotpAtCounter(keyBytes, counter + 1, digits, algorithm),
  ])

  return { code, nextCode, remainingSeconds, period }
}
