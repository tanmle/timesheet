'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast'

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

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  )
}

function ExternalLinkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  )
}

function CapXIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  )
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  )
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
  const [deleteTarget, setDeleteTarget] = useState<ScreenshotItem | null>(null)
  const [previewItem, setPreviewItem] = useState<ScreenshotItem | null>(null)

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
    toast.success(`Copied ${url}`)
  }

  const copyOcrText = async (text: string) => {
    await navigator.clipboard.writeText(text)
    toast.success(`Copied ${text.length} chars (OCR)`)
  }

  const handleRegenerate = async (id: string) => {
    setBusyId(id)
    try {
      const res = await fetch(`/api/capx/screenshots/${id}/regenerate-url`, {
        method: 'POST',
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Failed to regenerate URL')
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
      toast.success(`New link generated & copied: /c/${data.short_code}`)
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
        toast.error(data.error || 'Failed to delete screenshot')
        return
      }
      setItems((prev) => prev.filter((item) => item.id !== id))
      setDeleteTarget(null)
      if (previewItem?.id === id) setPreviewItem(null)
      toast.success('Screenshot deleted')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-20">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl font-bold tracking-tight text-slate-50">
            CapX Screenshots
          </h2>
          <p className="text-sm text-slate-400">
            Search captured text (OCR), filter by project, regenerate links, or open directly in CapX.
          </p>
        </div>

        <div className="w-full sm:w-80 md:w-96">
          <GlassInput
            size="md"
            material="clear"
            className="w-full"
            start={<SearchIcon />}
            clearable
            clearLabel="Clear search"
            placeholder="Search OCR text, notes, project, or code..."
            aria-label="Search screenshots"
            value={query}
            onValueChange={setQuery}
          />
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Project filters">
        <GlassButton
          size="md"
          material={selectedProject === 'all' ? 'tinted' : 'clear'}
          className={selectedProject === 'all' ? 'bg-indigo-600 !text-white' : undefined}
          onClick={() => setSelectedProject('all')}
        >
          All ({items.length})
        </GlassButton>
        {projects.map((p) => {
          const active = selectedProject === p.slug
          return (
            <GlassButton
              key={p.slug}
              size="md"
              material={active ? 'tinted' : 'clear'}
              className={active ? 'bg-indigo-600 !text-white' : undefined}
              onClick={() => setSelectedProject(p.slug)}
            >
              {p.name} ({p.count})
            </GlassButton>
          )
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-6 py-12 text-center text-sm text-slate-400">
          {items.length === 0
            ? 'No screenshots uploaded yet. Capture with CapX and click Upload.'
            : 'No screenshots match your current search or project filter.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const expiry = formatExpiry(item.expires_at)
            const sharePath = `/c/${item.short_code}`
            const capxDeepLink = `capx://open?url=${encodeURIComponent(`${origin}${sharePath}`)}&code=${encodeURIComponent(item.short_code)}`
            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]"
              >
                <button
                  type="button"
                  onClick={() => setPreviewItem(item)}
                  className="group relative block aspect-[16/10] w-full cursor-pointer overflow-hidden border-b border-white/10 bg-slate-950 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF]"
                  aria-label={`Preview ${item.note || item.project_name || item.short_code}`}
                >
                  {item.mime_type?.startsWith('video/') ? (
                    <video
                      src={`/c/${item.short_code}/raw`}
                      className="block h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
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
                      className="block h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      loading="lazy"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
                    <span className="rounded-md border border-indigo-400/35 bg-slate-950/80 px-2 py-0.5 text-xs font-semibold text-indigo-200 backdrop-blur-sm">
                      {item.project_name}
                      {item.mime_type === 'image/gif'
                        ? ' · GIF'
                        : item.mime_type?.startsWith('video/')
                          ? ' · MP4'
                          : ''}
                    </span>
                    {expiry && (
                      <span
                        className={`rounded-md border bg-slate-950/80 px-2 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${
                          expiry.expired
                            ? 'border-rose-400/50 text-rose-300'
                            : 'border-amber-400/40 text-amber-200'
                        }`}
                      >
                        {expiry.label}
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="font-mono text-slate-300">/c/{item.short_code}</span>
                    <span>
                      {item.width && item.height ? `${item.width}x${item.height} · ` : ''}
                      {formatBytes(item.size_bytes)} ·{' '}
                      {new Date(item.created_at).toLocaleDateString()}
                    </span>
                  </div>

                  {(item.ocr_text || item.note) && (
                    <div
                      className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
                      title={item.ocr_text || item.note || ''}
                    >
                      <span className="line-clamp-2 flex-1 break-words text-xs leading-relaxed text-slate-300">
                        {item.note ? `${item.note} — ` : ''}
                        {item.ocr_text || ''}
                      </span>
                      {item.ocr_text && (
                        <GlassButton
                          size="sm"
                          material="clear"
                          onClick={() => copyOcrText(item.ocr_text!)}
                          title="Copy extracted OCR text"
                        >
                          Copy Text
                        </GlassButton>
                      )}
                    </div>
                  )}

                  <div className="mt-auto flex items-center gap-2 pt-1">
                    <GlassButton
                      size="sm"
                      material="tinted"
                      className="bg-indigo-600 !text-white"
                      onClick={() => copyShareUrl(item.short_code)}
                      title="Copy share link"
                    >
                      Copy
                    </GlassButton>

                    <GlassButtonGroup
                      size="sm"
                      material="clear"
                      aria-label="Screenshot links and URL actions"
                    >
                      <GlassButtonGroupItem asChild aria-label="Open screenshot page" title="Open in new tab">
                        <Link href={sharePath} target="_blank">
                          <ExternalLinkIcon />
                        </Link>
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem asChild aria-label="Open in CapX" title="Open in CapX">
                        <a href={capxDeepLink}>
                          <CapXIcon />
                        </a>
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem
                        aria-label="Regenerate short URL"
                        title="Generate a new short URL and invalidate the old one"
                        disabled={busyId === item.id}
                        onClick={() => handleRegenerate(item.id)}
                      >
                        <RefreshIcon />
                      </GlassButtonGroupItem>
                    </GlassButtonGroup>

                    <GlassButton
                      size="sm"
                      material="tinted"
                      className="ml-auto w-8 !px-0 bg-rose-600 !text-white"
                      disabled={busyId === item.id}
                      onClick={() => setDeleteTarget(item)}
                      aria-label="Delete screenshot"
                      title="Delete screenshot"
                      icon={<TrashIcon />}
                    />
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <GlassDialog
        open={previewItem !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewItem(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>
            {previewItem?.note || previewItem?.project_name || 'Screenshot Preview'}
          </GlassDialogTitle>
          {previewItem && (
            <>
              <GlassDialogDescription>
                /c/{previewItem.short_code}
                {previewItem.width && previewItem.height
                  ? ` · ${previewItem.width}×${previewItem.height}`
                  : ''}
                {` · ${formatBytes(previewItem.size_bytes)}`}
              </GlassDialogDescription>
              <div className="flex min-h-0 max-h-[60vh] flex-col gap-3 overflow-y-auto">
                {previewItem.mime_type?.startsWith('video/') ? (
                  <video
                    src={`/c/${previewItem.short_code}/raw`}
                    className="max-h-[45vh] w-full rounded-xl border border-white/10 bg-slate-950 object-contain"
                    controls
                    loop
                    playsInline
                    autoPlay
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/c/${previewItem.short_code}/raw`}
                    alt={previewItem.note || previewItem.project_name || previewItem.short_code}
                    className="max-h-[45vh] w-full rounded-xl border border-white/10 bg-slate-950 object-contain"
                  />
                )}
                {previewItem.ocr_text && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-300">
                    {previewItem.ocr_text}
                  </div>
                )}
              </div>
              <GlassDialogFooter>
                <GlassDialogClose>Close</GlassDialogClose>
                <GlassDialogClose
                  variant="solid"
                  onClick={() => copyShareUrl(previewItem.short_code)}
                >
                  Copy Link
                </GlassDialogClose>
              </GlassDialogFooter>
            </>
          )}
        </GlassDialogContent>
      </GlassDialog>

      <GlassDialog
        alert
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>Delete Screenshot?</GlassDialogTitle>
          <GlassDialogDescription>
            {deleteTarget
              ? `This permanently deletes /c/${deleteTarget.short_code} and invalidates its share link.`
              : ''}
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose
              variant="solid"
              onClick={() => {
                if (deleteTarget) void handleDelete(deleteTarget.id)
              }}
            >
              Delete
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      <GlassToaster side="bottom" align="end" />
    </div>
  )
}
