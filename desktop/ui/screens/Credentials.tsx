import { useCallback, useEffect, useMemo, useState } from 'react'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { open as openShell } from '@tauri-apps/plugin-shell'
import {
  ipc,
  type CredView,
  type TotpAlgorithm,
  type TotpCodeTick,
  type VaultItemsView,
} from '../ipc'
import { Avatar } from '../components/Avatar'
import { ShareModal, type ShareTarget } from '../components/ShareModal'
import { ActivityModal } from '../components/ActivityModal'
import { formatTotpCode } from '../utils/issuerLogo'
import { decodeQrFromBlob, tryDecodeQrFromPasteEvent } from '../utils/qr'

export function Credentials({
  items,
  codes,
  offline,
  onToast,
}: {
  items: VaultItemsView
  codes: Record<string, TotpCodeTick>
  offline: boolean
  onToast: (kind: 'success' | 'error' | 'info', msg: string) => void
}) {
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState('All')
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [showAudit, setShowAudit] = useState(false)
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null)

  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<CredView | null>(null)
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [category, setCategory] = useState('General')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [notes, setNotes] = useState('')
  const [selectedTotpId, setSelectedTotpId] = useState('')
  const [totpSecret, setTotpSecret] = useState('')
  const [totpIssuer, setTotpIssuer] = useState('')
  const [totpDigits, setTotpDigits] = useState<6 | 8>(6)
  const [totpPeriod, setTotpPeriod] = useState<15 | 30 | 60>(30)
  const [totpAlgorithm, setTotpAlgorithm] = useState<TotpAlgorithm>('SHA1')
  const [busy, setBusy] = useState(false)

  const projectNames = useMemo(() => {
    const s = new Set<string>(items.projects.map((p) => p.name))
    for (const c of items.credentials) if (c.category) s.add(c.category)
    return Array.from(s).sort((a, b) => a.localeCompare(b))
  }, [items.projects, items.credentials])

  const openAdd = () => {
    setEditing(null)
    setTitle('')
    setUrl('')
    setCategory(
      activeTab !== 'All' && activeTab !== 'Shared'
        ? activeTab
        : items.projects[0]?.name || 'General'
    )
    setUsername('')
    setPassword('')
    setNotes('')
    setSelectedTotpId('')
    setTotpSecret('')
    setTotpIssuer('')
    setTotpDigits(6)
    setTotpPeriod(30)
    setTotpAlgorithm('SHA1')
    setShowModal(true)
  }

  const openEdit = async (c: CredView) => {
    setEditing(c)
    setTitle(c.title)
    setUrl(c.url)
    setCategory(c.category || 'General')
    setUsername(c.username)
    try {
      const pw = await ipc.revealPassword(c.id)
      setPassword(pw)
    } catch {
      setPassword('')
    }
    setNotes(c.notes)
    setSelectedTotpId(c.totpEntryId || '')
    setTotpSecret('')
    setTotpIssuer('')
    setShowModal(true)
  }

  const handleToggleReveal = async (id: string) => {
    if (revealed[id] !== undefined) {
      setRevealed((prev) => {
        const copy = { ...prev }
        delete copy[id]
        return copy
      })
      return
    }
    try {
      const pw = await ipc.revealPassword(id)
      setRevealed((prev) => ({ ...prev, [id]: pw }))
      setTimeout(() => {
        setRevealed((prev) => {
          const copy = { ...prev }
          delete copy[id]
          return copy
        })
      }, 30000)
    } catch (err) {
      onToast('error', String(err))
    }
  }

  const handleTotpInput = useCallback(
    async (val: string) => {
      setTotpSecret(val)
      if (val.trim().toLowerCase().startsWith('otpauth://')) {
        try {
          const parsed = await ipc.otpauthParse(val)
          setTotpIssuer(parsed.issuer)
          setTotpSecret(parsed.secret)
          setTotpDigits(parsed.digits)
          setTotpPeriod(parsed.period)
          setTotpAlgorithm(parsed.algorithm)
          onToast('success', `Parsed 2FA (${parsed.issuer})`)
        } catch (err) {
          onToast('error', String(err))
        }
      }
    },
    [onToast]
  )

  const handlePasteQr = async () => {
    try {
      const decoded = await ipc.qrDecodeClipboard()
      await handleTotpInput(decoded)
    } catch (err) {
      onToast('error', String(err))
    }
  }

  const handleChooseQrFile = async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      })
      if (typeof selected === 'string') {
        const decoded = await ipc.qrDecodeFile(selected)
        await handleTotpInput(decoded)
      }
    } catch (err) {
      onToast('error', String(err))
    }
  }

  useEffect(() => {
    if (!showModal) return
    const onPaste = async (e: ClipboardEvent) => {
      try {
        const decoded = await tryDecodeQrFromPasteEvent(e)
        if (decoded) await handleTotpInput(decoded)
      } catch (err) {
        onToast('error', String(err))
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [showModal, handleTotpInput, onToast])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      onToast('error', 'Title is required')
      return
    }
    setBusy(true)
    try {
      let totpId: string | null = selectedTotpId || null
      if (totpSecret.trim()) {
        if (totpId) {
          await ipc.totpUpdate(totpId, {
            title: title.trim(),
            issuer: totpIssuer.trim() || title.trim(),
            accountLabel: username.trim(),
            category,
            secret: totpSecret.trim(),
            digits: totpDigits,
            period: totpPeriod,
            algorithm: totpAlgorithm,
          })
        } else {
          await ipc.totpAdd({
            title: title.trim(),
            issuer: totpIssuer.trim() || title.trim(),
            accountLabel: username.trim(),
            category,
            secret: totpSecret.trim(),
            digits: totpDigits,
            period: totpPeriod,
            algorithm: totpAlgorithm,
          })
          const refreshed = await ipc.listItems()
          totpId = refreshed.totp[0]?.id || null
        }
      }

      if (editing) {
        await ipc.credUpdate(editing.id, {
          title,
          url,
          category,
          username,
          password,
          notes,
          totpEntryId: totpId,
        })
        onToast('success', 'Credential updated')
      } else {
        await ipc.credAdd({
          title,
          url,
          category,
          username,
          password,
          notes,
          totpEntryId: totpId,
        })
        onToast('success', 'Credential saved')
      }
      setShowModal(false)
    } catch (err) {
      onToast('error', String(err))
    } finally {
      setBusy(false)
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base =
      activeTab === 'Shared'
        ? items.sharedCredentials
        : activeTab === 'All'
          ? [...items.credentials, ...items.sharedCredentials]
          : items.credentials.filter((c) => c.category === activeTab)
    return base.filter(
      (c) =>
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.url.toLowerCase().includes(q)
    )
  }, [items, activeTab, search])

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Credentials Vault</h2>
          <p className="text-muted" style={{ margin: '2px 0 0', fontSize: '0.8rem' }}>
            Encrypted logins &amp; linked 2FA · Clipboard auto-clears after 30s
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost" onClick={() => setShowAudit(true)}>
            Activity ({items.audit.length})
          </button>
          <button className="btn btn-primary" disabled={offline} onClick={openAdd}>
            + Add Credential
          </button>
        </div>
      </div>

      <div className="toolbar">
        <input
          type="text"
          className="input"
          style={{ maxWidth: 260 }}
          placeholder="Search title, username, or URL..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="pills">
          <button
            className={`pill ${activeTab === 'All' ? 'active' : ''}`}
            onClick={() => setActiveTab('All')}
          >
            All
          </button>
          {items.sharedCredentials.length > 0 && (
            <button
              className={`pill ${activeTab === 'Shared' ? 'active' : ''}`}
              onClick={() => setActiveTab('Shared')}
            >
              Shared with me ({items.sharedCredentials.length})
            </button>
          )}
          {projectNames.map((name) => (
            <button
              key={name}
              className={`pill ${activeTab === name ? 'active' : ''}`}
              onClick={() => setActiveTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid-cards">
        {filtered.map((c) => {
          const tick = c.totpEntryId ? codes[c.totpEntryId] : c.hasSharedTotp ? codes[c.id] : undefined
          const totpCopyId = c.totpEntryId || (c.hasSharedTotp ? c.id : null)
          const safeUrl = c.url && (c.url.startsWith('https://') || !c.url.includes('://'))
            ? c.url.startsWith('http')
              ? c.url
              : `https://${c.url}`
            : null

          return (
            <div key={c.id} className="glass-card card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <Avatar hint={c.url || c.title} label={c.title} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.title}
                    </div>
                    {c.url && (
                      <div className="text-muted" style={{ fontSize: '0.75rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.url}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {safeUrl && (
                    <button
                      className="btn btn-ghost"
                      style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                      title="Open URL"
                      onClick={() => openShell(safeUrl)}
                    >
                      ↗
                    </button>
                  )}
                  {!c.sharedBy && (
                    <>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                        disabled={offline}
                        title="Share"
                        onClick={() =>
                          setShareTarget({
                            itemType: 'credential',
                            id: c.id,
                            title: c.title,
                            hasLinkedTotp: Boolean(c.totpEntryId),
                          })
                        }
                      >
                        Share
                      </button>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                        disabled={offline}
                        onClick={() => ipc.credPin(c.id, !c.isPinned)}
                      >
                        {c.isPinned ? '★' : '☆'}
                      </button>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                        disabled={offline}
                        onClick={() => openEdit(c)}
                      >
                        ✎
                      </button>
                      <button
                        className="btn btn-danger"
                        style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                        disabled={offline}
                        onClick={async () => {
                          if (!confirm(`Delete ${c.title}?`)) return
                          await ipc.credDelete(c.id)
                          onToast('success', 'Deleted')
                        }}
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              </div>

              {c.decryptError ? (
                <div style={{ color: 'var(--error)', fontSize: '0.82rem' }}>
                  Không giải mã được
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
                    <span className="text-muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.username || '(no username)'}
                    </span>
                    <button
                      className="btn btn-ghost"
                      style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                      disabled={!c.username}
                      onClick={async () => {
                        await ipc.copyItem('username', c.id, true)
                        onToast('success', 'Copied username')
                      }}
                    >
                      Copy User
                    </button>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
                    <span style={{ fontFamily: 'monospace' }}>
                      {revealed[c.id] !== undefined
                        ? revealed[c.id]
                        : c.hasPassword
                          ? '••••••••••••'
                          : '(empty)'}
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                        disabled={!c.hasPassword}
                        onClick={() => handleToggleReveal(c.id)}
                      >
                        {revealed[c.id] !== undefined ? 'Hide' : 'Show'}
                      </button>
                      <button
                        className="btn btn-primary"
                        style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                        disabled={!c.hasPassword}
                        onClick={async () => {
                          await ipc.copyItem('password', c.id, true)
                          onToast('success', 'Copied password (clears in 30s)')
                        }}
                      >
                        Copy Pass
                      </button>
                    </div>
                  </div>

                  {tick && totpCopyId && (
                    <div
                      onClick={async () => {
                        await ipc.copyItem('totp', totpCopyId, true)
                        onToast('success', 'Copied 2FA code')
                      }}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'rgba(99, 102, 241, 0.12)',
                        border: '1px solid rgba(99, 102, 241, 0.25)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '1.05rem' }}>
                        {formatTotpCode(tick.code)}
                      </span>
                      <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                        2FA · {tick.remaining}s
                      </span>
                    </div>
                  )}

                  {c.sharedBy && (
                    <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                      Shared by {c.sharedBy}
                    </div>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div
            className="glass-card modal-box"
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={async (e) => {
              e.preventDefault()
              const file = Array.from(e.dataTransfer.files).find((f) =>
                f.type.startsWith('image/')
              )
              if (file) {
                try {
                  const decoded = await decodeQrFromBlob(file)
                  await handleTotpInput(decoded)
                } catch (err) {
                  onToast('error', String(err))
                }
              }
            }}
          >
            <h3 style={{ margin: 0 }}>{editing ? 'Edit Credential' : 'Add Credential'}</h3>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className="input"
                placeholder="Title * (e.g. GitHub)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <input
                type="text"
                className="input"
                placeholder="URL (https://...)"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <select
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="General">General</option>
                {projectNames
                  .filter((p) => p !== 'General')
                  .map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
              </select>
              <input
                type="text"
                className="input"
                placeholder="Username / Email"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="input"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => setPassword(await ipc.passwordGenerate(20))}
                >
                  Generate
                </button>
              </div>
              <textarea
                className="textarea"
                rows={2}
                placeholder="Notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <select
                className="select"
                value={selectedTotpId}
                onChange={(e) => setSelectedTotpId(e.target.value)}
              >
                <option value="">-- Link existing 2FA (optional) --</option>
                {items.totp.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title || t.issuer} ({t.accountLabel})
                  </option>
                ))}
              </select>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="input"
                  placeholder="New 2FA secret, otpauth://, or Ctrl+V QR image"
                  value={totpSecret}
                  onChange={(e) => handleTotpInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flexShrink: 0 }}
                  title="Paste QR image from clipboard"
                  onClick={handlePasteQr}
                >
                  📋 QR
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flexShrink: 0 }}
                  title="Choose QR image file"
                  onClick={handleChooseQrFile}
                >
                  📷
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAudit && <ActivityModal audit={items.audit} onClose={() => setShowAudit(false)} />}

      {shareTarget && (
        <ShareModal
          target={shareTarget}
          members={items.members}
          existingShares={items.sentShares}
          offline={offline}
          onClose={() => setShareTarget(null)}
          onToast={(k, m) => onToast(k, m)}
        />
      )}
    </div>
  )
}
