'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/utils/supabase/client'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
  GlassDialogTrigger,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'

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

type ExpiryOption = '1' | '24' | 'keep'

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

const KIND_BADGE_STYLES: Record<DropKind, string> = {
  link: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
  text: 'bg-indigo-400/15 text-indigo-200 border-indigo-400/30',
  image: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30',
  file: 'bg-pink-400/15 text-pink-300 border-pink-400/30',
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <polyline points="21 3 21 9 15 9" />
    </svg>
  )
}

function PaperclipIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  )
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2 11 13" />
      <path d="m22 2-7 20-4-9-9-4Z" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  )
}

function ExternalLinkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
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

export default function DropClient({ initialDrops }: { initialDrops: DropItem[] }) {
  const [drops, setDrops] = useState<DropItem[]>(initialDrops)
  const [text, setText] = useState('')
  const [burnAfterRead, setBurnAfterRead] = useState(false)
  const [expiryOption, setExpiryOption] = useState<ExpiryOption>('keep')
  const [kindFilter, setKindFilter] = useState<'all' | DropKind>('all')
  const [query, setQuery] = useState('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const expiresHours = expiryOption === 'keep' ? null : Number(expiryOption)

  const refreshDrops = async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      const res = await fetch(`/api/capx/drops?limit=60&_t=${Date.now()}`, {
        cache: 'no-store',
      })
      if (!res.ok) return
      const data = await res.json()
      if (Array.isArray(data.drops)) setDrops(data.drops)
    } finally {
      if (manual) setRefreshing(false)
    }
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
        toast.error(created.error || 'Drop failed')
        return
      }
      setDrops((prev) => [created, ...prev])
      if (!overrideText) setText('')
      toast.success('Dropped!')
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
        toast.error(created.error || 'File upload failed')
        return
      }
      setDrops((prev) => [created, ...prev])
      toast.success(`Dropped ${file.name}`)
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
  }, [burnAfterRead, expiryOption, busy])

  const copyDrop = async (item: DropItem) => {
    if (item.content_text) {
      await navigator.clipboard.writeText(item.content_text)
      toast.success('Copied to clipboard')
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
        toast.success('Copied image to clipboard')
        if (item.burn_after_read) {
          setDrops((prev) => prev.filter((d) => d.id !== item.id))
        }
      } catch {
        toast.error('Copy image failed (browser permission or unsupported)')
      }
    }
  }

  const deleteDrop = async (id: string) => {
    setDeletingId(id)
    try {
      const res = await fetch(`/api/capx/drops/${id}`, { method: 'DELETE' })
      if (res.ok) {
        setDrops((prev) => prev.filter((d) => d.id !== id))
        setDeleteTargetId(null)
        toast.success('Deleted')
      } else {
        toast.error('Failed to delete drop')
      }
    } finally {
      setDeletingId(null)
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
    <div className="flex flex-col gap-5 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="m-0 text-2xl font-bold tracking-tight text-slate-50">
              CapX Drop
            </h2>
            <span className="rounded-md border border-indigo-400/35 bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-200">
              Alt+Shift+D / V
            </span>
          </div>
          <p className="m-0 text-sm text-slate-400">
            Sync links, text, code, images &amp; files across Windows, Mac, and Phone in 1 click.
          </p>
        </div>

        <GlassButton
          type="button"
          size="md"
          material="clear"
          icon={<RefreshIcon />}
          iconPosition="start"
          disabled={refreshing}
          onClick={() => void refreshDrops(true)}
        >
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </GlassButton>
      </div>

      <div
        className={`rounded-2xl border bg-white/[0.03] p-4 transition-colors ${
          dragging ? 'border-emerald-400/70 ring-2 ring-emerald-400/50' : 'border-white/10'
        }`}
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
          className="min-h-[76px] w-full resize-y border-0 bg-transparent text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none"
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

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
          <div className="flex flex-wrap items-center gap-2">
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
            <GlassButton
              type="button"
              size="md"
              material="clear"
              icon={<PaperclipIcon />}
              iconPosition="start"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              Attach File
            </GlassButton>

            <GlassTabs<ExpiryOption>
              aria-label="Expiration"
              size="md"
              value={expiryOption}
              onValueChange={setExpiryOption}
              options={[
                { value: '1', label: '1h' },
                { value: '24', label: '24h' },
                { value: 'keep', label: 'Keep' },
              ]}
            />

            <div className="flex h-10 items-center px-2">
              <Switch
                size="sm"
                checked={burnAfterRead}
                onChange={setBurnAfterRead}
                label="Burn after read"
                color="#f59e0b"
              />
            </div>
          </div>

          <GlassButton
            type="button"
            size="md"
            material="tinted"
            className="bg-emerald-600 !text-white"
            icon={<SendIcon />}
            disabled={busy || !text.trim()}
            onClick={() => void submitText()}
          >
            {busy ? 'Dropping…' : 'Drop Now'}
          </GlassButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <GlassTabs<'all' | DropKind>
          aria-label="Filter drops by kind"
          size="md"
          value={kindFilter}
          onValueChange={setKindFilter}
          options={[
            { value: 'all', label: `All (${counts.all})` },
            { value: 'link', label: `Links (${counts.link})` },
            { value: 'text', label: `Text (${counts.text})` },
            { value: 'image', label: `Images (${counts.image})` },
            { value: 'file', label: `Files (${counts.file})` },
          ]}
        />

        <GlassInput
          size="md"
          material="clear"
          type="search"
          className="w-full sm:w-72"
          start={<SearchIcon />}
          placeholder="Search drops, devices, filenames..."
          clearLabel="Clear search"
          value={query}
          onValueChange={setQuery}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-12 text-center text-sm text-slate-400">
          No drops yet. Press <strong className="text-slate-200">Alt+Shift+D</strong> on Windows/Mac or paste here to send across devices.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => {
            const ekind = effectiveKind(item)

            return (
              <article
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-white/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${KIND_BADGE_STYLES[ekind]}`}
                    >
                      {ekind}
                    </span>
                    <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-xs text-slate-300">
                      {item.device_name}
                    </span>
                    {item.burn_after_read && (
                      <span className="rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                        Burn
                      </span>
                    )}
                  </div>
                  <span className="whitespace-nowrap text-xs text-slate-500">
                    {formatAgo(item.created_at)}
                  </span>
                </div>

                {ekind === 'link' && item.content_text && (
                  <div className="rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5">
                    <a
                      href={item.content_text.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="line-clamp-2 break-all text-sm text-sky-300 hover:underline"
                    >
                      {item.content_text.trim()}
                    </a>
                  </div>
                )}

                {ekind === 'text' && item.content_text && (
                  <div className="rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5">
                    <pre className="m-0 line-clamp-4 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-slate-200">
                      {item.content_text}
                    </pre>
                  </div>
                )}

                {ekind === 'image' && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/capx/drops/${item.id}/file`}
                    alt={item.file_name || 'Dropped image'}
                    className="max-h-44 w-full rounded-xl border border-white/10 bg-black/40 object-cover"
                    loading="lazy"
                  />
                )}

                {ekind === 'file' && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5">
                    <span className="break-all text-sm font-semibold text-slate-100">
                      {item.file_name || 'file'}
                    </span>
                    <span className="whitespace-nowrap text-xs text-slate-400">
                      {formatBytes(item.size_bytes)}
                    </span>
                  </div>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                  <div className="flex min-w-0 items-center gap-2">
                    {(item.content_text || ekind === 'image') && (
                      <GlassButton
                        type="button"
                        size="sm"
                        material="tinted"
                        className="bg-indigo-600 !text-white"
                        icon={<CopyIcon />}
                        iconPosition="start"
                        onClick={() => void copyDrop(item)}
                      >
                        Copy
                      </GlassButton>
                    )}

                    {ekind === 'link' && item.content_text && (
                      <GlassButton
                        asChild
                        size="sm"
                        material="clear"
                        icon={<ExternalLinkIcon />}
                        iconPosition="start"
                      >
                        <a
                          href={item.content_text.trim()}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open
                        </a>
                      </GlassButton>
                    )}

                    {(ekind === 'file' || ekind === 'image') && (
                      <GlassButton
                        asChild
                        size="sm"
                        material="tinted"
                        className="bg-emerald-600 !text-white"
                        icon={<DownloadIcon />}
                        iconPosition="start"
                      >
                        <a
                          href={`/api/capx/drops/${item.id}/file?download=1${item.burn_after_read ? '&consume=1' : ''}`}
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
                      </GlassButton>
                    )}
                  </div>

                  <GlassDialog
                    alert
                    open={deleteTargetId === item.id}
                    onOpenChange={(open) => setDeleteTargetId(open ? item.id : null)}
                  >
                    <GlassDialogTrigger asChild>
                      <GlassButton
                        type="button"
                        size="sm"
                        material="clear"
                        className="w-8 shrink-0 !px-0 text-rose-400"
                        aria-label="Delete drop"
                        icon={<TrashIcon />}
                      />
                    </GlassDialogTrigger>
                    <GlassDialogContent>
                      <GlassDialogTitle>
                        {item.file_name ? `Delete “${item.file_name}”?` : 'Delete this drop?'}
                      </GlassDialogTitle>
                      <GlassDialogDescription>
                        This permanently removes the drop from all your devices.
                      </GlassDialogDescription>
                      <GlassDialogFooter>
                        <GlassDialogClose disabled={deletingId === item.id}>
                          Cancel
                        </GlassDialogClose>
                        <GlassDialogClose
                          variant="solid"
                          disabled={deletingId === item.id}
                          onClick={(e) => {
                            e.preventDefault()
                            void deleteDrop(item.id)
                          }}
                        >
                          {deletingId === item.id ? 'Deleting…' : 'Delete'}
                        </GlassDialogClose>
                      </GlassDialogFooter>
                    </GlassDialogContent>
                  </GlassDialog>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
