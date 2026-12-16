'use client'

import { useEffect, useState } from 'react'
import WebAnnotationEditor from './WebAnnotationEditor'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassButtonGroupText,
} from '@/components/liquid-glass'
import styles from './ScreenshotViewer.module.css'

interface ScreenshotViewerClientProps {
  code: string
  projectName: string
  fileName: string
  mimeType?: string
  width: number | null
  height: number | null
  sizeBytes: number
  note: string | null
  createdAt: string
  hasBaseImage: boolean
  initialAnnotations: unknown[]
}

type BackdropMode = 'dark' | 'light' | 'grid'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export default function ScreenshotViewerClient({
  code,
  projectName,
  fileName,
  mimeType = 'image/webp',
  width,
  height,
  sizeBytes,
  note,
  createdAt,
  hasBaseImage,
  initialAnnotations,
}: ScreenshotViewerClientProps) {
  const [fitMode, setFitMode] = useState<'fit' | 'actual'>('fit')
  const [zoomScale, setZoomScale] = useState(1)
  const [backdrop, setBackdrop] = useState<BackdropMode>('dark')
  const [copiedState, setCopiedState] = useState<'idle' | 'link' | 'md' | 'image'>('idle')
  const [editing, setEditing] = useState(false)
  const [cacheBust, setCacheBust] = useState(0)

  const rawUrl = cacheBust > 0 ? `/c/${code}/raw?v=${cacheBust}` : `/c/${code}/raw`
  const baseRawUrl = hasBaseImage
    ? `/c/${code}/raw?base=1${cacheBust > 0 ? `&v=${cacheBust}` : ''}`
    : rawUrl
  const openInCapxHref =
    typeof window !== 'undefined'
      ? `capx://open?code=${encodeURIComponent(code)}&raw=${encodeURIComponent(`${window.location.origin}/c/${code}/raw`)}`
      : `capx://open?code=${encodeURIComponent(code)}`

  const flashCopied = (kind: 'link' | 'md' | 'image') => {
    setCopiedState(kind)
    setTimeout(() => setCopiedState('idle'), 1800)
  }

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(window.location.href)
    flashCopied('link')
  }

  const handleCopyMarkdown = async () => {
    const fullRaw = `${window.location.origin}${rawUrl}`
    const alt = note || fileName || 'Screenshot'
    await navigator.clipboard.writeText(`![${alt}](${fullRaw})`)
    flashCopied('md')
  }

  const handleCopyImage = async () => {
    try {
      const resp = await fetch(rawUrl)
      const blob = await resp.blob()
      // Convert to PNG via canvas if browser clipboard doesn't accept WebP directly
      if (blob.type === 'image/png') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      } else {
        const bitmap = await createImageBitmap(blob)
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const ctx = canvas.getContext('2d')
        ctx?.drawImage(bitmap, 0, 0)
        const pngBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png')
        )
        if (pngBlob) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
        }
      }
      flashCopied('image')
    } catch {
      await handleCopyLink()
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F') {
        setFitMode('fit')
        setZoomScale(1)
      } else if (e.key === '1') {
        setFitMode('actual')
        setZoomScale(1)
      } else if (e.key === 'c' && !e.ctrlKey && !e.metaKey) {
        void handleCopyLink()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const stageClass =
    backdrop === 'light'
      ? styles.stageLight
      : backdrop === 'grid'
        ? styles.stageGrid
        : styles.stageDark

  const formattedDate = new Date(createdAt).toLocaleString()

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.metaGroup}>
          <a href="https://github.com/tanmle/capx" target="_blank" rel="noreferrer" className={styles.brand}>
            <span className={styles.brandDot} />
            <span>CapX</span>
          </a>

          <span className={styles.projectPill}>{projectName}</span>

          <span className={styles.stats}>
            {width && height ? `${width} × ${height} • ` : ''}
            {formatBytes(sizeBytes)} • {formattedDate}
          </span>

          {note ? <span className={styles.note}>{note}</span> : null}
        </div>

        <div className={styles.actions}>
          <GlassButton
            type="button"
            size="sm"
            material={editing ? 'tinted' : 'clear'}
            className={editing ? 'bg-indigo-600 !text-white' : undefined}
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? 'Close Editor' : 'Edit'}
          </GlassButton>
          <GlassButton asChild size="sm" material="clear">
            <a href={openInCapxHref}>
              Open in CapX
            </a>
          </GlassButton>
          <GlassButtonGroup aria-label="Copy actions" size="sm" material="clear">
            <GlassButtonGroupItem onClick={handleCopyLink}>
              {copiedState === 'link' ? 'Copied Link' : 'Copy Link'}
            </GlassButtonGroupItem>
            <GlassButtonGroupItem onClick={handleCopyMarkdown}>
              {copiedState === 'md' ? 'Copied MD' : 'Copy MD'}
            </GlassButtonGroupItem>
            <GlassButtonGroupItem onClick={handleCopyImage}>
              {copiedState === 'image' ? 'Copied Image' : 'Copy Image'}
            </GlassButtonGroupItem>
          </GlassButtonGroup>
          <GlassButton asChild size="sm" material="clear">
            <a href={rawUrl} target="_blank" rel="noreferrer">
              Raw
            </a>
          </GlassButton>
          <GlassButton asChild size="sm" material="tinted" className="bg-emerald-600 !text-white">
            <a href={rawUrl} download={fileName}>
              Download
            </a>
          </GlassButton>
        </div>
      </header>

      {editing ? (
        <WebAnnotationEditor
          code={code}
          rawUrl={baseRawUrl}
          initialCapxAnnotations={initialAnnotations}
          onSaved={() => {
            setCacheBust(Date.now())
            setEditing(false)
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <main className={`${styles.stage} ${stageClass}`}>
        <div className={styles.frame}>
          {mimeType.startsWith('video/') ? (
            <video
              src={rawUrl}
              controls
              autoPlay
              loop
              muted
              playsInline
              className={styles.imageFit}
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={rawUrl}
              alt={note ?? fileName}
              onClick={() => {
                setFitMode((m) => (m === 'fit' ? 'actual' : 'fit'))
                setZoomScale(1)
              }}
              style={
                fitMode === 'actual' && zoomScale !== 1
                  ? { transform: `scale(${zoomScale})`, transformOrigin: 'center center' }
                  : undefined
              }
              className={fitMode === 'fit' ? styles.imageFit : styles.imageActual}
            />
          )}
        </div>
      </main>

      <div className="fixed bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/75 px-2.5 py-2 backdrop-blur-xl shadow-2xl">
        <GlassButtonGroup aria-label="Zoom controls" size="sm" material="clear">
          <GlassButtonGroupItem
            aria-pressed={fitMode === 'fit'}
            className={fitMode === 'fit' ? 'bg-indigo-600 !text-white' : undefined}
            onClick={() => {
              setFitMode('fit')
              setZoomScale(1)
            }}
          >
            Fit
          </GlassButtonGroupItem>
          <GlassButtonGroupItem
            aria-pressed={fitMode === 'actual' && zoomScale === 1}
            className={fitMode === 'actual' && zoomScale === 1 ? 'bg-indigo-600 !text-white' : undefined}
            onClick={() => {
              setFitMode('actual')
              setZoomScale(1)
            }}
          >
            100%
          </GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem
            aria-label="Zoom out"
            onClick={() => {
              setFitMode('actual')
              setZoomScale((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))
            }}
          >
            −
          </GlassButtonGroupItem>
          <GlassButtonGroupText className="min-w-[44px] tabular-nums">
            {fitMode === 'fit' ? 'Fit' : `${Math.round(zoomScale * 100)}%`}
          </GlassButtonGroupText>
          <GlassButtonGroupItem
            aria-label="Zoom in"
            onClick={() => {
              setFitMode('actual')
              setZoomScale((z) => Math.min(3, +(z + 0.25).toFixed(2)))
            }}
          >
            +
          </GlassButtonGroupItem>
        </GlassButtonGroup>

        <GlassButtonGroup aria-label="Stage backdrop" size="sm" material="clear">
          {(['dark', 'light', 'grid'] as const).map((mode) => (
            <GlassButtonGroupItem
              key={mode}
              aria-pressed={backdrop === mode}
              className={backdrop === mode ? 'bg-indigo-600 !text-white' : undefined}
              onClick={() => setBackdrop(mode)}
            >
              {mode[0].toUpperCase() + mode.slice(1)}
            </GlassButtonGroupItem>
          ))}
        </GlassButtonGroup>
      </div>
        </>
      )}
    </div>
  )
}
