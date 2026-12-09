import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  decryptVaultText,
  deriveEcdhSharedKey,
  deriveVaultKey,
  VAULT_VERIFIER_PLAINTEXT,
} from '../../src/utils/vaultCrypto'

interface RustOut {
  passphrase: string
  salt: string
  verifier_ciphertext: string
  verifier_iv: string
  recovery_key: string
  recovery_salt: string
  recovery_ciphertext: string
  recovery_iv: string
  rust_pub: string
  rust_priv: string
  rust_enc_priv: string
  rust_enc_priv_iv: string
  ts_pub: string
  ts_priv: string
  share_ciphertext: string
  share_iv: string
  expected_share_payload: string
  sample_ciphertext: string
  sample_iv: string
  expected_sample_plaintext: string
}

async function main() {
  const inPath = path.join(import.meta.dirname, 'rust-out.json')
  const data = JSON.parse(fs.readFileSync(inPath, 'utf8')) as RustOut

  const key = await deriveVaultKey(data.passphrase, data.salt)
  const verifier = await decryptVaultText(key, data.verifier_ciphertext, data.verifier_iv)
  assert.equal(verifier, VAULT_VERIFIER_PLAINTEXT, 'verifier mismatch')

  const sample = await decryptVaultText(key, data.sample_ciphertext, data.sample_iv)
  assert.equal(sample, data.expected_sample_plaintext, 'sample plaintext mismatch')

  const rkKey = await deriveVaultKey(data.recovery_key, data.recovery_salt)
  const recoveredPass = await decryptVaultText(rkKey, data.recovery_ciphertext, data.recovery_iv)
  assert.equal(recoveredPass, data.passphrase, 'recovery passphrase mismatch')

  const decRustPriv = await decryptVaultText(key, data.rust_enc_priv, data.rust_enc_priv_iv)
  assert.equal(decRustPriv, data.rust_priv, 'encrypted private key mismatch')

  const shared = await deriveEcdhSharedKey(data.ts_priv, data.rust_pub)
  const decShare = await decryptVaultText(shared, data.share_ciphertext, data.share_iv)
  assert.equal(decShare, data.expected_share_payload, 'ECDH share payload mismatch')

  console.log('verify-rust-output: ALL CHECKS PASSED')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
