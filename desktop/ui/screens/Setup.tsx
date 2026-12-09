import { useState } from 'react'
import { ipc } from '../ipc'

export function Setup({
  onCreated,
  onToast,
}: {
  onCreated: (recoveryKey: string) => void
  onToast: (kind: 'success' | 'error', msg: string) => void
}) {
  const [passphrase, setPassphrase] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (passphrase.length < 8) {
      onToast('error', 'Passphrase must be at least 8 characters')
      return
    }
    if (passphrase !== confirm) {
      onToast('error', 'Passphrases do not match')
      return
    }
    setBusy(true)
    try {
      const rk = await ipc.vaultSetup(passphrase)
      setPassphrase('')
      setConfirm('')
      onToast('success', 'Encrypted vault created!')
      onCreated(rk)
    } catch (err) {
      onToast('error', String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="glass-card vault-box">
      <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>Create Encrypted Vault</h2>
      <p className="text-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
        Choose a strong vault passphrase. Zero-knowledge: your passphrase never leaves this device.
      </p>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          type="password"
          className="input"
          placeholder="Vault passphrase (min 8 chars)"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          required
          autoFocus
        />
        <input
          type="password"
          className="input"
          placeholder="Confirm passphrase"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
        />
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Creating Vault...' : 'Create Encrypted Vault'}
        </button>
      </form>
    </div>
  )
}
