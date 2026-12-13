'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import styles from './ScreenshotViewer.module.css'

type WebTool = 'arrow' | 'rect' | 'circle' | 'pen' | 'highlight' | 'mosaic' | 'step' | 'text'

interface Point {
  x: number
  y: number
}

interface WebAnnotation {
  tool: WebTool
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
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  const redraw = useCallback(
    (items: WebAnnotation[], activeDraft: WebAnnotation | null) => {
      const canvas = canvasRef.current
      const img = baseImageRef.current
      if (!canvas || !img) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0)

      const all = activeDraft ? [...items, activeDraft] : items
      for (const ann of all) {
        drawWebAnnotation(ctx, ann)
      }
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
        redraw([], null)
      }
    }
    img.onerror = () => setErrorMsg('Failed to load image for editing')
    img.src = rawUrl
  }, [rawUrl, redraw])

  useEffect(() => {
    if (ready) redraw(annotations, draft)
  }, [annotations, draft, ready, redraw])

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ready) return
    const p = getCanvasPoint(e)

    if (tool === 'step') {
      const nextNum =
        annotations.filter((a) => a.tool === 'step').reduce((m, a) => Math.max(m, a.number ?? 0), 0) +
        1
      setAnnotations((prev) => [...prev, { tool: 'step', color, width: strokeWidth, start: p, number: nextNum }])
      setRedoStack([])
      return
    }

    if (tool === 'text') {
      const txt = window.prompt('Enter text:')
      if (txt && txt.trim()) {
        setAnnotations((prev) => [
          ...prev,
          { tool: 'text', color, width: strokeWidth, start: p, text: txt.trim() },
        ])
        setRedoStack([])
      }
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
    if (!draft) return
    const p = getCanvasPoint(e)
    if (draft.tool === 'pen') {
      setDraft({ ...draft, points: [...(draft.points ?? []), p] })
    } else {
      setDraft({ ...draft, end: p })
    }
  }

  const handlePointerUp = () => {
    if (!draft) return
    setAnnotations((prev) => [...prev, draft])
    setRedoStack([])
    setDraft(null)
  }

  const handleUndo = () => {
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

  return (
    <div className={styles.editorShell}>
      <div className={styles.editorToolbar}>
        {(
          [
            { id: 'arrow', label: '↗ Arrow' },
            { id: 'rect', label: '□ Rect' },
            { id: 'circle', label: '○ Circle' },
            { id: 'pen', label: '✎ Pen' },
            { id: 'highlight', label: '🖍 Highlight' },
            { id: 'mosaic', label: '▦ Mosaic' },
            { id: 'step', label: '① Step' },
            { id: 'text', label: 'T Text' },
          ] as { id: WebTool; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTool(t.id)}
            className={`${styles.dockBtn} ${tool === t.id ? styles.dockBtnActive : ''}`}
          >
            {t.label}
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
            className={`${styles.dockBtn} ${strokeWidth === s.w ? styles.dockBtnActive : ''}`}
          >
            {s.label}
          </button>
        ))}

        <span className={styles.dockDivider} />

        <button type="button" onClick={handleUndo} className={styles.dockBtn}>
          Undo
        </button>
        <button type="button" onClick={handleRedo} className={styles.dockBtn}>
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
          {saving ? 'Saving...' : '💾 Save to Same Link'}
        </button>
      </div>

      {errorMsg ? <div className={styles.errorBanner}>{errorMsg}</div> : null}

      <div className={styles.stage}>
        <div className={styles.frame}>
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={styles.editorCanvas}
          />
        </div>
      </div>
    </div>
  )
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
