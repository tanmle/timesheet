'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { useVault } from './VaultContext'
import { getFullVaultData } from '@/app/(dashboard)/credentials/actions'
import { rekeyVault } from '@/app/(dashboard)/2fa/actions'
import {
  decryptVaultText,
  deriveVaultKey,
  encryptVaultText,
  generateRecoveryKey,
  hasTodayVaultKey,
  randomSaltBase64,
  saveTodayVaultKey,
  VAULT_VERIFIER_PLAINTEXT,
} from '@/utils/vaultCrypto'

type Props = {
  open: boolean
  forced?: boolean
  onClose: () => void
  onMetaUpdated?: (nextKeyVersion: number) => void
}

export default function VaultChangePassphraseModal({ open, forced, onClose, onMetaUpdated }: Props) {
  const { vaultKey, userId, updateVaultKey, setMustChangePassphrase } = useVault()
  const [currentPass, setCurrentPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null)
  const [savedChecked, setSavedChecked] = useState(false)

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!vaultKey || !userId) return
    if (newPass.length < 8) {
      toast.error('New passphrase must be at least 8 characters')
      return
    }
    if (newPass !== confirmPass) {
      toast.error('New passphrases do not match')
      return
    }

    setBusy(true)
    try {
      const latest = await getFullVaultData()
      if (!latest.meta) throw new Error('Vault metadata not found')

      if (!forced) {
        try {
          const checkKey = await deriveVaultKey(currentPass, latest.meta.salt)
          const checkPlain = await decryptVaultText(
            checkKey,
            latest.meta.verifier_ciphertext,
            latest.meta.verifier_iv
          )
          if (checkPlain !== VAULT_VERIFIER_PLAINTEXT) throw new Error('Invalid')
        } catch {
          toast.error('Current passphrase is incorrect')
          setBusy(false)
          return
        }
      }

      const rememberActive = hasTodayVaultKey(userId)
      const newSalt = randomSaltBase64()
      const newKey = await deriveVaultKey(newPass, newSalt, rememberActive)
      const verifier = await encryptVaultText(newKey, VAULT_VERIFIER_PLAINTEXT)

      let privPlain: string
      if (latest.meta.encrypted_private_key && latest.meta.private_key_iv) {
        privPlain = await decryptVaultText(
          vaultKey,
          latest.meta.encrypted_private_key,
          latest.meta.private_key_iv
        )
      } else {
        throw new Error('Identity private key missing')
      }
      const encPriv = await encryptVaultText(newKey, privPlain)

      const reEncryptedTotp = await Promise.all(
        latest.totpEntries.map(async (row) => {
          const secret = await decryptVaultText(vaultKey, row.ciphertext, row.iv)
          const enc = await encryptVaultText(newKey, secret)
          return { id: row.id, ciphertext: enc.ciphertext, iv: enc.iv }
        })
      )

      const reEncryptedCreds = await Promise.all(
        latest.credentialEntries.map(async (row) => {
          const plain = await decryptVaultText(vaultKey, row.ciphertext, row.iv)
          const enc = await encryptVaultText(newKey, plain)
          return { id: row.id, ciphertext: enc.ciphertext, iv: enc.iv }
        })
      )

      const rkNew = generateRecoveryKey()
      const rkSalt = randomSaltBase64()
      const rkDerived = await deriveVaultKey(rkNew, rkSalt)
      const rkWrapped = await encryptVaultText(rkDerived, newPass)

      const expectedVer = latest.meta.key_version ?? 1
      const newVersion = await rekeyVault({
        expected_key_version: expectedVer,
        salt: newSalt,
        verifier_ciphertext: verifier.ciphertext,
        verifier_iv: verifier.iv,
        recovery_salt: rkSalt,
        recovery_ciphertext: rkWrapped.ciphertext,
        recovery_iv: rkWrapped.iv,
        encrypted_private_key: encPriv.ciphertext,
        private_key_iv: encPriv.iv,
        totp: reEncryptedTotp,
        credentials: reEncryptedCreds,
      })

      updateVaultKey(newKey, newVersion)
      if (rememberActive) {
        await saveTodayVaultKey(userId, newKey)
      }
      setMustChangePassphrase(false)
      onMetaUpdated?.(newVersion)
      setNewRecoveryKey(rkNew)
      setCurrentPass('')
      setNewPass('')
      setConfirmPass('')
      toast.success('Passphrase updated! Save your new recovery key.')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to change passphrase'
      if (msg.includes('vault_rekey_conflict') || msg.includes('vault_rekey_incomplete')) {
        toast.error('Vault changed on another device. Please try again.')
      } else {
        toast.error(msg)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(10, 12, 18, 0.68)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 80,
        padding: 16,
      }}
      onClick={() => {
        if (!forced && !newRecoveryKey) onClose()
      }}
    >
      <div
        className="glass-card"
        style={{ width: '100%', maxWidth: 440, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        {newRecoveryKey ? (
          <>
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--warning)' }}>
              Save Your New Recovery Key
            </h3>
            <p className="text-muted" style={{ margin: 0, fontSize: '0.84rem' }}>
              Your old recovery key no longer works. Store this new key somewhere safe — it is shown only once.
            </p>
            <div
              style={{
                fontFamily: 'monospace',
                fontSize: '0.95rem',
                letterSpacing: '0.06em',
                padding: '12px 14px',
                borderRadius: 10,
                background: 'var(--surface-container-low)',
                border: '1px solid var(--outline-variant)',
                textAlign: 'center',
                userSelect: 'all',
              }}
            >
              {newRecoveryKey}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={savedChecked}
                onChange={(e) => setSavedChecked(e.target.checked)}
              />
              I have saved my new recovery key
            </label>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!savedChecked}
              onClick={() => {
                setNewRecoveryKey(null)
                setSavedChecked(false)
                onClose()
              }}
            >
              Done
            </button>
          </>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
              {forced ? 'Set a New Vault Passphrase' : 'Change Vault Passphrase'}
            </h3>
            <p className="text-muted" style={{ margin: 0, fontSize: '0.84rem' }}>
              {forced
                ? 'You unlocked with a recovery key. Please set a new passphrase before continuing.'
                : 'Re-encrypts your vault with a new passphrase and generates a new recovery key.'}
            </p>
            {!forced && (
              <input
                type="password"
                placeholder="Current passphrase"
                value={currentPass}
                onChange={(e) => setCurrentPass(e.target.value)}
                required
                autoFocus
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--outline-variant)',
                  background: 'var(--surface-container-low)',
                  color: 'var(--on-surface)',
                }}
              />
            )}
            <input
              type="password"
              placeholder="New passphrase (min 8 chars)"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              required
              autoFocus={forced}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--outline-variant)',
                background: 'var(--surface-container-low)',
                color: 'var(--on-surface)',
              }}
            />
            <input
              type="password"
              placeholder="Confirm new passphrase"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              required
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--outline-variant)',
                background: 'var(--surface-container-low)',
                color: 'var(--on-surface)',
              }}
            />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
              {!forced && (
                <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
                  Cancel
                </button>
              )}
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Re-encrypting...' : 'Update Passphrase'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
