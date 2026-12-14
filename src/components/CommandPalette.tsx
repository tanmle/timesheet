'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import NProgress from 'nprogress'
import { toast } from 'sonner'
import { useVault } from './VaultContext'
import { generateTotp } from '@/utils/totp'
import { normalizeText, parseQuickPayInput } from '@/utils/quickPayParser'

type CommandItem = {
  id: string
  label: string
  hint: string
  kind: 'page' | 'totp' | 'credential'
  href?: string
  code?: string
  remaining?: number
  password?: string
  adminOnly?: boolean
}

const PAGE_COMMANDS: Omit<CommandItem, 'id' | 'kind'>[] = [
  { label: 'Dashboard', hint: 'Overview & recent activity', href: '/', adminOnly: true },
  { label: 'Log Timesheet', hint: 'Monthly calendar & quick fill', href: '/add' },
  { label: 'Credentials Vault', hint: 'Encrypted logins & passwords', href: '/credentials' },
  { label: '2FA Vault', hint: 'Encrypted TOTP authenticator', href: '/2fa' },
  { label: 'Reports', hint: 'Worklog calendar & summaries', href: '/reports' },
  { label: 'Projects', hint: 'Rates, budgets & status', href: '/projects', adminOnly: true },
  { label: 'Screenshots', hint: 'CapX captures, OCR search & links', href: '/screenshots' },
  { label: 'CapX Drop', hint: 'Cross-device clipboard, links & files', href: '/drop' },
  { label: 'Payroll Overview', hint: 'Unbilled hours & run history', href: '/payroll', adminOnly: true },
  { label: 'Run Payroll', hint: 'Select entries & pay via VietQR', href: '/payroll/run', adminOnly: true },
  { label: 'Bank & Cashflow', hint: 'VCB transactions & notification logs', href: '/transactions', adminOnly: true },
  { label: 'Bills & Payees', hint: 'Saved STK, VietQR bills & auto-paid', href: '/bills', adminOnly: true },
  { label: 'Affiliate Studio', hint: 'Convert Shopee & Lazada affiliate links', href: '/aff' },
  { label: 'API Reference', hint: 'Interactive OpenAPI / Swagger docs', href: '/api-docs', adminOnly: true },
  { label: 'Invoices', hint: 'Generate PDF from Excel or timesheet', href: '/invoice', adminOnly: true },
  { label: 'CV Builder', hint: 'Edit & export multi-theme CVs', href: '/cv', adminOnly: true },
  { label: 'Team', hint: 'Members, rates & bank details', href: '/team', adminOnly: true },
  { label: 'Settings', hint: 'Profile & bank account', href: '/settings' },
]

type PayeeCommand = {
  id: string
  alias: string
  bank_code: string
  account_number: string
}

