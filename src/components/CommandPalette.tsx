'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

type CommandItem = {
  label: string
  hint: string
  href: string
  adminOnly?: boolean
}

const COMMANDS: CommandItem[] = [
  { label: 'Dashboard', hint: 'Overview & recent activity', href: '/', adminOnly: true },
  { label: 'Log Timesheet', hint: 'Monthly calendar & quick fill', href: '/add' },
  { label: 'Reports', hint: 'Worklog calendar & summaries', href: '/reports' },
  { label: 'Projects', hint: 'Rates, budgets & status', href: '/projects', adminOnly: true },
  { label: 'Payroll Overview', hint: 'Unbilled hours & run history', href: '/payroll', adminOnly: true },
  { label: 'Run Payroll', hint: 'Select entries & pay via VietQR', href: '/payroll/run', adminOnly: true },
  { label: 'Invoices', hint: 'Generate PDF from Excel or timesheet', href: '/invoice', adminOnly: true },
  { label: 'CV Builder', hint: 'Edit & export multi-theme CVs', href: '/cv', adminOnly: true },
  { label: 'Team', hint: 'Members, rates & bank details', href: '/team', adminOnly: true },
  { label: 'Settings', hint: 'Profile & bank account', href: '/settings' },
]

export default function CommandPalette({ role }: { role: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const available = useMemo(
    () => COMMANDS.filter((c) => !c.adminOnly || role === 'admin'),
    [role]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return available
    return available.filter(
      (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
    )
  }, [available, query])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((prev) => !prev)
      } else if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    const onCustomOpen = () => setOpen(true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('open-command-palette', onCustomOpen)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('open-command-palette', onCustomOpen)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  if (!open) return null

  const go = (href: string) => {
    setOpen(false)
    router.push(href)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick navigation"
      onClick={() => setOpen(false)}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(2, 6, 23, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '14vh',
        paddingInline: '16px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '480px',
          background: 'var(--surface-container)',
          border: '1px solid rgba(148, 163, 184, 0.18)',
          borderRadius: '18px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(148, 163, 184, 0.1)' }}>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActiveIndex((i) => Math.max(i - 1, 0))
              } else if (e.key === 'Enter' && filtered[activeIndex]) {
                e.preventDefault()
                go(filtered[activeIndex].href)
              }
            }}
            placeholder="Jump to page... (Timesheet, Payroll, Invoice, CV...)"
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--on-surface)',
              fontSize: '0.95rem',
            }}
          />
        </div>
        <div style={{ maxHeight: '320px', overflowY: 'auto', padding: '8px' }}>
          {filtered.length === 0 ? (
            <p className="text-muted" style={{ padding: '16px', textAlign: 'center', fontSize: '0.85rem' }}>
              No matching pages
            </p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.href}
                type="button"
                onClick={() => go(item.href)}
                onMouseEnter={() => setActiveIndex(idx)}
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: idx === activeIndex ? 'rgba(129, 140, 248, 0.14)' : 'transparent',
                  color: idx === activeIndex ? 'var(--primary)' : 'var(--on-surface)',
                }}
              >
                <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>{item.label}</span>
                <span style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{item.hint}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
