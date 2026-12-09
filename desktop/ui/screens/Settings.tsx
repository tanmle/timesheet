import { useEffect, useState } from 'react'
import { ipc, type AppSettings, type VaultStatusView } from '../ipc'
import { checkForAppUpdate } from '../utils/updater'

export function Settings({
  status,
  onToast,
  onStatusRefresh,
}: {
  status: VaultStatusView
  onToast: (kind: 'success' | 'error', msg: string) => void
  onStatusRefresh: () => void
}) {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [showAnonKey, setShowAnonKey] = useState(false)
  const [curPass, setCurPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [newRk, setNewRk] = useState<string | null>(null)
  const [savedChecked, setSavedChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [checkingUpdate, setCheckingUpdate] = useState(false)

  useEffect(() => {
    ipc.settingsGet().then(setSettings)
  }, [])

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!settings) return
    setBusy(true)
    try {
      await ipc.settingsSet(settings)
      onToast('success', 'Settings saved')
    } catch (err) {
      onToast('error', String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleChangePass = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPass.length < 8) {
      onToast('error', 'New passphrase must be at least 8 characters')
      return
    }
    if (newPass !== confirmPass) {
      onToast('error', 'New passphrases do not match')
      return
    }
    setBusy(true)
    try {
      const rk = await ipc.vaultChangePassphrase(
        status.mustChangePassphrase ? null : curPass,
        newPass
      )
      setCurPass('')
      setNewPass('')
      setConfirmPass('')
      setNewRk(rk)
      setSavedChecked(false)
      onToast('success', 'Passphrase updated! Save your new recovery key.')
      onStatusRefresh()
    } catch (err) {
      onToast('error', String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="glass-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0 }}>
          {status.mustChangePassphrase ? 'Set New Passphrase (Required)' : 'Change Vault Passphrase'}
        </h3>
        {newRk ? (
          <>
            <p className="text-muted" style={{ margin: 0, fontSize: '0.84rem' }}>
              Your old recovery key no longer works. Save this new recovery key (shown once):
            </p>
            <div className="recovery-box">{newRk}</div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
              <input
                type="checkbox"
                checked={savedChecked}
                onChange={(e) => setSavedChecked(e.target.checked)}
              />
              I have saved my new recovery key
            </label>
            <button
              className="btn btn-primary"
              disabled={!savedChecked}
              onClick={() => setNewRk(null)}
            >
              Done
            </button>
          </>
        ) : (
          <form onSubmit={handleChangePass} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {!status.mustChangePassphrase && (
              <input
                type="password"
                className="input"
                placeholder="Current passphrase"
                value={curPass}
                onChange={(e) => setCurPass(e.target.value)}
                required
              />
            )}
            <input
              type="password"
              className="input"
              placeholder="New passphrase (min 8 chars)"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              required
            />
            <input
              type="password"
              className="input"
              placeholder="Confirm new passphrase"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              required
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || status.offline || status.state !== 'unlocked'}
            >
              {busy ? 'Re-encrypting...' : 'Update Passphrase'}
            </button>
          </form>
        )}
      </div>

      {settings && (
        <form
          onSubmit={handleSaveSettings}
          className="glass-card"
          style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <h3 style={{ margin: 0 }}>Application Settings</h3>
          <label className="text-muted" style={{ fontSize: '0.8rem' }}>
            Supabase URL
          </label>
          <input
            type="url"
            className="input"
            value={settings.supabaseUrl}
            onChange={(e) => setSettings({ ...settings, supabaseUrl: e.target.value })}
          />
          <label className="text-muted" style={{ fontSize: '0.8rem' }}>
            Supabase Anon Key
          </label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type={showAnonKey ? 'text' : 'password'}
              className="input"
              value={settings.supabaseAnonKey}
              onChange={(e) => setSettings({ ...settings, supabaseAnonKey: e.target.value })}
            />
            <button
              type="button"
              className="btn btn-ghost"
              style={{ flexShrink: 0 }}
              onClick={() => setShowAnonKey((v) => !v)}
            >
              {showAnonKey ? 'Hide' : 'Show'}
            </button>
          </div>
          <label className="text-muted" style={{ fontSize: '0.8rem' }}>
            Global Quick-Copy Hotkey
          </label>
          <input
            type="text"
            className="input"
            value={settings.hotkey}
            onChange={(e) => setSettings({ ...settings, hotkey: e.target.value })}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem' }}>
            <input
              type="checkbox"
              checked={settings.autoClearClipboard}
              onChange={(e) => setSettings({ ...settings, autoClearClipboard: e.target.checked })}
            />
            Auto-clear clipboard after 30s (2FA codes)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem' }}>
            <input
              type="checkbox"
              checked={settings.autostart}
              onChange={(e) => setSettings({ ...settings, autostart: e.target.checked })}
            />
            Launch MyDay Vault on Windows startup
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem' }}>
            <input
              type="checkbox"
              checked={settings.startMinimized}
              onChange={(e) => setSettings({ ...settings, startMinimized: e.target.checked })}
            />
            Start minimized to system tray
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Save Settings
          </button>
        </form>
      )}

      <div
        className="glass-card"
        style={{
          padding: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <div style={{ fontWeight: 700 }}>{status.userEmail || 'Signed in'}</div>
          <div className="text-muted" style={{ fontSize: '0.8rem' }}>
            MyDay Vault Desktop v0.1.0 · Key v{status.keyVersion ?? 1}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn btn-ghost"
            disabled={checkingUpdate}
            onClick={async () => {
              setCheckingUpdate(true)
              try {
                const res = await checkForAppUpdate()
                if (res.mode === 'none') {
                  onToast('success', 'You are on the latest version')
                } else if (res.mode === 'auto') {
                  onToast('success', `Downloading v${res.version}...`)
                  await res.install()
                } else {
                  onToast('success', `v${res.version} available — opening download page`)
                  await res.openDownload()
                }
              } catch (e) {
                onToast('error', String(e))
              } finally {
                setCheckingUpdate(false)
              }
            }}
          >
            {checkingUpdate ? 'Checking...' : 'Check for Updates'}
          </button>
          <button
            className="btn btn-danger"
            onClick={async () => {
              await ipc.authLogout()
              onStatusRefresh()
            }}
          >
            Log Out
          </button>
        </div>
      </div>
    </div>
  )
}
