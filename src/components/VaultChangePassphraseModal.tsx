'use client'

import React, { useState } from 'react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'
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
    <GlassDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !forced && !newRecoveryKey) onClose()
      }}
    >
      <GlassDialogContent>
        {newRecoveryKey ? (
          <>
            <GlassDialogTitle className="text-amber-400">Save Your New Recovery Key</GlassDialogTitle>
            <GlassDialogDescription>
              Your old recovery key no longer works. Store this new key somewhere safe — it is shown only once.
            </GlassDialogDescription>

            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
              <div className="select-all rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-center font-mono text-sm tracking-wider">
                {newRecoveryKey}
              </div>
              <Checkbox
                checked={savedChecked}
                onChange={setSavedChecked}
                size="sm"
                label="I have saved my new recovery key"
              />
            </div>

            <GlassDialogFooter>
              <GlassDialogClose
                variant="solid"
                disabled={!savedChecked}
                onClick={() => {
                  setNewRecoveryKey(null)
                  setSavedChecked(false)
                  onClose()
                }}
              >
                Done
              </GlassDialogClose>
            </GlassDialogFooter>
          </>
        ) : (
          <>
            <GlassDialogTitle>
              {forced ? 'Set a New Vault Passphrase' : 'Change Vault Passphrase'}
            </GlassDialogTitle>
            <GlassDialogDescription>
              {forced
                ? 'You unlocked with a recovery key. Please set a new passphrase before continuing.'
                : 'Re-encrypts your vault with a new passphrase and generates a new recovery key.'}
            </GlassDialogDescription>

            <form
              id="vault-change-passphrase-form"
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-col gap-3 overflow-y-auto py-0.5"
            >
              {!forced && (
                <GlassInput
                  type="password"
                  material="clear"
                  className="w-full"
                  placeholder="Current passphrase"
                  value={currentPass}
                  onValueChange={setCurrentPass}
                  required
                  autoFocus
                />
              )}
              <GlassInput
                type="password"
                material="clear"
                className="w-full"
                placeholder="New passphrase (min 8 chars)"
                value={newPass}
                onValueChange={setNewPass}
                required
                autoFocus={forced}
              />
              <GlassInput
                type="password"
                material="clear"
                className="w-full"
                placeholder="Confirm new passphrase"
                value={confirmPass}
                onValueChange={setConfirmPass}
                required
              />
            </form>

            <GlassDialogFooter>
              {!forced && (
                <GlassDialogClose disabled={busy} onClick={onClose}>
                  Cancel
                </GlassDialogClose>
              )}
              <GlassDialogClose
                type="submit"
                form="vault-change-passphrase-form"
                variant="solid"
                disabled={busy}
              >
                {busy ? 'Re-encrypting...' : 'Update Passphrase'}
              </GlassDialogClose>
            </GlassDialogFooter>
          </>
        )}
      </GlassDialogContent>
    </GlassDialog>
  )
}
