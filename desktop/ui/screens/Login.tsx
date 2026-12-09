import { useEffect, useState } from 'react'
import { ipc, type AppSettings } from '../ipc'

export function Login({
  onLoggedIn,
  onToast,
}: {
  onLoggedIn: () => void
  onToast: (kind: 'success' | 'error' | 'info', msg: string) => void
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [showConfig, setShowConfig] = useState(false)
  const [settings, setSettings] = useState<AppSettings | null>(null)

  useEffect(() => {
    ipc.settingsGet().then((s) => {
      setSettings(s)
      if (!s.supabaseUrl || !s.supabaseAnonKey) setShowConfig(true)
    })
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (showConfig && settings) {
        await ipc.settingsSet(settings)
      }
      await ipc.authLogin(email, password)
      setPassword('')
      onToast('success', 'Signed in')
      onLoggedIn()
    } catch (err) {
      onToast('error', String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="glass-card vault-box">
      <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800 }}>MyDay Vault</h2>
      <p className="text-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
        Sign in with your MyDay account to sync your encrypted 2FA &amp; Credentials vault.
      </p>

      <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          type="email"
          className="input"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoFocus
        />
        <input
          type="password"
          className="input"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        {showConfig && settings && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6 }}>
            <input
              type="url"
              className="input"
              placeholder="Supabase URL (https://...)"
              value={settings.supabaseUrl}
              onChange={(e) => setSettings({ ...settings, supabaseUrl: e.target.value })}
              required
            />
            <input
              type="password"
              className="input"
              placeholder="Supabase Anon Key"
              value={settings.supabaseAnonKey}
              onChange={(e) => setSettings({ ...settings, supabaseAnonKey: e.target.value })}
              required
            />
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Signing in...' : 'Sign In'}
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: '0.78rem', padding: '5px 10px' }}
            onClick={() => ipc.openForgotPassword().catch((e) => onToast('error', String(e)))}
          >
            Forgot password?
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: '0.78rem', padding: '5px 10px' }}
            onClick={() => setShowConfig((v) => !v)}
          >
            {showConfig ? 'Hide Server' : 'Server Settings'}
          </button>
        </div>
      </form>
    </div>
  )
}
