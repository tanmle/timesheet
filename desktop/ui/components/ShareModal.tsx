import { useState } from 'react'
import { ipc, type MemberView, type ShareView } from '../ipc'

export interface ShareTarget {
  itemType: 'credential' | 'totp'
  id: string
  title: string
  hasLinkedTotp?: boolean
}

export function ShareModal({
  target,
  members,
  existingShares,
  offline,
  onClose,
  onToast,
}: {
  target: ShareTarget
  members: MemberView[]
  existingShares: ShareView[]
  offline: boolean
  onClose: () => void
  onToast: (kind: 'success' | 'error', msg: string) => void
}) {
  const readyMembers = members.filter((m) => Boolean(m.publicKey))
  const [recipientId, setRecipientId] = useState(readyMembers[0]?.id || '')
  const [expiry, setExpiry] = useState<'none' | '24h' | '7d' | '30d'>('7d')
  const [includeTotp, setIncludeTotp] = useState(Boolean(target.hasLinkedTotp))
  const [busy, setBusy] = useState(false)

  const itemShares = existingShares.filter(
    (s) =>
      (target.itemType === 'credential' && s.credentialId === target.id) ||
      (target.itemType === 'totp' && s.totpEntryId === target.id)
  )

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!recipientId) return
    setBusy(true)
    try {
      await ipc.shareCreate({
        itemType: target.itemType,
        itemId: target.id,
        recipientId,
        expiry,
        includeTotp,
      })
      onToast('success', 'Shared securely (zero-knowledge ECDH)')
    } catch (err) {
      onToast('error', String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async (shareId: string) => {
    setBusy(true)
    try {
      await ipc.shareRevoke(shareId, target.title)
      onToast('success', 'Share revoked')
    } catch (err) {
      onToast('error', String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="glass-card modal-box" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Share: {target.title}</h3>
          <button className="btn btn-ghost" style={{ padding: '4px 8px' }} onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleShare} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ fontSize: '0.8rem' }} className="text-muted">
            Recipient
          </label>
          <select
            className="select"
            value={recipientId}
            onChange={(e) => setRecipientId(e.target.value)}
            disabled={offline}
          >
            {members.map((m) => (
              <option key={m.id} value={m.id} disabled={!m.publicKey}>
                {m.fullName} {!m.publicKey ? '(Vault not set up)' : ''}
              </option>
            ))}
          </select>

          <label style={{ fontSize: '0.8rem' }} className="text-muted">
            Expires
          </label>
          <select
            className="select"
            value={expiry}
            onChange={(e) => setExpiry(e.target.value as 'none' | '24h' | '7d' | '30d')}
            disabled={offline}
          >
            <option value="none">Never</option>
            <option value="24h">24 hours</option>
            <option value="7d">7 days</option>
            <option value="30d">30 days</option>
          </select>

          {target.itemType === 'credential' && target.hasLinkedTotp && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
              <input
                type="checkbox"
                checked={includeTotp}
                onChange={(e) => setIncludeTotp(e.target.checked)}
              />
              Include linked 2FA code
            </label>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || offline || !recipientId}
          >
            {busy ? 'Encrypting...' : 'Share Access'}
          </button>
        </form>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
          <strong style={{ fontSize: '0.84rem' }}>Active Shares ({itemShares.length})</strong>
          {itemShares.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '0.8rem', margin: '6px 0 0' }}>
              Not shared with anyone yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              {itemShares.map((s) => (
                <div
                  key={s.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.03)',
                    fontSize: '0.8rem',
                  }}
                >
                  <div>
                    <div>{s.recipientName}</div>
                    <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                      {s.expiresAt ? `Expires ${new Date(s.expiresAt).toLocaleString()}` : 'No expiry'}
                    </div>
                  </div>
                  <button
                    className="btn btn-danger"
                    style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                    disabled={busy || offline}
                    onClick={() => handleRevoke(s.id)}
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
