import { useEffect, useState } from 'react'
import { ipc } from '../ipc'
import { hashColor, resolveIssuerDomain } from '../utils/issuerLogo'

export function Avatar({ hint, label }: { hint: string; label: string }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let domain = resolveIssuerDomain(hint)
    if (!domain && hint.includes('.')) {
      try {
        domain = new URL(hint.startsWith('http') ? hint : `https://${hint}`).hostname
      } catch {
        domain = null
      }
    }
    if (!domain) domain = resolveIssuerDomain(label)
    if (!domain) {
      setDataUrl(null)
      return
    }
    ipc
      .fetchFaviconDataUrl(domain)
      .then((res) => {
        if (!cancelled) setDataUrl(res)
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [hint, label])

  if (!dataUrl) {
    return (
      <div className="issuer-badge" style={{ background: hashColor(label || hint) }}>
        {(label || hint || '??').slice(0, 2).toUpperCase()}
      </div>
    )
  }

  return (
    <div
      className="issuer-badge"
      style={{ background: 'rgba(255,255,255,0.92)', padding: 5, overflow: 'hidden' }}
    >
      <img
        src={dataUrl}
        alt={label}
        style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: 6 }}
      />
    </div>
  )
}
