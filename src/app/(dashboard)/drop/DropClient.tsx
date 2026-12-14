'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import styles from './Drop.module.css'

export type DropKind = 'text' | 'link' | 'image' | 'file'

export interface DropItem {
  id: string
  device_name: string
  kind: DropKind
  title: string | null
  content_text: string | null
  file_name: string | null
  mime_type: string | null
  size_bytes: number
  burn_after_read: boolean
  expires_at: string | null
  created_at: string
  file_url: string | null
}

function effectiveKind(item: DropItem): DropKind {
  if (item.kind === 'image') return 'image'
  if (
    item.kind === 'file' &&
    item.file_name &&
    /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(item.file_name)
  ) {
    return 'image'
  }
  return item.kind
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 45) return 'Just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  return new Date(iso).toLocaleDateString()
}

export default function DropClient({ initialDrops }: { initialDrops: DropItem[] }) {
  const [drops, setDrops] = useState<DropItem[]>(initialDrops)
  const [text, setText] = useState('')
  const [burnAfterRead, setBurnAfterRead] = useState(false)
  const [expiresHours, setExpiresHours] = useState<number | null>(null)
  const [kindFilter, setKindFilter] = useState<'all' | DropKind>('all')
  const [query, setQuery] = useState('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2400)
  }

  const refreshDrops = async () => {
    const res = await fetch(`/api/capx/drops?limit=60&_t=${Date.now()}`, {
      cache: 'no-store',
    })
    if (!res.ok) return
    const data = await res.json()
    if (Array.isArray(data.drops)) setDrops(data.drops)
  }

  const submitText = async (overrideText?: string) => {
    const payload = (overrideText ?? text).trim()
    if (!payload || busy) return
    setBusy(true)
    try {
      const res = await fetch('/api/capx/drops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_name: 'Web',
          content_text: payload,
          burn_after_read: burnAfterRead,
          expires_in_hours: expiresHours,
        }),
      })
      const created = await res.json()
      if (!res.ok) {
        showToast(created.error || 'Drop failed')
        return
      }
      setDrops((prev) => [created, ...prev])
      if (!overrideText) setText('')
      showToast('Dropped!')
    } finally {
      setBusy(false)
    }
  }

  const submitFile = async (file: File) => {
    if (busy) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('device_name', 'Web')
      form.append('file', file)
      form.append('burn_after_read', String(burnAfterRead))
      if (expiresHours) form.append('expires_in_hours', String(expiresHours))

      const res = await fetch('/api/capx/drops', { method: 'POST', body: form })
      const created = await res.json()
      if (!res.ok) {
        showToast(created.error || 'File upload failed')
        return
      }
      setDrops((prev) => [created, ...prev])
      showToast(`Dropped ${file.name}`)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel('capx-drops-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'capx_drops' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as Record<string, unknown>
            const id = String(row.id || '')
            if (!id) return
            const item: DropItem = {
              id,
              device_name: String(row.device_name || 'Desktop'),
              kind: (['text', 'link', 'image', 'file'].includes(String(row.kind))
                ? String(row.kind)
                : 'text') as DropKind,
              title: typeof row.title === 'string' ? row.title : null,
              content_text: typeof row.content_text === 'string' ? row.content_text : null,
              file_name: typeof row.file_name === 'string' ? row.file_name : null,
              mime_type: typeof row.mime_type === 'string' ? row.mime_type : null,
              size_bytes: typeof row.size_bytes === 'number' ? row.size_bytes : 0,
              burn_after_read: Boolean(row.burn_after_read),
              expires_at: typeof row.expires_at === 'string' ? row.expires_at : null,
              created_at: String(row.created_at || new Date().toISOString()),
              file_url: row.file_name ? `/api/capx/drops/${id}/file` : null,
            }
            setDrops((prev) => (prev.some((d) => d.id === id) ? prev : [item, ...prev]))
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Record<string, unknown>
            const delId = String(oldRow.id || '')
            if (delId) {
              setDrops((prev) => prev.filter((d) => d.id !== delId))
            }
          }
        }
      )
      .subscribe()

    // Fast no-store poll + focus sync so mobile <-> web updates within ~2s even if Realtime WS is blocked
    const onFocus = () => {
      void refreshDrops()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshDrops()
      }
    }, 2000)

    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
      void supabase.removeChannel(channel)
    }
  }, [])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
        const imgItem = Array.from(e.clipboardData?.items ?? []).find((i) =>
          i.type.startsWith('image/')
        )
        if (imgItem) {
          const f = imgItem.getAsFile()
          if (f) {
            e.preventDefault()
            void submitFile(f)
          }
        }
        return
      }
      const files = e.clipboardData?.files
      if (files && files.length > 0) {
        e.preventDefault()
        void submitFile(files[0])
        return
      }
      const pasted = e.clipboardData?.getData('text/plain')?.trim()
      if (pasted) {
        e.preventDefault()
        void submitText(pasted)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [burnAfterRead, expiresHours, busy])

  const copyDrop = async (item: DropItem) => {
    if (item.content_text) {
      await navigator.clipboard.writeText(item.content_text)
      showToast('Copied to clipboard')
      if (item.burn_after_read) {
        await fetch(`/api/capx/drops/${item.id}`, { method: 'DELETE' })
        setDrops((prev) => prev.filter((d) => d.id !== item.id))
      }
      return
    }

    if (effectiveKind(item) === 'image') {
      try {
        const res = await fetch(
          `/api/capx/drops/${item.id}/file${item.burn_after_read ? '?consume=1' : ''}`
        )
        if (!res.ok) throw new Error('Fetch failed')
        const blob = await res.blob()
        let pngBlob = blob
        if (blob.type !== 'image/png') {
          const bmp = await createImageBitmap(blob)
          const canvas = document.createElement('canvas')
          canvas.width = bmp.width
          canvas.height = bmp.height
          const ctx2d = canvas.getContext('2d')
          if (ctx2d) {
            ctx2d.drawImage(bmp, 0, 0)
            const converted = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob((b) => resolve(b), 'image/png')
            )
            if (converted) pngBlob = converted
          }
          bmp.close()
        }
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
        showToast('Copied image to clipboard')
        if (item.burn_after_read) {
          setDrops((prev) => prev.filter((d) => d.id !== item.id))
        }
      } catch {
        showToast('Copy image failed (browser permission or unsupported)')
      }
    }
  }

  const deleteDrop = async (id: string) => {
    const res = await fetch(`/api/capx/drops/${id}`, { method: 'DELETE' })
    if (res.ok) {
      setDrops((prev) => prev.filter((d) => d.id !== id))
      showToast('Deleted')
    }
  }

  const counts = useMemo(() => {
    const c = { all: drops.length, link: 0, text: 0, image: 0, file: 0 }
    for (const d of drops) c[effectiveKind(d)] += 1
    return c
  }, [drops])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return drops.filter((d) => {
      if (kindFilter !== 'all' && effectiveKind(d) !== kindFilter) return false
      if (!q) return true
      return (
        (d.title ?? '').toLowerCase().includes(q) ||
        (d.content_text ?? '').toLowerCase().includes(q) ||
        (d.file_name ?? '').toLowerCase().includes(q) ||
        d.device_name.toLowerCase().includes(q)
      )
    })
  }, [drops, kindFilter, query])

  return (
    <div className={styles.page}>
      <div className={styles.headerRow}>
        <div className={styles.titleGroup}>
          <h2 className={styles.title}>
            CapX Drop
            <span className={styles.shortcutChip}>Alt+Shift+D / V</span>
          </h2>
          <p className={styles.subtitle}>
            Sync links, text, code, images & files across Windows, Mac, and Phone in 1 click.
          </p>
        </div>
        <button type="button" className={styles.optBtn} onClick={refreshDrops}>
          Refresh
        </button>
      </div>

      <div
        className={`${styles.composer} ${dragging ? styles.composerDragging : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const f = e.dataTransfer.files?.[0]
          if (f) void submitFile(f)
        }}
      >
        <textarea
          className={styles.composerInput}
          placeholder="Paste a link, code snippet, or note (Ctrl+V anywhere on this page, or drag & drop a file)..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault()
              void submitText()
            }
          }}
        />

        <div className={styles.composerFooter}>
          <div className={styles.composerOptions}>
            <input
              ref={fileInputRef}
              type="file"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void submitFile(f)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              className={styles.optBtn}
              onClick={() => fileInputRef.current?.click()}
            >
              + Attach File
            </button>
            <button
              type="button"
              className={`${styles.optBtn} ${burnAfterRead ? styles.optBtnBurn : ''}`}
              onClick={() => setBurnAfterRead((b) => !b)}
              title="Auto-delete immediately after the first copy/download"
            >
              {burnAfterRead ? 'Burn After Read: ON' : 'Burn After Read'}
            </button>
            {([
              [1, '1h'],
              [24, '24h'],
              [null, 'Keep'],
            ] as const).map(([val, lbl]) => (
              <button
                key={lbl}
                type="button"
                className={`${styles.optBtn} ${expiresHours === val ? styles.optBtnActive : ''}`}
                onClick={() => setExpiresHours(val)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={styles.dropBtn}
            disabled={busy || !text.trim()}
            onClick={() => submitText()}
          >
            {busy ? 'Dropping...' : 'Drop Now'}
          </button>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.filterRow}>
          {([
            ['all', `All (${counts.all})`],
            ['link', `Links (${counts.link})`],
            ['text', `Text (${counts.text})`],
            ['image', `Images (${counts.image})`],
            ['file', `Files (${counts.file})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`${styles.filterPill} ${kindFilter === key ? styles.filterPillActive : ''}`}
              onClick={() => setKindFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={styles.searchWrap}>
          <svg
            className={styles.searchIcon}
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search drops, devices, filenames..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className={styles.emptyState}>
          No drops yet. Press <strong>Alt+Shift+D</strong> on Windows/Mac or paste here to send across devices.
        </div>
      ) : (
        <div className={styles.grid}>
          {filtered.map((item) => {
            const ekind = effectiveKind(item)
            const kindClass =
              ekind === 'link'
                ? styles.kindLink
                : ekind === 'image'
                  ? styles.kindImage
                  : ekind === 'file'
                    ? styles.kindFile
                    : styles.kindText

            return (
              <article key={item.id} className={styles.card}>
                <div className={styles.cardHeader}>
                  <div className={styles.badgeGroup}>
                    <span className={`${styles.kindBadge} ${kindClass}`}>{ekind}</span>
                    <span className={styles.deviceBadge}>{item.device_name}</span>
                    {item.burn_after_read && <span className={styles.burnBadge}>Burn</span>}
                  </div>
                  <span className={styles.timeText}>{formatAgo(item.created_at)}</span>
                </div>

                {ekind === 'link' && item.content_text && (
                  <div className={styles.contentBox}>
                    <a
                      href={item.content_text.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.linkPreview}
                    >
                      {item.content_text.trim()}
                    </a>
                  </div>
                )}

                {ekind === 'text' && item.content_text && (
                  <div className={styles.contentBox}>
                    <pre className={styles.textPreview}>{item.content_text}</pre>
                  </div>
                )}

                {ekind === 'image' && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/capx/drops/${item.id}/file`}
                    alt={item.file_name || 'Dropped image'}
                    className={styles.imagePreview}
                    loading="lazy"
                  />
                )}

                {ekind === 'file' && (
                  <div className={styles.fileCard}>
                    <span className={styles.fileName}>{item.file_name || 'file'}</span>
                    <span className={styles.fileMeta}>{formatBytes(item.size_bytes)}</span>
                  </div>
                )}

                <div className={styles.actionsRow}>
                  {(item.content_text || ekind === 'image') && (
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                      onClick={() => copyDrop(item)}
                    >
                      Copy
                    </button>
                  )}
                  {ekind === 'link' && item.content_text && (
                    <a
                      href={item.content_text.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.actionBtn}
                    >
                      Open
                    </a>
                  )}
                  {(ekind === 'file' || ekind === 'image') && (
                    <a
                      href={`/api/capx/drops/${item.id}/file?download=1${item.burn_after_read ? '&consume=1' : ''}`}
                      className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                      onClick={() => {
                        if (item.burn_after_read) {
                          setTimeout(() => {
                            setDrops((prev) => prev.filter((d) => d.id !== item.id))
                          }, 800)
                        }
                      }}
                    >
                      Download
                    </a>
                  )}
                  <button
                    type="button"
                    className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                    onClick={() => deleteDrop(item.id)}
                  >
                    Delete
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {toast && <div className={styles.toast}>{toast}</div>}
    </div>
  )
}
