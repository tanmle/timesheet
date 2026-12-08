import { describe, expect, it } from 'vitest'
import { base32ToBytes, generateTotp, parseOtpAuthUri } from './totp'
import {
  decryptVaultText,
  deriveVaultKey,
  encryptVaultText,
  generateRecoveryKey,
  randomSaltBase64,
} from './vaultCrypto'

describe('totp engine (RFC 6238)', () => {
  // RFC 6238 Appendix B test vector for SHA1 at t = 59s ("12345678901234567890" -> GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ)
  const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

  it('matches RFC 6238 SHA1 test vector at t=59s', async () => {
    const res = await generateTotp(rfcSecret, {
      digits: 8,
      period: 30,
      algorithm: 'SHA1',
      timestampMs: 59 * 1000,
    })
    expect(res.code).toBe('94287082')
    expect(res.remainingSeconds).toBe(1)
  })

  it('computes 6-digit codes and nextCode preview', async () => {
    const a = await generateTotp(rfcSecret, { digits: 6, period: 30, timestampMs: 59 * 1000 })
    const b = await generateTotp(rfcSecret, { digits: 6, period: 30, timestampMs: 60 * 1000 })
    expect(a.nextCode).toBe(b.code)
    expect(a.code).toHaveLength(6)
  })

  it('parses otpauth://totp URIs', () => {
    const parsed = parseOtpAuthUri(
      'otpauth://totp/GitHub:tanmle?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&algorithm=SHA256&digits=6&period=30'
    )
    expect(parsed).toEqual({
      issuer: 'GitHub',
      accountLabel: 'tanmle',
      secret: 'JBSWY3DPEHPK3PXP',
      algorithm: 'SHA256',
      digits: 6,
      period: 30,
    })
  })

  it('rejects invalid base32 or non-totp URIs', () => {
    expect(() => base32ToBytes('INVALID!@#')).toThrow()
    expect(() => parseOtpAuthUri('otpauth://hotp/Test?secret=JBSWY3DPEHPK3PXP')).toThrow()
  })
})

describe('vaultCrypto (AES-256-GCM)', () => {
  it('encrypts and decrypts with matching passphrase and fails with wrong passphrase', async () => {
    const salt = randomSaltBase64()
    const key = await deriveVaultKey('super-secret-passphrase', salt)
    const { ciphertext, iv } = await encryptVaultText(key, 'JBSWY3DPEHPK3PXP')

    expect(ciphertext).not.toContain('JBSWY3DPEHPK3PXP')
    expect(await decryptVaultText(key, ciphertext, iv)).toBe('JBSWY3DPEHPK3PXP')

    const wrongKey = await deriveVaultKey('wrong-passphrase', salt)
    await expect(decryptVaultText(wrongKey, ciphertext, iv)).rejects.toThrow()
  })

  it('generates formatted 24-char recovery keys', () => {
    const rk = generateRecoveryKey()
    expect(rk).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/)
  })
})

import { getIssuerLogoUrl, resolveIssuerDomain } from './issuerLogo'

describe('issuerLogo', () => {
  it('resolves known issuers and domains, returning null for unknown names', () => {
    expect(resolveIssuerDomain('GitHub')).toBe('github.com')
    expect(resolveIssuerDomain('Amazon Web Services (AWS)')).toBe('aws.amazon.com')
    expect(resolveIssuerDomain('myday.io.vn')).toBe('myday.io.vn')
    expect(resolveIssuerDomain('Custom App')).toBeNull()
    expect(resolveIssuerDomain('Example')).toBeNull()
    expect(resolveIssuerDomain('X')).toBe('x.com')
    expect(getIssuerLogoUrl('Custom App')).toBeNull()
    expect(getIssuerLogoUrl('Vercel')).toContain('vercel.com')
  })
})

import {
  deriveEcdhSharedKey,
  generateIdentityKeyPair,
  generateStrongPassword,
} from './vaultCrypto'

describe('ECDH sharing & password generator', () => {
  it('derives identical AES-GCM shared keys for sender and recipient', async () => {
    const alice = await generateIdentityKeyPair()
    const bob = await generateIdentityKeyPair()

    const aliceShared = await deriveEcdhSharedKey(alice.privateKeyPkcs8B64, bob.publicKeySpkiB64)
    const bobShared = await deriveEcdhSharedKey(bob.privateKeyPkcs8B64, alice.publicKeySpkiB64)

    const { ciphertext, iv } = await encryptVaultText(aliceShared, 'top-secret-password')
    expect(await decryptVaultText(bobShared, ciphertext, iv)).toBe('top-secret-password')
  })

  it('generates strong passwords of requested length', () => {
    const pw = generateStrongPassword(24)
    expect(pw).toHaveLength(24)
    expect(/[A-Z]/.test(pw)).toBe(true)
    expect(/[a-z]/.test(pw)).toBe(true)
    expect(/[0-9]/.test(pw)).toBe(true)
  })
})
