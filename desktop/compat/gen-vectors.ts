import fs from 'node:fs'
import path from 'node:path'
import {
  deriveEcdhSharedKey,
  deriveVaultKey,
  encryptVaultText,
  generateIdentityKeyPair,
  generateRecoveryKey,
  randomSaltBase64,
  VAULT_VERIFIER_PLAINTEXT,
} from '../../src/utils/vaultCrypto'
import { generateTotp, parseOtpAuthUri, type TotpAlgorithm } from '../../src/utils/totp'

async function encryptWithFixedIv(key: CryptoKey, plaintext: string, ivBytes: Uint8Array) {
  const enc = new TextEncoder()
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: new Uint8Array(ivBytes) },
    key,
    enc.encode(plaintext)
  )
  return {
    ciphertext: Buffer.from(encrypted).toString('base64'),
    iv: Buffer.from(ivBytes).toString('base64'),
  }
}

async function main() {
  // 1. kdf_verifier
  const passphrase = 'MậtKhẩu_MyDay_2026!🔐'
  const salt = randomSaltBase64(16)
  const vaultKey = await deriveVaultKey(passphrase, salt)
  const verifier = await encryptVaultText(vaultKey, VAULT_VERIFIER_PLAINTEXT)
  const samplePlaintext = JSON.stringify({
    username: 'alice@example.com',
    password: 'S3cur3!Password#2026',
    notes: 'Tiếng Việt UTF-8 notes',
  })
  const sample = await encryptVaultText(vaultKey, samplePlaintext)

  // 2. aead deterministic IV test
  const fixedIv = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  const aeadPlaintext = 'Determinism check payload 🚀'
  const aeadEnc = await encryptWithFixedIv(vaultKey, aeadPlaintext, fixedIv)

  // 3. recovery
  const recoveryKey = generateRecoveryKey()
  const recoverySalt = randomSaltBase64(16)
  const recoveryDerived = await deriveVaultKey(recoveryKey, recoverySalt)
  const recoveryWrapped = await encryptVaultText(recoveryDerived, passphrase)

  // 4. identity_share
  const alice = await generateIdentityKeyPair()
  const bob = await generateIdentityKeyPair()
  const aliceEncPriv = await encryptVaultText(vaultKey, alice.privateKeyPkcs8B64)
  const sharedAB = await deriveEcdhSharedKey(alice.privateKeyPkcs8B64, bob.publicKeySpkiB64)

  const credPayload = JSON.stringify({
    username: 'dev@myday.local',
    password: 'P@ssw0rd!Shared',
    notes: 'Prod DB',
    totp: {
      secret: 'JBSWY3DPEHPK3PXP',
      digits: 6,
      period: 30,
      algorithm: 'SHA1',
    },
  })
  const credShare = await encryptVaultText(sharedAB, credPayload)

  const credNoTotpPayload = JSON.stringify({
    username: 'ops@myday.local',
    password: 'NoTotpPassword123',
    notes: '',
  })
  const credNoTotpShare = await encryptVaultText(sharedAB, credNoTotpPayload)

  const totpPayload = JSON.stringify({
    secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    digits: 8,
    period: 60,
    algorithm: 'SHA256',
  })
  const totpShare = await encryptVaultText(sharedAB, totpPayload)

  // 5. totp (>= 12 cases + RFC 6238)
  const totpCasesInput: Array<{
    secret: string
    digits: 6 | 8
    period: 15 | 30 | 60
    algorithm: TotpAlgorithm
    timestamp_ms: number
  }> = [
    { secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 30, algorithm: 'SHA1', timestamp_ms: 1700000000000 },
    { secret: 'JBSWY3DPEHPK3PXP', digits: 8, period: 30, algorithm: 'SHA1', timestamp_ms: 1700000028000 },
    { secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 15, algorithm: 'SHA1', timestamp_ms: 1700000014000 },
    { secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 60, algorithm: 'SHA1', timestamp_ms: 1700000059000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', digits: 6, period: 30, algorithm: 'SHA256', timestamp_ms: 1700000005000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', digits: 8, period: 30, algorithm: 'SHA256', timestamp_ms: 1700000029000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', digits: 6, period: 15, algorithm: 'SHA256', timestamp_ms: 1700000000000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', digits: 8, period: 60, algorithm: 'SHA256', timestamp_ms: 1700000000000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA', digits: 6, period: 30, algorithm: 'SHA512', timestamp_ms: 1700000000000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA', digits: 8, period: 30, algorithm: 'SHA512', timestamp_ms: 1700000000000 },
    // RFC 6238 test vectors (t = 59s, 1111111109s)
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', digits: 8, period: 30, algorithm: 'SHA1', timestamp_ms: 59 * 1000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', digits: 8, period: 30, algorithm: 'SHA1', timestamp_ms: 1111111109 * 1000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA', digits: 8, period: 30, algorithm: 'SHA256', timestamp_ms: 59 * 1000 },
    { secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA', digits: 8, period: 30, algorithm: 'SHA512', timestamp_ms: 59 * 1000 },
  ]

  const totpCases = await Promise.all(
    totpCasesInput.map(async (tc) => {
      const snap = await generateTotp(tc.secret, {
        digits: tc.digits,
        period: tc.period,
        algorithm: tc.algorithm,
        timestampMs: tc.timestamp_ms,
      })
      return {
        ...tc,
        code: snap.code,
        next_code: snap.nextCode,
        remaining: snap.remainingSeconds,
      }
    })
  )

  // 6. otpauth URIs
  const otpauthUris = [
    'otpauth://totp/GitHub:octocat?secret=JBSWY3DPEHPK3PXP&issuer=GitHub',
    'otpauth://totp/My%20App:alice%40example.com?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256&digits=8&period=60',
    'otpauth://totp/standalone-label?secret=JBSWY3DPEHPK3PXP',
    'otpauth://totp/PrefixOnly:bob?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&period=15',
  ]
  const otpauth = otpauthUris.map((uri) => ({
    uri,
    expected: parseOtpAuthUri(uri),
  }))

  const out = {
    kdf_verifier: {
      passphrase,
      salt,
      verifier_ciphertext: verifier.ciphertext,
      verifier_iv: verifier.iv,
      sample_plaintext: samplePlaintext,
      sample_ciphertext: sample.ciphertext,
      sample_iv: sample.iv,
    },
    aead: {
      passphrase,
      salt,
      iv: aeadEnc.iv,
      plaintext: aeadPlaintext,
      ciphertext: aeadEnc.ciphertext,
    },
    recovery: {
      recovery_key: recoveryKey,
      recovery_salt: recoverySalt,
      recovery_ciphertext: recoveryWrapped.ciphertext,
      recovery_iv: recoveryWrapped.iv,
      passphrase,
    },
    identity_share: {
      alice_pub: alice.publicKeySpkiB64,
      alice_priv: alice.privateKeyPkcs8B64,
      alice_enc_priv: aliceEncPriv.ciphertext,
      alice_enc_priv_iv: aliceEncPriv.iv,
      bob_pub: bob.publicKeySpkiB64,
      bob_priv: bob.privateKeyPkcs8B64,
      cred_payload: credPayload,
      cred_ciphertext: credShare.ciphertext,
      cred_iv: credShare.iv,
      cred_no_totp_payload: credNoTotpPayload,
      cred_no_totp_ciphertext: credNoTotpShare.ciphertext,
      cred_no_totp_iv: credNoTotpShare.iv,
      totp_payload: totpPayload,
      totp_ciphertext: totpShare.ciphertext,
      totp_iv: totpShare.iv,
    },
    totp: totpCases,
    otpauth,
  }

  const outPath = path.join(import.meta.dirname, 'vectors.json')
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n', 'utf8')
  console.log(`Wrote ${outPath}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
