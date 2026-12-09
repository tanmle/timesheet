const PBKDF2_ITERATIONS = 310_000
export const VAULT_VERIFIER_PLAINTEXT = 'MYDAY_2FA_VAULT_V1'

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64')
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function fromBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'))
  }
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function randomSaltBase64(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength)
  globalThis.crypto.getRandomValues(bytes)
  return toBase64(bytes)
}

export function generateRecoveryKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(24)
  globalThis.crypto.getRandomValues(bytes)
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length])
  return [
    chars.slice(0, 4).join(''),
    chars.slice(4, 8).join(''),
    chars.slice(8, 12).join(''),
    chars.slice(12, 16).join(''),
    chars.slice(16, 20).join(''),
    chars.slice(20, 24).join(''),
  ].join('-')
}

/** Derive an AES-256-GCM key from a passphrase + base64 salt. */
export async function deriveVaultKey(
  passphrase: string,
  saltBase64: string,
  extractable = false
): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  )

  const salt = new Uint8Array(fromBase64(saltBase64))
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    extractable,
    ['encrypt', 'decrypt']
  )
}

const TODAY_VAULT_PREFIX = 'myday_vault_today_'

export async function saveTodayVaultKey(userId: string, key: CryptoKey): Promise<void> {
  if (typeof window === 'undefined' || !userId) return
  const jwk = await globalThis.crypto.subtle.exportKey('jwk', key)
  const now = new Date()
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0).getTime()
  window.localStorage.setItem(
    `${TODAY_VAULT_PREFIX}${userId}`,
    JSON.stringify({ jwk, expiresAt: endOfDay })
  )
}

export async function loadTodayVaultKey(userId: string): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !userId) return null
  const storageKey = `${TODAY_VAULT_PREFIX}${userId}`
  const raw = window.localStorage.getItem(storageKey)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as { jwk?: JsonWebKey; expiresAt?: number }
    if (!parsed.jwk || !parsed.expiresAt || Date.now() >= parsed.expiresAt) {
      window.localStorage.removeItem(storageKey)
      return null
    }
    return await globalThis.crypto.subtle.importKey(
      'jwk',
      parsed.jwk,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    )
  } catch {
    window.localStorage.removeItem(storageKey)
    return null
  }
}

export function normalizeRecoveryKey(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const groups: string[] = []
  for (let i = 0; i < clean.length; i += 4) {
    groups.push(clean.slice(i, i + 4))
  }
  return groups.join('-')
}

export function hasTodayVaultKey(userId: string): boolean {
  if (typeof window === 'undefined' || !userId) return false
  return window.localStorage.getItem(`${TODAY_VAULT_PREFIX}${userId}`) !== null
}

export function clearTodayVaultKeys(): void {
  if (typeof window === 'undefined') return
  for (let i = window.localStorage.length - 1; i >= 0; i--) {
    const k = window.localStorage.key(i)
    if (k && k.startsWith(TODAY_VAULT_PREFIX)) {
      window.localStorage.removeItem(k)
    }
  }
}

export async function encryptVaultText(
  key: CryptoKey,
  plaintext: string
): Promise<{ ciphertext: string; iv: string }> {
  const iv = new Uint8Array(12)
  globalThis.crypto.getRandomValues(iv)
  const enc = new TextEncoder()
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(plaintext)
  )
  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
  }
}

export async function decryptVaultText(
  key: CryptoKey,
  ciphertextBase64: string,
  ivBase64: string
): Promise<string> {
  const iv = new Uint8Array(fromBase64(ivBase64))
  const data = new Uint8Array(fromBase64(ciphertextBase64))
  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  )
  return new TextDecoder().decode(decrypted)
}

/** Generate an ECDH P-256 identity keypair (base64 SPKI + PKCS8) for zero-knowledge sharing. */
export async function generateIdentityKeyPair(): Promise<{
  publicKeySpkiB64: string
  privateKeyPkcs8B64: string
}> {
  const pair = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  )
  const [spki, pkcs8] = await Promise.all([
    globalThis.crypto.subtle.exportKey('spki', pair.publicKey),
    globalThis.crypto.subtle.exportKey('pkcs8', pair.privateKey),
  ])
  return {
    publicKeySpkiB64: toBase64(new Uint8Array(spki)),
    privateKeyPkcs8B64: toBase64(new Uint8Array(pkcs8)),
  }
}

/** Derive a shared AES-256-GCM key between our private key and a peer's public key. */
export async function deriveEcdhSharedKey(
  myPrivateKeyPkcs8B64: string,
  peerPublicKeySpkiB64: string
): Promise<CryptoKey> {
  const [privKey, pubKey] = await Promise.all([
    globalThis.crypto.subtle.importKey(
      'pkcs8',
      new Uint8Array(fromBase64(myPrivateKeyPkcs8B64)),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveKey']
    ),
    globalThis.crypto.subtle.importKey(
      'spki',
      new Uint8Array(fromBase64(peerPublicKeySpkiB64)),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    ),
  ])

  return globalThis.crypto.subtle.deriveKey(
    { name: 'ECDH', public: pubKey },
    privKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

/** Generate a cryptographically random password with mixed character classes. */
export function generateStrongPassword(length = 20): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '!@#$%^&*-_=+'
  const all = upper + lower + digits + symbols

  const pick = (pool: string, byte: number) => pool[byte % pool.length]
  const bytes = new Uint8Array(length)
  globalThis.crypto.getRandomValues(bytes)

  const chars = Array.from(bytes, (b) => pick(all, b))
  if (length >= 4) {
    chars[0] = pick(upper, bytes[0])
    chars[1] = pick(lower, bytes[1])
    chars[2] = pick(digits, bytes[2])
    chars[3] = pick(symbols, bytes[3])
    for (let i = chars.length - 1; i > 0; i--) {
      const j = bytes[i] % (i + 1)
      ;[chars[i], chars[j]] = [chars[j], chars[i]]
    }
  }
  return chars.join('')
}
