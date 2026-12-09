import { useState } from 'react'
import { ipc, type VaultStatusView } from '../ipc'

export function Unlock({
  status,
  onUnlocked,
  onToast,
}: {
  status: VaultStatusView
  onUnlocked: () => void
  onToast: (kind: 'success' | 'error', msg: string) => void
}) {
  const [passphrase, setPassphrase] = useState('')
  const [rememberToday, setRememberToday] = useState(true)
  const [useRecovery, setUseRecovery] = useState(false)
  const [recoveryKey, setRecoveryKey] = useState('')
  const [busy, setBusy] = useState(false)

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await ipc.vaultUnlock(passphrase, rememberToday)
      setPassphrase('')
      onToast('success', 'Vault unlocked')
      onUnlocked()
    } catch {
      onToast('error', 'Incorrect vault passphrase')
    } finally {
      setBusy(false)
    }
  }

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await ipc.vaultUnlockRecovery(recoveryKey)
      setRecoveryKey('')
      setUseRecovery(false)
      onToast('success', 'Unlocked with recovery key. Please set a new passphrase.')
      onUnlocked()
    } catch (err) {
      onToast('error', String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="glass-card vault-box">
      <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
        {useRecovery ? 'Recover Vault' : 'Unlock Vault'}
      </h2>
      <p className="text-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
        {useRecovery
          ? 'Enter your 24-character recovery key to unlock and set a new passphrase.'
          : `Decrypt ${status.credCount} credential(s) and ${status.totpCount} 2FA code(s) locally.`}
      </p>

      {useRecovery ? (
        <form onSubmit={handleRecovery} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            type="text"
            className="input"
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            value={recoveryKey}
            onChange={(e) => setRecoveryKey(e.target.value)}
            autoFocus
            required
            style={{ fontFamily: 'monospace', letterSpacing: '0.05em' }}
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Recovering...' : 'Unlock with Recovery Key'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setUseRecovery(false)}
            disabled={busy}
          >
            Back to Passphrase
          </button>
        </form>
      ) : (
        <form onSubmit={handleUnlock} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            type="password"
            className="input"
            placeholder="Vault passphrase"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            autoFocus
            required
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={rememberToday}
              onChange={(e) => setRememberToday(e.target.checked)}
            />
            Don&apos;t ask again today (auto-locks at midnight)
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Decrypting...' : 'Unlock Vault'}
          </button>
          {status.hasRecovery && !status.offline && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.8rem' }}
              onClick={() => setUseRecovery(true)}
            >
              Forgot passphrase? Use Recovery Key
            </button>
          )}
        </form>
      )}
    </div>
  )
}
