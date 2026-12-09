import { useCallback, useState } from 'react'

export interface ToastMsg {
  id: number
  kind: 'info' | 'success' | 'error'
  text: string
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastMsg[]>([])

  const push = useCallback((kind: ToastMsg['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3200)
  }, [])

  return {
    toasts,
    info: (t: string) => push('info', t),
    success: (t: string) => push('success', t),
    error: (t: string) => push('error', t),
  }
}

export function ToastStack({ toasts }: { toasts: ToastMsg[] }) {
  if (toasts.length === 0) return null
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast-item ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}
