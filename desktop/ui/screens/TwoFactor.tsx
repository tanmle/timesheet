import { useCallback, useEffect, useMemo, useState } from 'react'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import jsQR from 'jsqr'
import {
  ipc,
  type TotpAlgorithm,
  type TotpCodeTick,
  type TotpView,
  type VaultItemsView,
} from '../ipc'
import { Avatar } from '../components/Avatar'
import { ShareModal, type ShareTarget } from '../components/ShareModal'
import { formatTotpCode } from '../utils/issuerLogo'

async function decodeQrFromBlob(blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    await new Promise<void>((res, rej) => {
      img.onload = () => res()
      img.onerror = () => rej(new Error('Failed to load image'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(img, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const code = jsQR(data.data, data.width, data.height)
    if (!code) throw new Error('No QR code found in image')
    return code.data
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function TwoFactor({
  items,
  codes,
  offline,
  autoClear,
  onToggleAutoClear,
  onToast,
}: {
  items: VaultItemsView
  codes: Record<string, TotpCodeTick>
  offline: boolean
  autoClear: boolean
  onToggleAutoClear: () => void
  onToast: (kind: 'success' | 'error' | 'info', msg: string) => void
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [creatingProject, setCreatingProject] = useState(false)
  const [newProjectName, setNewProjectName] = useState('')
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null)

  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<TotpView | null>(null)
  const [uriInput, setUriInput] = useState('')
  const [title, setTitle] = useState('')
  const [issuer, setIssuer] = useState('')
  const [accountLabel, setAccountLabel] = useState('')
  const [secret, setSecret] = useState('')
  const [entryCat, setEntryCat] = useState('General')
  const [digits, setDigits] = useState<6 | 8>(6)
  const [period, setPeriod] = useState<15 | 30 | 60>(30)
  const [algorithm, setAlgorithm] = useState<TotpAlgorithm>('SHA1')
  const [busy, setBusy] = useState(false)

  const projectNames = useMemo(() => {
    const s = new Set<string>(items.projects.map((p) => p.name))
    for (const e of items.totp) if (e.category) s.add(e.category)
    return Array.from(s).sort((a, b) => a.localeCompare(b))
  }, [items.projects, items.totp])

  const defaultCategory = () => {
    if (category !== 'All' && category !== 'Shared') return category
    return items.projects[0]?.name || 'General'
  }

  const openAdd = () => {
    setEditing(null)
    setUriInput('')
    setTitle('')
    setIssuer('')
    setAccountLabel('')
    setSecret('')
    setEntryCat(defaultCategory())
    setDigits(6)
    setPeriod(30)
    setAlgorithm('SHA1')
    setShowModal(true)
  }

  const openEdit = (entry: TotpView) => {
    setEditing(entry)
    setUriInput('')
    setTitle(entry.title)
    setIssuer(entry.issuer)
    setAccountLabel(entry.accountLabel)
    setSecret('')
    setEntryCat(entry.category || 'General')
    setDigits(entry.digits)
    setPeriod(entry.period)
    setAlgorithm(entry.algorithm)
    setShowModal(true)
  }

  const applyUri = useCallback(
    async (raw: string) => {
      setUriInput(raw)
      if (raw.trim().toLowerCase().startsWith('otpauth://')) {
        try {
          const parsed = await ipc.otpauthParse(raw)
          setIssuer(parsed.issuer)
          setAccountLabel(parsed.accountLabel)
          setSecret(parsed.secret)
          setDigits(parsed.digits)
          setPeriod(parsed.period)
          setAlgorithm(parsed.algorithm)
          onToast('success', `Parsed ${parsed.issuer}`)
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
      await applyUri(decoded)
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
        await applyUri(decoded)
      }
    } catch (err) {
      onToast('error', String(err))
    }
  }

  useEffect(() => {
    if (!showModal) return
    const onPaste = async (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files || []).find((f) =>
        f.type.startsWith('image/')
      )
      if (!file) return
      e.preventDefault()
      try {
        const decoded = await decodeQrFromBlob(file)
        await applyUri(decoded)
      } catch (err) {
        onToast('error', String(err))
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [showModal, applyUri, onToast])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!issuer.trim()) {
      onToast('error', 'Issuer is required')
      return
    }
    setBusy(true)
    try {
      if (editing) {
        await ipc.totpUpdate(editing.id, {
          title,
          issuer,
          accountLabel,
          category: entryCat,
          secret: secret.trim() || undefined,
          digits,
          period,
          algorithm,
        })
        onToast('success', '2FA entry updated')
      } else {
        if (!secret.trim()) {
          onToast('error', 'Secret is required')
          setBusy(false)
          return
        }
        await ipc.totpAdd({
          title,
          issuer,
          accountLabel,
          category: entryCat,
          secret,
          digits,
          period,
          algorithm,
        })
        onToast('success', '2FA entry added')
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
      category === 'Shared'
        ? items.sharedTotp
        : category === 'All'
          ? [...items.totp, ...items.sharedTotp]
          : items.totp.filter((t) => t.category === category)
    return base.filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.issuer.toLowerCase().includes(q) ||
        t.accountLabel.toLowerCase().includes(q)
    )
  }, [items, category, search])

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.2rem' }}>2FA Authenticator</h2>
          <p className="text-muted" style={{ margin: '2px 0 0', fontSize: '0.8rem' }}>
            Click any card to copy code · Protected clipboard
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost" onClick={onToggleAutoClear}>
            {autoClear ? '🛡 Auto-clear: ON' : 'Auto-clear: OFF'}
          </button>
          <button className="btn btn-primary" disabled={offline} onClick={openAdd}>
            + Add 2FA
          </button>
        </div>
      </div>

      <div className="toolbar">
        <input
          type="text"
          className="input"
          style={{ maxWidth: 260 }}
          placeholder="Search title, issuer, or account..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="pills">
          <button
            className={`pill ${category === 'All' ? 'active' : ''}`}
            onClick={() => setCategory('All')}
          >
            All
          </button>
          {items.sharedTotp.length > 0 && (
            <button
              className={`pill ${category === 'Shared' ? 'active' : ''}`}
              onClick={() => setCategory('Shared')}
            >
              Shared with me ({items.sharedTotp.length})
            </button>
          )}
          {projectNames.map((name) => {
            const projObj = items.projects.find((p) => p.name === name)
            return (
              <span key={name} className={`pill ${category === name ? 'active' : ''}`}>
                <span onClick={() => setCategory(name)}>{name}</span>
                {projObj && !offline && (
                  <span
                    title="Delete project"
                    style={{ opacity: 0.7, cursor: 'pointer' }}
                    onClick={async (e) => {
                      e.stopPropagation()
                      try {
                        await ipc.projectDelete(projObj.id)
                        if (category === name) setCategory('All')
                      } catch (err) {
                        onToast('error', String(err))
                      }
                    }}
                  >
                    ✕
                  </span>
                )}
              </span>
            )
          })}
          {!offline &&
            (creatingProject ? (
              <form
                style={{ display: 'inline-flex', gap: 4 }}
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (!newProjectName.trim()) return
                  try {
                    await ipc.projectCreate(newProjectName.trim())
                    setNewProjectName('')
                    setCreatingProject(false)
                  } catch (err) {
                    onToast('error', String(err))
                  }
                }}
              >
                <input
                  type="text"
                  className="input"
                  style={{ width: 130, padding: '4px 8px', fontSize: '0.78rem' }}
                  placeholder="Project..."
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn btn-primary" style={{ padding: '4px 8px' }}>
                  Add
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: '4px 8px' }}
                  onClick={() => setCreatingProject(false)}
                >
                  ✕
                </button>
              </form>
            ) : (
              <button className="pill" onClick={() => setCreatingProject(true)}>
                + New project
              </button>
            ))}
        </div>
      </div>

      <div className="grid-cards">
        {filtered.map((entry) => {
          const tick = codes[entry.id]
          const rem = tick?.remaining ?? entry.period
          const pct = Math.max(0, Math.min(100, (rem / entry.period) * 100))
          const ringColor =
            rem <= 4 ? 'var(--error)' : rem <= 7 ? 'var(--warning)' : 'var(--primary)'
          const displayTitle = entry.title || entry.issuer

          return (
            <div
              key={entry.id}
              className="glass-card card clickable"
              onClick={async () => {
                if (entry.decryptError) return
                try {
                  await ipc.copyItem('totp', entry.id)
                  onToast('success', `Copied ${displayTitle} code`)
                } catch (err) {
                  onToast('error', String(err))
                }
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <Avatar hint={entry.issuer} label={displayTitle} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {displayTitle}
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.76rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.accountLabel || entry.issuer}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                  {!entry.sharedBy && (
                    <>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                        disabled={offline}
                        title="Share"
                        onClick={() =>
                          setShareTarget({ itemType: 'totp', id: entry.id, title: displayTitle })
                        }
                      >
                        ↗
                      </button>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                        disabled={offline}
                        title="Pin"
                        onClick={() => ipc.totpPin(entry.id, !entry.isPinned)}
                      >
                        {entry.isPinned ? '★' : '☆'}
                      </button>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                        disabled={offline}
                        title="Edit"
                        onClick={() => openEdit(entry)}
                      >
                        ✎
                      </button>
                      <button
                        className="btn btn-danger"
                        style={{ padding: '4px 7px', fontSize: '0.75rem' }}
                        disabled={offline}
                        title="Delete"
                        onClick={async () => {
                          if (!confirm(`Delete ${displayTitle}?`)) return
                          await ipc.totpDelete(entry.id)
                          onToast('success', 'Deleted')
                        }}
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              </div>

              {entry.decryptError ? (
                <div style={{ color: 'var(--error)', fontSize: '0.82rem' }}>
                  Không giải mã được (có thể ghi bằng key cũ)
                </div>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div className="totp-code">
                      {tick ? formatTotpCode(tick.code) : '--- ---'}
                    </div>
                    {tick && rem <= 5 && (
                      <div
                        className="text-muted"
                        style={{ fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}
                      >
                        Next: {formatTotpCode(tick.nextCode)}
                      </div>
                    )}
                  </div>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: `conic-gradient(${ringColor} ${pct}%, rgba(255,255,255,0.08) 0)`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        background: 'var(--surface)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {rem}
                    </span>
                  </div>
                </div>
              )}

              {entry.sharedBy && (
                <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                  Shared by {entry.sharedBy}
                </div>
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
                  await applyUri(decoded)
                } catch (err) {
                  onToast('error', String(err))
                }
              }
            }}
          >
            <h3 style={{ margin: 0 }}>{editing ? 'Edit 2FA' : 'Add 2FA'}</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={handleChooseQrFile}>
                📷 QR File
              </button>
              <button type="button" className="btn btn-ghost" onClick={handlePasteQr}>
                📋 Paste QR
              </button>
            </div>
            <input
              type="text"
              className="input"
              placeholder="Paste otpauth:// URI (or drop/paste QR image)"
              value={uriInput}
              onChange={(e) => applyUri(e.target.value)}
            />
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className="input"
                placeholder="Title (optional)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <input
                type="text"
                className="input"
                placeholder="Issuer * (e.g. GitHub)"
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                required
              />
              <input
                type="text"
                className="input"
                placeholder="Account label (e.g. alice@example.com)"
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
              />
              <input
                type="text"
                className="input"
                placeholder={editing ? 'Base32 secret (leave blank to keep)' : 'Base32 secret *'}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                required={!editing}
              />
              <select
                className="select"
                value={entryCat}
                onChange={(e) => setEntryCat(e.target.value)}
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
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  className="select"
                  value={digits}
                  onChange={(e) => setDigits(Number(e.target.value) as 6 | 8)}
                >
                  <option value={6}>6 digits</option>
                  <option value={8}>8 digits</option>
                </select>
                <select
                  className="select"
                  value={period}
                  onChange={(e) => setPeriod(Number(e.target.value) as 15 | 30 | 60)}
                >
                  <option value={15}>15s</option>
                  <option value={30}>30s</option>
                  <option value={60}>60s</option>
                </select>
                <select
                  className="select"
                  value={algorithm}
                  onChange={(e) => setAlgorithm(e.target.value as TotpAlgorithm)}
                >
                  <option value="SHA1">SHA1</option>
                  <option value="SHA256">SHA256</option>
                  <option value="SHA512">SHA512</option>
                </select>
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
