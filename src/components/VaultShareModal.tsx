'use client'

import React, { useState } from 'react'
import { toast } from 'sonner'
import { GlassButton } from '@/components/liquid-glass'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { useVault, type UnlockedCredentialEntry, type UnlockedTotpEntry } from './VaultContext'
import { deriveEcdhSharedKey, encryptVaultText } from '@/utils/vaultCrypto'
import {
  createVaultShare,
  revokeVaultShare,
  type ShareableMember,
  type VaultShareRecord,
} from '@/app/(dashboard)/credentials/actions'

export type ShareTarget =
  | { type: 'credential'; credential: UnlockedCredentialEntry; linkedTotp?: UnlockedTotpEntry }
  | { type: 'totp'; totp: UnlockedTotpEntry }

interface VaultShareModalProps {
  target: ShareTarget
  members: ShareableMember[]
  existingShares: VaultShareRecord[]
  onClose: () => void
  onShareCreated: (share: VaultShareRecord) => void
  onShareRevoked: (shareId: string) => void
}

const EXPIRY_OPTIONS = [
  { label: 'No expiration', hours: 0 },
  { label: '24 hours', hours: 24 },
  { label: '7 days', hours: 24 * 7 },
  { label: '30 days', hours: 24 * 30 },
] as const

export default function VaultShareModal({
  target,
  members,
  existingShares,
  onClose,
  onShareCreated,
  onShareRevoked,
}: VaultShareModalProps) {
  const { identityPublicKey, identityPrivateKey, touchActivity } = useVault()
  const readyMembers = members.filter((m) => Boolean(m.public_key))
  const [recipientId, setRecipientId] = useState(readyMembers[0]?.id || '')
  const [expiryHours, setExpiryHours] = useState<number>(0)
  const [includeLinkedTotp, setIncludeLinkedTotp] = useState(true)
  const [busy, setBusy] = useState(false)

  const itemTitle =
    target.type === 'credential'
      ? target.credential.title
      : target.totp.title || target.totp.issuer

  const activeSharesForItem = existingShares.filter((s) =>
    target.type === 'credential'
      ? s.credential_id === target.credential.id
      : s.totp_entry_id === target.totp.id
  )

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!identityPublicKey || !identityPrivateKey) {
      toast.error('Please lock and unlock your vault once to enable E2EE sharing')
      return
    }
    const member = members.find((m) => m.id === recipientId)
    if (!member?.public_key) {
      toast.error('Selected teammate has not created their Vault yet')
      return
    }

    setBusy(true)
    try {
      const sharedKey = await deriveEcdhSharedKey(identityPrivateKey, member.public_key)

      let payloadJson: string
      let url = ''
      let issuer = ''
      let credentialId: string | null = null
      let totpEntryId: string | null = null

      if (target.type === 'credential') {
        credentialId = target.credential.id
        url = target.credential.url
        const payload = {
          username: target.credential.username,
          password: target.credential.password,
          notes: target.credential.notes,
          totp:
            includeLinkedTotp && target.linkedTotp
              ? {
                  secret: target.linkedTotp.secret,
                  digits: target.linkedTotp.digits,
                  period: target.linkedTotp.period,
                  algorithm: target.linkedTotp.algorithm,
                }
              : undefined,
        }
        payloadJson = JSON.stringify(payload)
      } else {
        totpEntryId = target.totp.id
        issuer = target.totp.issuer
        payloadJson = JSON.stringify({
          secret: target.totp.secret,
          digits: target.totp.digits,
          period: target.totp.period,
          algorithm: target.totp.algorithm,
        })
      }

      const encrypted = await encryptVaultText(sharedKey, payloadJson)
      const expiresAt =
        expiryHours > 0 ? new Date(Date.now() + expiryHours * 3600 * 1000).toISOString() : null

      const created = await createVaultShare({
        recipientId: member.id,
        itemType: target.type,
        credentialId,
        totpEntryId,
        title: itemTitle,
        url,
        issuer,
        senderPublicKey: identityPublicKey,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        expiresAt,
      })

      touchActivity()
      onShareCreated({ ...created, recipient_name: member.full_name })
      toast.success(`Shared "${itemTitle}" with ${member.full_name}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to share')
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async (share: VaultShareRecord) => {
    try {
      await revokeVaultShare(share.id, share.title)
      touchActivity()
      onShareRevoked(share.id)
      toast.success('Access revoked')
    } catch {
      toast.error('Failed to revoke share')
    }
  }

  return (
    <GlassDialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      <GlassDialogContent>
        <GlassDialogTitle>Share &ldquo;{itemTitle}&rdquo;</GlassDialogTitle>
        <GlassDialogDescription>
          End-to-end encrypted (ECDH P-256). Only the selected teammate can decrypt this item.
        </GlassDialogDescription>

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          {readyMembers.length === 0 ? (
            <div className="rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs text-amber-300">
              {members.length === 0
                ? 'No other team members found.'
                : 'No teammates have an E2EE sharing key yet. Ask them to lock & unlock /2fa or /credentials once after the latest update.'}
            </div>
          ) : (
            <form id="vault-share-form" onSubmit={handleShare} className="flex flex-col gap-3">
              <GlassSelect
                label="Teammate"
                className="w-full"
                value={recipientId}
                onValueChange={(value) => {
                  if (value) setRecipientId(value)
                }}
                options={members.map((m) => ({
                  value: m.id,
                  label: m.public_key ? m.full_name : `${m.full_name} (Vault not set up)`,
                  disabled: !m.public_key,
                }))}
              />

              <GlassSelect
                label="Expiration"
                className="w-full"
                value={String(expiryHours)}
                onValueChange={(value) => {
                  if (value !== null) setExpiryHours(Number(value))
                }}
                options={EXPIRY_OPTIONS.map((opt) => ({
                  value: String(opt.hours),
                  label: opt.label,
                }))}
              />

              {target.type === 'credential' && target.linkedTotp && (
                <Checkbox
                  checked={includeLinkedTotp}
                  onChange={setIncludeLinkedTotp}
                  size="sm"
                  label="Include linked 2FA code (recipient can copy code, not raw secret)"
                />
              )}
            </form>
          )}

          {activeSharesForItem.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
              <div className="text-[11px] font-bold uppercase tracking-wider opacity-60">
                Active Shares ({activeSharesForItem.length})
              </div>
              {activeSharesForItem.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-semibold">{s.recipient_name || 'Teammate'}</span>
                    {s.expires_at && (
                      <span className="ml-2 text-[11px] opacity-60">
                        exp {new Date(s.expires_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <GlassButton
                    type="button"
                    size="sm"
                    material="clear"
                    className="shrink-0 text-rose-400"
                    onClick={() => handleRevoke(s)}
                  >
                    Revoke
                  </GlassButton>
                </div>
              ))}
            </div>
          )}
        </div>

        <GlassDialogFooter>
          <GlassDialogClose>Cancel</GlassDialogClose>
          {readyMembers.length > 0 && (
            <GlassDialogClose type="submit" form="vault-share-form" variant="solid" disabled={busy}>
              {busy ? 'Encrypting & Sharing...' : 'Share Securely'}
            </GlassDialogClose>
          )}
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}
