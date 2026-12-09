import { useCallback, useEffect, useState } from 'react'
import {
  events,
  ipc,
  type TotpCodeTick,
  type VaultItemsView,
  type VaultStatusView,
} from './ipc'
import { ToastStack, useToast } from './components/Toast'
import { Palette } from './components/Palette'
import { Login } from './screens/Login'
import { Setup } from './screens/Setup'
import { Unlock } from './screens/Unlock'
import { TwoFactor } from './screens/TwoFactor'
import { Credentials } from './screens/Credentials'
import { Settings } from './screens/Settings'
import { checkForAppUpdate, type UpdateCheckResult } from './utils/updater'

type Tab = '2fa' | 'credentials' | 'settings'

export function App() {
  if (window.location.hash.startsWith('#/palette')) {
    return <Palette />
  }

  const toast = useToast()
  const [status, setStatus] = useState<VaultStatusView | null>(null)
  const [items, setItems] = useState<VaultItemsView | null>(null)
  const [codes, setCodes] = useState<Record<string, TotpCodeTick>>({})
  const [tab, setTab] = useState<Tab>('2fa')
  const [autoClear, setAutoClear] = useState(true)
  const [setupRecovery, setSetupRecovery] = useState<string | null>(null)
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null)
  const [updating, setUpdating] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const st = await ipc.vaultStatus()
      setStatus(st)
      if (st.state === 'unlocked') {
        const list = await ipc.listItems()
        setItems(list)
        if (st.mustChangePassphrase) {
          setTab('settings')
        }
      } else {
        setItems(null)
      }
      const s = await ipc.settingsGet()
      setAutoClear(s.autoClearClipboard)
    } catch (err) {
      toast.error(String(err))
    }
  }, [])

  useEffect(() => {
    refresh()
    checkForAppUpdate()
      .then((res) => {
        if (res.mode !== 'none') setUpdateInfo(res)
      })
      .catch(() => {})
    const u1 = events.onChanged(() => refresh())
    const u2 = events.onCodes((ticks) => {
      const next: Record<string, TotpCodeTick> = {}
      for (const t of ticks) next[t.id] = t
      setCodes(next)
    })
    const u3 = events.onLocked((reason) => {
      toast.info(reason || 'Vault locked')
      refresh()
    })
    const u4 = events.onOffline((isOff) => {
      toast.info(isOff ? 'Switched to Offline mode (read-only)' : 'Back online — synced')
      refresh()
    })
    return () => {
      u1.then((fn) => fn())
      u2.then((fn) => fn())
      u3.then((fn) => fn())
      u4.then((fn) => fn())
    }
  }, [refresh])

  const handleToggleAutoClear = async () => {
    const s = await ipc.settingsGet()
    const next = { ...s, autoClearClipboard: !autoClear }
    await ipc.settingsSet(next)
    setAutoClear(next.autoClearClipboard)
  }

  if (!status) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <p className="text-muted">Loading MyDay Vault...</p>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <strong style={{ fontSize: '1rem', letterSpacing: '-0.02em' }}>🛡 MyDay Vault</strong>
          {status.state === 'unlocked' && (
            <nav className="nav-tabs">
              <button
                className={`btn ${tab === '2fa' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setTab('2fa')}
                disabled={status.mustChangePassphrase}
              >
                2FA Codes
              </button>
              <button
                className={`btn ${tab === 'credentials' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setTab('credentials')}
                disabled={status.mustChangePassphrase}
              >
                Credentials
              </button>
              <button
                className={`btn ${tab === 'settings' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setTab('settings')}
              >
                Settings
              </button>
            </nav>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {status.userEmail && (
            <span className="text-muted" style={{ fontSize: '0.8rem' }}>
              {status.userEmail}
            </span>
          )}
          {status.state === 'unlocked' && (
            <button className="btn btn-ghost" onClick={() => ipc.vaultLock()}>
              🔒 Lock
            </button>
          )}
        </div>
      </header>

      {status.offline && (
        <div className="offline-banner">
          Offline — chỉ đọc, cập nhật lúc{' '}
          {status.offlineFetchedAt
            ? new Date(status.offlineFetchedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
            : '--:--'}
        </div>
      )}

      {updateInfo && updateInfo.mode !== 'none' && (
        <div
          style={{
            background: 'rgba(99, 102, 241, 0.16)',
            borderBottom: '1px solid rgba(99, 102, 241, 0.35)',
            padding: '8px 20px',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 12,
            fontSize: '0.84rem',
          }}
        >
          <span>
            New version <strong>v{updateInfo.version}</strong> is available
          </span>
          {updateInfo.mode === 'auto' ? (
            <button
              className="btn btn-primary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              disabled={updating}
              onClick={async () => {
                setUpdating(true)
                try {
                  await updateInfo.install()
                } catch (e) {
                  toast.error(String(e))
                  setUpdating(false)
                }
              }}
            >
              {updating ? 'Installing...' : 'Update & Restart'}
            </button>
          ) : (
            <button
              className="btn btn-primary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={() => updateInfo.openDownload()}
            >
              Download Update
            </button>
          )}
          <button
            className="btn btn-ghost"
            style={{ padding: '2px 8px', fontSize: '0.75rem' }}
            onClick={() => setUpdateInfo(null)}
          >
            ✕
          </button>
        </div>
      )}

      <main className="main-scroll">
        {setupRecovery && (
          <div className="glass-card" style={{ padding: 16, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ color: 'var(--warning)' }}>Save your Recovery Key (shown once)</strong>
              <button
                className="btn btn-ghost"
                style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                onClick={() => setSetupRecovery(null)}
              >
                I saved it
              </button>
            </div>
            <div className="recovery-box">{setupRecovery}</div>
          </div>
        )}

        {status.state === 'signedOut' && (
          <Login onLoggedIn={refresh} onToast={(k, m) => toast[k](m)} />
        )}
        {status.state === 'noVault' && (
          <Setup
            onCreated={(rk) => {
              setSetupRecovery(rk)
              refresh()
            }}
            onToast={(k, m) => toast[k](m)}
          />
        )}
        {status.state === 'locked' && (
          <Unlock status={status} onUnlocked={refresh} onToast={(k, m) => toast[k](m)} />
        )}
        {status.state === 'unlocked' && items && (
          <>
            {tab === '2fa' && (
              <TwoFactor
                items={items}
                codes={codes}
                offline={status.offline}
                autoClear={autoClear}
                onToggleAutoClear={handleToggleAutoClear}
                onToast={(k, m) => toast[k](m)}
              />
            )}
            {tab === 'credentials' && (
              <Credentials
                items={items}
                codes={codes}
                offline={status.offline}
                onToast={(k, m) => toast[k](m)}
              />
            )}
            {tab === 'settings' && (
              <Settings
                status={status}
                onToast={(k, m) => toast[k](m)}
                onStatusRefresh={refresh}
              />
            )}
          </>
        )}
      </main>

      <ToastStack toasts={toast.toasts} />
    </div>
  )
}
