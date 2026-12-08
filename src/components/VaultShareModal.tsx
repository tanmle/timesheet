'use client'

import React, { useState } from 'react'
import { toast } from 'sonner'
import ModalOverlay from './ModalOverlay'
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

  const inputStyle: React.CSSProperties = {
    width: '100%',
    background: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(148, 163, 184, 0.18)',
    borderRadius: 10,
    padding: '9px 12px',
    color: 'var(--on-surface)',
    fontSize: '0.88rem',
    colorScheme: 'dark',
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: 460,
          padding: 'var(--space-5)',
          background: 'var(--surface-container)',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
            Share &ldquo;{itemTitle}&rdquo;
          </h3>
          <button type="button" className="btn btn-ghost" style={{ padding: '4px 8px', minHeight: 'auto' }} onClick={onClose}>
            ✕
          </button>
        </div>

        <p className="text-muted" style={{ margin: 0, fontSize: '0.78rem' }}>
          End-to-end encrypted (ECDH P-256). Only the selected teammate can decrypt this item.
        </p>

        {readyMembers.length === 0 ? (
          <div style={{ padding: 12, borderRadius: 10, background: 'rgba(251, 191, 36, 0.08)', fontSize: '0.82rem', color: 'var(--warning)' }}>
            {members.length === 0
              ? 'No other team members found.'
              : 'No teammates have an E2EE sharing key yet. Ask them to lock & unlock /2fa or /credentials once after the latest update.'}
          </div>
        ) : (
          <form onSubmit={handleShare} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <select style={inputStyle} value={recipientId} onChange={(e) => setRecipientId(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id} disabled={!m.public_key}>
                  {m.full_name} {m.public_key ? '' : '(Vault not set up)'}
                </option>
              ))}
            </select>

            <select style={inputStyle} value={expiryHours} onChange={(e) => setExpiryHours(Number(e.target.value))}>
              {EXPIRY_OPTIONS.map((opt) => (
                <option key={opt.hours} value={opt.hours}>
                  Expires: {opt.label}
                </option>
              ))}
            </select>

            {target.type === 'credential' && target.linkedTotp && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={includeLinkedTotp}
                  onChange={(e) => setIncludeLinkedTotp(e.target.checked)}
                />
                Include linked 2FA code (recipient can copy code, not raw secret)
              </label>
            )}

            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Encrypting & Sharing...' : 'Share Securely'}
            </button>
          </form>
        )}

        {activeSharesForItem.length > 0 && (
          <div style={{ borderTop: '1px solid rgba(148,163,184,0.12)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="text-muted" style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase' }}>
              Active Shares ({activeSharesForItem.length})
            </div>
            {activeSharesForItem.map((s) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.8rem',
                  padding: '6px 8px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.03)',
                }}
              >
                <div>
                  <span style={{ fontWeight: 600 }}>{s.recipient_name || 'Teammate'}</span>
                  {s.expires_at && (
                    <span className="text-muted" style={{ marginLeft: 8, fontSize: '0.72rem' }}>
                      exp {new Date(s.expires_at).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ fontSize: '0.72rem', padding: '3px 8px', minHeight: 'auto', color: 'var(--error)' }}
                  onClick={() => handleRevoke(s)}
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalOverlay>
  )
}
