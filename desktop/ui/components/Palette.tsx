import { useEffect, useMemo, useRef, useState } from 'react'
import { listen } from '@tauri-apps/api/event'
import { events, ipc, type TotpCodeTick, type VaultItemsView, type VaultStatusView } from '../ipc'
import { formatTotpCode } from '../utils/issuerLogo'

type PaletteItem =
  | { kind: 'totp'; id: string; title: string; sub: string; code?: string; remaining?: number }
  | { kind: 'cred'; id: string; title: string; sub: string; hasPassword: boolean }

export function Palette() {
  const [status, setStatus] = useState<VaultStatusView | null>(null)
  const [items, setItems] = useState<VaultItemsView | null>(null)
  const [codes, setCodes] = useState<Record<string, TotpCodeTick>>({})
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [passphrase, setPassphrase] = useState('')
  const [err, setErr] = useState('')
  const [copiedMsg, setCopiedMsg] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const passInputRef = useRef<HTMLInputElement>(null)

  const focusInput = () => {
    setTimeout(() => {
      searchInputRef.current?.focus()
      passInputRef.current?.focus()
    }, 20)
  }

  const reload = async () => {
    const st = await ipc.vaultStatus()
    setStatus(st)
    if (st.state === 'unlocked') {
      const list = await ipc.listItems()
      setItems(list)
    } else {
      setItems(null)
    }
  }

  useEffect(() => {
    reload()
    focusInput()
    const u1 = events.onChanged(() => reload())
    const u2 = events.onCodes((ticks) => {
      const next: Record<string, TotpCodeTick> = {}
      for (const t of ticks) next[t.id] = t
      setCodes(next)
    })
    const u3 = listen('palette://shown', () => {
      reload()
      focusInput()
    })
    const onWinFocus = () => focusInput()
    window.addEventListener('focus', onWinFocus)
    return () => {
      u1.then((fn) => fn())
      u2.then((fn) => fn())
      u3.then((fn) => fn())
      window.removeEventListener('focus', onWinFocus)
    }
  }, [])

  const rows = useMemo<PaletteItem[]>(() => {
    if (!items) return []
    const q = query.trim().toLowerCase()
    const out: PaletteItem[] = []
    for (const t of [...items.totp, ...items.sharedTotp]) {
      const label = t.title || t.issuer
      if (
        !q ||
        label.toLowerCase().includes(q) ||
        t.issuer.toLowerCase().includes(q) ||
        t.accountLabel.toLowerCase().includes(q)
      ) {
        out.push({
          kind: 'totp',
          id: t.id,
          title: label,
          sub: t.accountLabel || t.issuer,
          code: codes[t.id]?.code,
          remaining: codes[t.id]?.remaining,
        })
      }
    }
    for (const c of [...items.credentials, ...items.sharedCredentials]) {
      if (
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.url.toLowerCase().includes(q)
      ) {
        out.push({
          kind: 'cred',
          id: c.id,
          title: c.title,
          sub: c.username || c.url || 'Credential',
          hasPassword: c.hasPassword,
        })
      }
    }
    return out.slice(0, 12)
  }, [items, codes, query])

  useEffect(() => {
    setSelected(0)
  }, [query])

  const handleAction = async (item: PaletteItem, shiftKey: boolean) => {
    try {
      if (item.kind === 'totp') {
        await ipc.copyItem('totp', item.id)
        setCopiedMsg(`✓ Copied ${item.title} 2FA code`)
      } else {
        const kind = shiftKey ? 'username' : 'password'
        await ipc.copyItem(kind, item.id)
        setCopiedMsg(
          `✓ Copied ${item.title} ${kind}${kind === 'password' ? ' (clears in 30s)' : ''}`
        )
      }
      setQuery('')
      setTimeout(async () => {
        setCopiedMsg('')
        await ipc.hidePalette()
      }, 600)
    } catch (e) {
      setCopiedMsg(`✕ ${String(e)}`)
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        ipc.hidePalette()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelected((s) => Math.min(s + 1, Math.max(0, rows.length - 1)))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelected((s) => Math.max(0, s - 1))
      } else if (e.key === 'Enter' && rows[selected]) {
        e.preventDefault()
        handleAction(rows[selected], e.shiftKey)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [rows, selected])

  if (!status || status.state !== 'unlocked') {
    const handleUnlock = async (e: React.FormEvent) => {
      e.preventDefault()
      setErr('')
      try {
        await ipc.vaultUnlock(passphrase, true)
        setPassphrase('')
        await reload()
      } catch {
        setErr('Incorrect passphrase')
      }
    }

    return (
      <div style={{ padding: 18, height: '100vh', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>MyDay Quick Copy — Vault Locked</strong>
          <button className="btn btn-ghost" style={{ padding: '4px 8px' }} onClick={() => ipc.hidePalette()}>
            Esc
          </button>
        </div>
        {status?.state === 'locked' ? (
          <form onSubmit={handleUnlock} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input
              ref={passInputRef}
              type="password"
              className="input"
              placeholder="Enter passphrase to unlock..."
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoFocus
            />
            {err && <span style={{ color: 'var(--error)', fontSize: '0.8rem' }}>{err}</span>}
            <button type="submit" className="btn btn-primary">
              Unlock
            </button>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p className="text-muted" style={{ fontSize: '0.85rem' }}>
              Please sign in or set up your vault in the main window.
            </p>
            <button
              className="btn btn-primary"
              onClick={async () => {
                await ipc.showMainWindow()
                await ipc.hidePalette()
              }}
            >
              Open Main Window
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--surface)' }}>
      <div style={{ padding: 12, borderBottom: '1px solid var(--border)' }}>
        <input
          ref={searchInputRef}
          type="text"
          className="input"
          placeholder="Search 2FA or credentials... (Enter = copy, Shift+Enter = username, Esc = close)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {rows.map((r, idx) => (
          <div
            key={`${r.kind}-${r.id}`}
            onClick={(e) => handleAction(r, e.shiftKey)}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '9px 12px',
              borderRadius: 10,
              cursor: 'pointer',
              background: idx === selected ? 'rgba(99, 102, 241, 0.22)' : 'transparent',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                {r.kind === 'totp' ? '🔐 ' : '🔑 '}
                {r.title}
              </div>
              <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                {r.sub}
              </div>
            </div>
            {r.kind === 'totp' && r.code ? (
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '1.05rem' }}>
                  {formatTotpCode(r.code)}
                </div>
                <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                  {r.remaining}s
                </div>
              </div>
            ) : (
              <span className="text-muted" style={{ fontSize: '0.74rem' }}>
                Enter: pass · Shift+Enter: user
              </span>
            )}
          </div>
        ))}
        {rows.length === 0 && (
          <p className="text-muted" style={{ textAlign: 'center', fontSize: '0.84rem', marginTop: 24 }}>
            No matching items
          </p>
        )}
      </div>
      {copiedMsg && (
        <div
          style={{
            padding: '10px 14px',
            background: copiedMsg.startsWith('✕')
              ? 'rgba(239, 68, 68, 0.2)'
              : 'rgba(16, 185, 129, 0.22)',
            borderTop: '1px solid var(--border)',
            color: copiedMsg.startsWith('✕') ? '#fca5a5' : '#6ee7b7',
            fontSize: '0.84rem',
            fontWeight: 600,
            textAlign: 'center',
          }}
        >
          {copiedMsg}
        </div>
      )}
    </div>
  )
}
