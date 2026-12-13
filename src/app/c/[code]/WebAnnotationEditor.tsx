'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import styles from './ScreenshotViewer.module.css'

type WebTool =
  | 'select'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'pen'
  | 'highlight'
  | 'mosaic'
  | 'step'
  | 'text'

interface Point {
  x: number
  y: number
}

interface WebAnnotation {
  tool: Exclude<WebTool, 'select'>
  color: string
  width: number
  start?: Point
  end?: Point
  points?: Point[]
  number?: number
  text?: string
}

interface WebAnnotationEditorProps {
  code: string
  rawUrl: string
  onSaved: () => void
  onCancel: () => void
}

const COLORS = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#ffffff', '#0f172a']

export default function WebAnnotationEditor({
  code,
  rawUrl,
  onSaved,
  onCancel,
}: WebAnnotationEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const baseImageRef = useRef<HTMLImageElement | null>(null)

  const [tool, setTool] = useState<WebTool>('arrow')
  const [color, setColor] = useState('#ef4444')
  const [strokeWidth, setStrokeWidth] = useState(3)
  const [annotations, setAnnotations] = useState<WebAnnotation[]>([])
  const [redoStack, setRedoStack] = useState<WebAnnotation[]>([])
  const [draft, setDraft] = useState<WebAnnotation | null>(null)
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)
  const [dragLast, setDragLast] = useState<Point | null>(null)

  const [pendingText, setPendingText] = useState<{
    canvasPt: Point
    cssLeft: number
    cssTop: number
    value: string
  } | null>(null)

  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  const redraw = useCallback(
    (items: WebAnnotation[], activeDraft: WebAnnotation | null, selIdx: number | null) => {
      const canvas = canvasRef.current
      const img = baseImageRef.current
      if (!canvas || !img) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0)

      const all = activeDraft ? [...items, activeDraft] : items
      all.forEach((ann, idx) => {
        drawWebAnnotation(ctx, ann)
        if (selIdx !== null && idx === selIdx && !activeDraft) {
          const b = getBoundingBox(ann)
          ctx.save()
          ctx.strokeStyle = '#60a5fa'
          ctx.lineWidth = 2
          ctx.setLineDash([6, 4])
          ctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12)
          ctx.restore()
        }
      })
    },
    []
  )

  useEffect(() => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      baseImageRef.current = img
      const canvas = canvasRef.current
      if (canvas) {
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        setReady(true)
        redraw([], null, null)
      }
    }
    img.onerror = () => setErrorMsg('Failed to load image for editing')
    img.src = rawUrl
  }, [rawUrl, redraw])

  useEffect(() => {
    if (ready) redraw(annotations, draft, selectedIdx)
  }, [annotations, draft, selectedIdx, ready, redraw])

  const deleteSelected = useCallback(() => {
    if (selectedIdx === null) return
    setAnnotations((prev) => prev.filter((_, i) => i !== selectedIdx))
    setSelectedIdx(null)
    setRedoStack([])
  }, [selectedIdx])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pendingText) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdx !== null) {
        e.preventDefault()
        deleteSelected()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pendingText, selectedIdx, deleteSelected])

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ready) return
    const p = getCanvasPoint(e)

    if (tool === 'select') {
      const hitIdx = findTopAnnotationAt(annotations, p)
      setSelectedIdx(hitIdx)
      if (hitIdx !== null) {
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragLast(p)
      }
      return
    }

    setSelectedIdx(null)

    if (tool === 'step') {
      const nextNum =
        annotations.filter((a) => a.tool === 'step').reduce((m, a) => Math.max(m, a.number ?? 0), 0) +
        1
      setAnnotations((prev) => [
        ...prev,
        { tool: 'step', color, width: strokeWidth, start: p, number: nextNum },
      ])
      setRedoStack([])
      return
    }

    if (tool === 'text') {
      const rect = canvasRef.current!.getBoundingClientRect()
      setPendingText({
        canvasPt: p,
        cssLeft: Math.min(Math.max(8, e.clientX - rect.left), Math.max(8, rect.width - 280)),
        cssTop: Math.min(Math.max(8, e.clientY - rect.top), Math.max(8, rect.height - 52)),
        value: '',
      })
      return
    }

    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'pen') {
      setDraft({ tool: 'pen', color, width: strokeWidth, points: [p] })
    } else {
      setDraft({ tool, color, width: strokeWidth, start: p, end: p })
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = getCanvasPoint(e)
    if (tool === 'select' && selectedIdx !== null && dragLast) {
      const dx = p.x - dragLast.x
      const dy = p.y - dragLast.y
      setAnnotations((prev) =>
        prev.map((a, idx) => (idx === selectedIdx ? translateAnnotation(a, dx, dy) : a))
      )
      setDragLast(p)
      return
    }

    if (!draft) return
    if (draft.tool === 'pen') {
      setDraft({ ...draft, points: [...(draft.points ?? []), p] })
    } else {
      setDraft({ ...draft, end: p })
    }
  }

  const handlePointerUp = () => {
    if (tool === 'select') {
      setDragLast(null)
      return
    }
    if (!draft) return
    setAnnotations((prev) => [...prev, draft])
    setRedoStack([])
    setDraft(null)
  }

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool !== 'select') return
    e.preventDefault()
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    const p = {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    }
    const hitIdx = findTopAnnotationAt(annotations, p)
    if (hitIdx !== null) {
      setAnnotations((prev) => prev.filter((_, i) => i !== hitIdx))
      setSelectedIdx(null)
    }
  }

  const commitPendingText = () => {
    if (!pendingText) return
    const txt = pendingText.value.trim()
    if (txt) {
      setAnnotations((prev) => [
        ...prev,
        { tool: 'text', color, width: strokeWidth, start: pendingText.canvasPt, text: txt },
      ])
      setRedoStack([])
    }
    setPendingText(null)
  }

  const handleUndo = () => {
    setSelectedIdx(null)
    setAnnotations((prev) => {
      if (prev.length === 0) return prev
      const last = prev[prev.length - 1]
      setRedoStack((r) => [...r, last])
      return prev.slice(0, -1)
    })
  }

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev
      const last = prev[prev.length - 1]
      setAnnotations((a) => [...a, last])
      return prev.slice(0, -1)
    })
  }

  const handleSave = async () => {
    const canvas = canvasRef.current
    if (!canvas) return
    setSaving(true)
    setErrorMsg(null)
    try {
      // Redraw without selection dashed box before exporting
      redraw(annotations, null, null)
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/webp', 0.92)
      )
      if (!blob) throw new Error('Failed to export canvas')

      const form = new FormData()
      form.append('file', blob, `capx-${code}.webp`)
      form.append('width', String(canvas.width))
      form.append('height', String(canvas.height))

      const resp = await fetch(`/api/capx/screenshots/by-code/${code}`, {
        method: 'POST',
        body: form,
      })
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}))
        throw new Error(data.error || `Save failed (${resp.status})`)
      }
      onSaved()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const toolItems: { id: WebTool; label: string }[] = [
    { id: 'select', label: 'Select' },
    { id: 'arrow', label: 'Arrow' },
    { id: 'rect', label: 'Rect' },
    { id: 'circle', label: 'Circle' },
    { id: 'pen', label: 'Pen' },
    { id: 'highlight', label: 'Highlight' },
    { id: 'mosaic', label: 'Mosaic' },
    { id: 'step', label: 'Step' },
    { id: 'text', label: 'Text' },
  ]

  return (
    <div className={styles.editorShell}>
      <div className={styles.editorToolbar}>
        {toolItems.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTool(t.id)}
            className={`${styles.toolBtn} ${tool === t.id ? styles.toolBtnActive : ''}`}
          >
            <ToolSvgIcon kind={t.id} />
            <span>{t.label}</span>
          </button>
        ))}

        <span className={styles.dockDivider} />

        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Color ${c}`}
            onClick={() => setColor(c)}
            className={styles.colorDot}
            style={{
              backgroundColor: c,
              outline: color === c ? '2px solid #ffffff' : '1px solid #64748b',
            }}
          />
        ))}

        <span className={styles.dockDivider} />

        {[
          { w: 2, label: 'S' },
          { w: 4, label: 'M' },
          { w: 7, label: 'L' },
        ].map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => setStrokeWidth(s.w)}
            className={`${styles.toolBtn} ${strokeWidth === s.w ? styles.toolBtnActive : ''}`}
          >
            {s.label}
          </button>
        ))}

        <span className={styles.dockDivider} />

        {selectedIdx !== null ? (
          <button type="button" onClick={deleteSelected} className={styles.toolBtn}>
            Delete
          </button>
        ) : null}
        <button type="button" onClick={handleUndo} className={styles.toolBtn}>
          Undo
        </button>
        <button type="button" onClick={handleRedo} className={styles.toolBtn}>
          Redo
        </button>

        <span className={styles.dockDivider} />

        <button type="button" onClick={onCancel} className={styles.btn}>
          Cancel
        </button>
        <button
          type="button"
          disabled={saving || !ready}
          onClick={handleSave}
          className={`${styles.btn} ${styles.btnPrimary}`}
        >
          {saving ? 'Saving...' : 'Save to Same Link'}
        </button>
      </div>

      {errorMsg ? <div className={styles.errorBanner}>{errorMsg}</div> : null}

      <div className={styles.stage}>
        <div className={styles.frame}>
          <div className={styles.canvasWrap}>
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onContextMenu={handleContextMenu}
              style={{ cursor: tool === 'select' ? 'move' : 'crosshair' }}
              className={styles.editorCanvas}
            />

            {pendingText ? (
              <div
                className={styles.inlineTextBox}
                style={{ left: pendingText.cssLeft, top: pendingText.cssTop }}
              >
                <input
                  autoFocus
                  type="text"
                  placeholder="Type text..."
                  value={pendingText.value}
                  onChange={(e) => setPendingText({ ...pendingText, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      commitPendingText()
                    } else if (e.key === 'Escape') {
                      setPendingText(null)
                    }
                  }}
                  className={styles.inlineTextInput}
                />
                <button
                  type="button"
                  onClick={commitPendingText}
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  style={{ height: 30, padding: '0 10px' }}
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => setPendingText(null)}
                  className={styles.btn}
                  style={{ height: 30, padding: '0 8px' }}
                >
                  ✕
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

function ToolSvgIcon({ kind }: { kind: WebTool }) {
  const props = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  switch (kind) {
    case 'select':
      return (
        <svg {...props}>
          <path d="M4 4l7 16 2.5-6.5L20 11z" />
        </svg>
      )
    case 'arrow':
      return (
        <svg {...props}>
          <path d="M5 19L19 5M11 5h8v8" />
        </svg>
      )
    case 'rect':
      return (
        <svg {...props}>
          <rect x="4" y="5" width="16" height="14" rx="2" />
        </svg>
      )
    case 'circle':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8" />
        </svg>
      )
    case 'pen':
      return (
        <svg {...props}>
          <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      )
    case 'highlight':
      return (
        <svg {...props}>
          <path d="m9 11-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
        </svg>
      )
    case 'mosaic':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
        </svg>
      )
    case 'step':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v8m-2-6 2-2" />
        </svg>
      )
    case 'text':
      return (
        <svg {...props}>
          <path d="M4 7V4h16v3M9 20h6M12 4v16" />
        </svg>
      )
  }
}

function getBoundingBox(ann: WebAnnotation): { x: number; y: number; w: number; h: number } {
  if (ann.tool === 'pen' && ann.points && ann.points.length > 0) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const p of ann.points) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }
  if (ann.tool === 'step' && ann.start) {
    return { x: ann.start.x - 14, y: ann.start.y - 14, w: 28, h: 28 }
  }
  if (ann.tool === 'text' && ann.start) {
    const approxW = Math.max(40, (ann.text?.length ?? 1) * 14)
    return { x: ann.start.x, y: ann.start.y - 22, w: approxW, h: 28 }
  }
  if (ann.start && ann.end) {
    return {
      x: Math.min(ann.start.x, ann.end.x),
      y: Math.min(ann.start.y, ann.end.y),
      w: Math.abs(ann.end.x - ann.start.x),
      h: Math.abs(ann.end.y - ann.start.y),
    }
  }
  return { x: 0, y: 0, w: 0, h: 0 }
}

function findTopAnnotationAt(items: WebAnnotation[], p: Point): number | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const b = getBoundingBox(items[i])
    if (p.x >= b.x - 10 && p.x <= b.x + b.w + 10 && p.y >= b.y - 10 && p.y <= b.y + b.h + 10) {
      return i
    }
  }
  return null
}

function translateAnnotation(ann: WebAnnotation, dx: number, dy: number): WebAnnotation {
  return {
    ...ann,
    start: ann.start ? { x: ann.start.x + dx, y: ann.start.y + dy } : undefined,
    end: ann.end ? { x: ann.end.x + dx, y: ann.end.y + dy } : undefined,
    points: ann.points ? ann.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) : undefined,
  }
}

function drawWebAnnotation(ctx: CanvasRenderingContext2D, ann: WebAnnotation) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (ann.tool === 'arrow' && ann.start && ann.end) {
    const dx = ann.end.x - ann.start.x
    const dy = ann.end.y - ann.start.y
    const len = Math.hypot(dx, dy)
    if (len >= 4) {
      const ux = dx / len
      const uy = dy / len
      const nx = -uy
      const ny = ux
      const headLen = Math.max(4, Math.min(ann.width * 5.2, len * 0.45))
      const neck = { x: ann.end.x - ux * headLen, y: ann.end.y - uy * headLen }
      const tailHalf = Math.max(1.5, ann.width * 0.45)
      const neckHalf = Math.max(4.5, ann.width * 1.45)
      const headHalf = Math.max(11, ann.width * 3.4)

      ctx.beginPath()
      ctx.moveTo(ann.start.x + nx * tailHalf, ann.start.y + ny * tailHalf)
      ctx.lineTo(neck.x + nx * neckHalf, neck.y + ny * neckHalf)
      ctx.lineTo(neck.x + nx * headHalf, neck.y + ny * headHalf)
      ctx.lineTo(ann.end.x, ann.end.y)
      ctx.lineTo(neck.x - nx * headHalf, neck.y - ny * headHalf)
      ctx.lineTo(neck.x - nx * neckHalf, neck.y - ny * neckHalf)
      ctx.lineTo(ann.start.x - nx * tailHalf, ann.start.y - ny * tailHalf)
      ctx.closePath()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 3
      ctx.stroke()
      ctx.fillStyle = ann.color
      ctx.fill()
    }
  } else if (ann.tool === 'rect' && ann.start && ann.end) {
    const x = Math.min(ann.start.x, ann.end.x)
    const y = Math.min(ann.start.y, ann.end.y)
    const w = Math.abs(ann.end.x - ann.start.x)
    const h = Math.abs(ann.end.y - ann.start.y)
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = ann.width + 2.5
    ctx.strokeRect(x, y, w, h)
    ctx.strokeStyle = ann.color
    ctx.lineWidth = ann.width
    ctx.strokeRect(x, y, w, h)
  } else if (ann.tool === 'circle' && ann.start && ann.end) {
    const cx = (ann.start.x + ann.end.x) / 2
    const cy = (ann.start.y + ann.end.y) / 2
    const r = Math.min(Math.abs(ann.end.x - ann.start.x), Math.abs(ann.end.y - ann.start.y)) / 2
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = ann.width + 2.5
    ctx.stroke()
    ctx.strokeStyle = ann.color
    ctx.lineWidth = ann.width
    ctx.stroke()
  } else if (ann.tool === 'pen' && ann.points && ann.points.length > 1) {
    ctx.beginPath()
    ctx.moveTo(ann.points[0].x, ann.points[0].y)
    for (let i = 1; i < ann.points.length; i++) {
      ctx.lineTo(ann.points[i].x, ann.points[i].y)
    }
    ctx.strokeStyle = ann.color
    ctx.lineWidth = ann.width
    ctx.stroke()
  } else if (ann.tool === 'highlight' && ann.start && ann.end) {
    const x = Math.min(ann.start.x, ann.end.x)
    const y = Math.min(ann.start.y, ann.end.y)
    const w = Math.abs(ann.end.x - ann.start.x)
    const h = Math.abs(ann.end.y - ann.start.y)
    ctx.globalAlpha = 0.35
    ctx.fillStyle = ann.color
    ctx.fillRect(x, y, w, h)
  } else if (ann.tool === 'mosaic' && ann.start && ann.end) {
    const x = Math.max(0, Math.floor(Math.min(ann.start.x, ann.end.x)))
    const y = Math.max(0, Math.floor(Math.min(ann.start.y, ann.end.y)))
    const w = Math.max(1, Math.floor(Math.abs(ann.end.x - ann.start.x)))
    const h = Math.max(1, Math.floor(Math.abs(ann.end.y - ann.start.y)))
    const block = 12
    const imgData = ctx.getImageData(x, y, w, h)
    for (let by = 0; by < h; by += block) {
      for (let bx = 0; bx < w; bx += block) {
        const px = Math.min(bx + Math.floor(block / 2), w - 1)
        const py = Math.min(by + Math.floor(block / 2), h - 1)
        const idx = (py * w + px) * 4
        ctx.fillStyle = `rgb(${imgData.data[idx]}, ${imgData.data[idx + 1]}, ${imgData.data[idx + 2]})`
        ctx.fillRect(x + bx, y + by, Math.min(block, w - bx), Math.min(block, h - by))
      }
    }
  } else if (ann.tool === 'step' && ann.start) {
    ctx.beginPath()
    ctx.arc(ann.start.x, ann.start.y, 14, 0, Math.PI * 2)
    ctx.fillStyle = ann.color
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 14px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(ann.number ?? 1), ann.start.x, ann.start.y + 1)
  } else if (ann.tool === 'text' && ann.start && ann.text) {
    ctx.font = 'bold 22px sans-serif'
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 4
    ctx.strokeText(ann.text, ann.start.x, ann.start.y)
    ctx.fillStyle = ann.color
    ctx.fillText(ann.text, ann.start.x, ann.start.y)
  }

  ctx.restore()
}
