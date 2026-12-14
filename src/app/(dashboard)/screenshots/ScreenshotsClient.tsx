'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import styles from './Screenshots.module.css'

export interface ScreenshotItem {
  id: string
  short_code: string
  project_slug: string
  project_name: string
  mime_type?: string
  width: number | null
  height: number | null
  size_bytes: number
  note: string | null
  ocr_text: string | null
  expires_at: string | null
  created_at: string
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatExpiry(expiresAt: string | null): { label: string; expired: boolean } | null {
  if (!expiresAt) return null
  const diffMs = new Date(expiresAt).getTime() - Date.now()
  if (diffMs <= 0) return { label: 'Expired', expired: true }
  const hours = Math.floor(diffMs / 3600_000)
  if (hours < 1) return { label: `${Math.max(1, Math.floor(diffMs / 60_000))}m left`, expired: false }
  if (hours < 48) return { label: `${hours}h left`, expired: false }
  return { label: `${Math.ceil(hours / 24)}d left`, expired: false }
}

export default function ScreenshotsClient({
  initialScreenshots,
  origin,
}: {
  initialScreenshots: ScreenshotItem[]
  origin: string
}) {
  const [items, setItems] = useState<ScreenshotItem[]>(initialScreenshots)
  const [query, setQuery] = useState('')
  const [selectedProject, setSelectedProject] = useState<string>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 2400)
  }

  const projects = useMemo(() => {
    const map = new Map<string, { slug: string; name: string; count: number }>()
    for (const item of items) {
      const existing = map.get(item.project_slug)
      if (existing) {
        existing.count += 1
      } else {
        map.set(item.project_slug, {
          slug: item.project_slug,
          name: item.project_name || item.project_slug,
          count: 1,
        })
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count)
  }, [items])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((item) => {
      if (selectedProject !== 'all' && item.project_slug !== selectedProject) {
        return false
      }
      if (!q) return true
      return (
        item.short_code.toLowerCase().includes(q) ||
        item.project_name.toLowerCase().includes(q) ||
        item.project_slug.toLowerCase().includes(q) ||
        (item.note ?? '').toLowerCase().includes(q) ||
        (item.ocr_text ?? '').toLowerCase().includes(q)
      )
    })
  }, [items, query, selectedProject])

  const copyShareUrl = async (shortCode: string) => {
    const url = `${origin}/c/${shortCode}`
    await navigator.clipboard.writeText(url)
    showToast(`Copied ${url}`)
  }

  const copyOcrText = async (text: string) => {
    await navigator.clipboard.writeText(text)
    showToast(`Copied ${text.length} chars (OCR)`)
  }

  const handleRegenerate = async (id: string) => {
    setBusyId(id)
    try {
      const res = await fetch(`/api/capx/screenshots/${id}/regenerate-url`, {
        method: 'POST',
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(data.error || 'Failed to regenerate URL')
        return
      }
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, short_code: data.short_code } : item
        )
      )
      if (data.share_url) {
        await navigator.clipboard.writeText(data.share_url).catch(() => {})
      }
      showToast(`New link generated & copied: /c/${data.short_code}`)
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (id: string) => {
    setBusyId(id)
    try {
      const res = await fetch(`/api/capx/screenshots/${id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        showToast(data.error || 'Failed to delete screenshot')
        return
      }
      setItems((prev) => prev.filter((item) => item.id !== id))
      setConfirmDeleteId(null)
      showToast('Screenshot deleted')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.headerRow}>
        <div className={styles.titleGroup}>
          <h2 className={styles.title}>CapX Screenshots</h2>
          <p className={styles.subtitle}>
            Search captured text (OCR), filter by project, regenerate links, or open directly in CapX.
          </p>
        </div>

        <div className={styles.controls}>
          <div className={styles.searchWrap}>
            <svg
              className={styles.searchIcon}
              width="16"
              height="16"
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
              placeholder="Search OCR text, notes, project, or code..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className={styles.filterRow}>
        <button
          type="button"
          className={`${styles.filterPill} ${selectedProject === 'all' ? styles.filterPillActive : ''}`}
          onClick={() => setSelectedProject('all')}
        >
          <span>All</span>
          <span className={styles.pillCount}>{items.length}</span>
        </button>
        {projects.map((p) => (
          <button
            key={p.slug}
            type="button"
            className={`${styles.filterPill} ${selectedProject === p.slug ? styles.filterPillActive : ''}`}
            onClick={() => setSelectedProject(p.slug)}
          >
            <span>{p.name}</span>
            <span className={styles.pillCount}>{p.count}</span>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className={styles.emptyState}>
          {items.length === 0
            ? 'No screenshots uploaded yet. Capture with CapX and click Upload.'
            : 'No screenshots match your current search or project filter.'}
        </div>
      ) : (
        <div className={styles.grid}>
          {filtered.map((item) => {
            const expiry = formatExpiry(item.expires_at)
            const sharePath = `/c/${item.short_code}`
            const capxDeepLink = `capx://open?url=${encodeURIComponent(`${origin}${sharePath}`)}&code=${encodeURIComponent(item.short_code)}`
            return (
              <article key={item.id} className={styles.card}>
                <Link href={sharePath} className={styles.thumbLink} target="_blank">
                  {item.mime_type?.startsWith('video/') ? (
                    <video
                      src={`/c/${item.short_code}/raw`}
                      className={styles.thumbImg}
                      muted
                      loop
                      playsInline
                      autoPlay
                    />
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={`/c/${item.short_code}/raw`}
                      alt={item.note || item.project_name || item.short_code}
                      className={styles.thumbImg}
                      loading="lazy"
                    />
                  )}
                  <div className={styles.badgeOverlay}>
                    <span className={styles.projectBadge}>
                      {item.project_name}
                      {item.mime_type === 'image/gif'
                        ? ' · GIF'
                        : item.mime_type?.startsWith('video/')
                          ? ' · MP4'
                          : ''}
                    </span>
                    {expiry && (
                      <span
                        className={`${styles.expiryBadge} ${expiry.expired ? styles.expiryExpired : ''}`}
                      >
                        {expiry.label}
                      </span>
                    )}
                  </div>
                </Link>

                <div className={styles.cardBody}>
                  <div className={styles.metaRow}>
                    <span className={styles.codeText}>/c/{item.short_code}</span>
                    <span>
                      {item.width && item.height ? `${item.width}x${item.height} · ` : ''}
                      {formatBytes(item.size_bytes)} ·{' '}
                      {new Date(item.created_at).toLocaleDateString()}
                    </span>
                  </div>

                  {(item.ocr_text || item.note) && (
                    <div className={styles.ocrBox} title={item.ocr_text || item.note || ''}>
                      <span className={styles.ocrText}>
                        {item.note ? `${item.note} — ` : ''}
                        {item.ocr_text || ''}
                      </span>
                      {item.ocr_text && (
                        <button
                          type="button"
                          className={styles.ocrCopyBtn}
                          onClick={() => copyOcrText(item.ocr_text!)}
                          title="Copy extracted OCR text"
                        >
                          Copy Text
                        </button>
                      )}
                    </div>
                  )}

                  <div className={styles.actionsRow}>
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                      onClick={() => copyShareUrl(item.short_code)}
                      title="Copy share link"
                    >
                      Copy
                    </button>
                    <Link href={sharePath} className={styles.actionBtn} target="_blank">
                      Open
                    </Link>
                    <a href={capxDeepLink} className={styles.actionBtn}>
                      CapX
                    </a>
                    <button
                      type="button"
                      className={styles.actionBtn}
                      disabled={busyId === item.id}
                      onClick={() => handleRegenerate(item.id)}
                      title="Generate a new short URL and invalidate the old one"
                    >
                      New URL
                    </button>

                    {confirmDeleteId === item.id ? (
                      <button
                        type="button"
                        className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                        disabled={busyId === item.id}
                        onClick={() => handleDelete(item.id)}
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                        disabled={busyId === item.id}
                        onClick={() => setConfirmDeleteId(item.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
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