export default function CommandPalette({
  role,
  payees = [],
}: {
  role: string
  payees?: PayeeCommand[]
}) {
  const router = useRouter()
  const { isUnlocked, entries, credentials, sharedCredentials, touchActivity } = useVault()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [totpItems, setTotpItems] = useState<CommandItem[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open || !isUnlocked || entries.length === 0) {
      setTotpItems([])
      return
    }
    let cancelled = false
    const update = async () => {
      const items = await Promise.all(
        entries.map(async (e) => {
          const snap = await generateTotp(e.secret, {
            digits: e.digits,
            period: e.period,
            algorithm: e.algorithm,
          })
          return {
            id: `totp-${e.id}`,
            kind: 'totp' as const,
            label: `${e.title || e.issuer}${e.accountLabel ? ` (${e.accountLabel})` : ''}`,
            hint: `Copy 2FA · ${snap.remainingSeconds}s`,
            code: snap.code,
            remaining: snap.remainingSeconds,
          }
        })
      )
      if (!cancelled) setTotpItems(items)
    }
    update()
    const id = setInterval(update, 1000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [open, isUnlocked, entries])

  const allItems = useMemo<CommandItem[]>(() => {
    const pages: CommandItem[] = PAGE_COMMANDS.filter((c) => !c.adminOnly || role === 'admin').map(
      (c) => ({ ...c, id: `page-${c.href}`, kind: 'page' })
    )
    const quickPayItems: CommandItem[] =
      role === 'admin'
        ? payees.map((p) => ({
            id: `payee-${p.id}`,
            kind: 'page' as const,
            label: `Quick Pay: ${p.alias}`,
            hint: `${p.bank_code} · ${p.account_number}`,
            href: `/bills?quickPay=${encodeURIComponent(p.id)}`,
          }))
        : []
    const creds: CommandItem[] = isUnlocked
      ? [...credentials, ...sharedCredentials].map((c) => ({
          id: `cred-${c.id}`,
          kind: 'credential',
          label: `${c.title}${c.username ? ` (${c.username})` : ''}`,
          hint: c.sharedBy ? `Copy password · Shared by ${c.sharedBy}` : 'Copy password',
          password: c.password,
        }))
      : []
    return [...totpItems, ...creds, ...quickPayItems, ...pages]
  }, [role, payees, totpItems, isUnlocked, credentials, sharedCredentials])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allItems

    const dynamicItems: CommandItem[] = []
    if (role === 'admin') {
      const parsed = parseQuickPayInput(query)
      if (parsed) {
        const fmtAmt = `${new Intl.NumberFormat('vi-VN').format(parsed.amountVND)} ₫`
        const noteParam = parsed.note
          ? `&note=${encodeURIComponent(parsed.note)}`
          : ''

        const matchedPayees = payees.filter((p) => {
          if (parsed.accountNumber) {
            return p.account_number.includes(parsed.accountNumber)
          }
          if (parsed.payeeQuery) {
            const normQuery = normalizeText(parsed.payeeQuery)
            return (
              normalizeText(p.alias).includes(normQuery) ||
              normalizeText(p.bank_code).includes(normQuery)
            )
          }
          return false
        })

        for (const p of matchedPayees.slice(0, 4)) {
          dynamicItems.push({
            id: `qp-auto-${p.id}`,
            kind: 'page',
            label: `⚡ Quick Pay: ${p.alias} · ${fmtAmt}`,
            hint: `${p.bank_code} · ${p.account_number}${parsed.note ? ` · "${parsed.note}"` : ''} · Enter for VietQR`,
            href: `/bills?quickPay=${encodeURIComponent(p.id)}&amount=${parsed.amountVND}${noteParam}&auto=1`,
          })
        }

        const exactAccMatch =
          parsed.accountNumber &&
          payees.some((p) => p.account_number === parsed.accountNumber)

        if (parsed.accountNumber && !exactAccMatch) {
          if (parsed.bankCode) {
            dynamicItems.push({
              id: `qp-instant-${parsed.bankCode}-${parsed.accountNumber}`,
              kind: 'page',
              label: `⚡ Instant QR: ${parsed.bankCode} · ${parsed.accountNumber} · ${fmtAmt}`,
              hint: `${parsed.note ? `"${parsed.note}" · ` : ''}Enter to create bill & open VietQR`,
              href: `/bills?bank=${encodeURIComponent(parsed.bankCode)}&account=${encodeURIComponent(parsed.accountNumber)}&amount=${parsed.amountVND}${noteParam}&auto=1`,
            })
          } else {
            dynamicItems.push({
              id: `qp-new-${parsed.accountNumber}`,
              kind: 'page',
              label: `⚡ New STK: ${parsed.accountNumber} · ${fmtAmt}`,
              hint: `${parsed.note ? `"${parsed.note}" · ` : ''}Enter to pick bank & generate QR`,
              href: `/bills?account=${encodeURIComponent(parsed.accountNumber)}&amount=${parsed.amountVND}${noteParam}`,
            })
          }
        }
      }
    }

    const normQ = normalizeText(q)
    const staticMatches = allItems.filter(
      (c) =>
        normalizeText(c.label).includes(normQ) ||
        normalizeText(c.hint).includes(normQ)
    )
    return [...dynamicItems, ...staticMatches]
  }, [allItems, query, role, payees])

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
      if (role === 'admin') {
        router.prefetch('/bills')
      }
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open, role, router])

  if (!open) return null

  const activate = async (item: CommandItem) => {
    setOpen(false)
    if (item.kind === 'totp' && item.code) {
      touchActivity()
      await navigator.clipboard.writeText(item.code)
      toast.success(`Copied ${item.label}: ${item.code}`)
      return
    }
    if (item.kind === 'credential' && item.password !== undefined) {
      touchActivity()
      await navigator.clipboard.writeText(item.password)
      toast.success(`Copied password for ${item.label}`)
      return
    }
    if (item.href) {
      NProgress.start()
      if (item.id.startsWith('qp-')) {
        toast.loading('Preparing VietQR...', { id: 'quick-pay-nav' })
      }
      router.push(item.href)
    }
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
          maxWidth: '500px',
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
                activate(filtered[activeIndex])
              }
            }}
            placeholder={
              isUnlocked
                ? 'Search 2FA codes or pages... (Enter to copy / jump)'
                : 'Jump to page... (Unlock 2FA Vault to search codes here)'
            }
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
        <div style={{ maxHeight: '340px', overflowY: 'auto', padding: '8px' }}>
          {filtered.length === 0 ? (
            <p className="text-muted" style={{ padding: '16px', textAlign: 'center', fontSize: '0.85rem' }}>
              No matching results
            </p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => activate(item)}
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
                {item.kind === 'totp' && item.code ? (
                  <span className="tabular-nums" style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--tertiary)' }}>
                    {item.code} <span style={{ fontWeight: 500, fontSize: '0.72rem', color: 'var(--on-surface-variant)' }}>({item.remaining}s)</span>
                  </span>
                ) : (
                  <span style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>{item.hint}</span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
