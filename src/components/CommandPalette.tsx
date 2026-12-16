'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import NProgress from 'nprogress'
import { toast } from 'sonner'
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'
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

  useEffect(() => {
    if (!open || !isUnlocked || entries.length === 0) {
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
    const activeTotp = open && isUnlocked && entries.length > 0 ? totpItems : []
    return [...activeTotp, ...creds, ...quickPayItems, ...pages]
  }, [role, payees, open, totpItems, isUnlocked, entries.length, credentials, sharedCredentials])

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

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setQuery('')
      setActiveIndex(0)
    }
    setOpen(nextOpen)
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((prev) => {
          if (!prev) {
            setQuery('')
            setActiveIndex(0)
          }
          return !prev
        })
      }
    }
    const onCustomOpen = () => {
      setQuery('')
      setActiveIndex(0)
      setOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('open-command-palette', onCustomOpen)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('open-command-palette', onCustomOpen)
    }
  }, [])

  useEffect(() => {
    if (open && role === 'admin') {
      router.prefetch('/bills')
    }
  }, [open, role, router])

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
    <GlassDialog open={open} onOpenChange={handleOpenChange}>
      <GlassDialogContent>
        <GlassDialogTitle className="sr-only">Quick navigation</GlassDialogTitle>

        <GlassInput
          size="lg"
          material="clear"
          className="w-full"
          autoFocus
          value={query}
          onValueChange={(value) => {
            setQuery(value)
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
              ? 'Search 2FA codes or pages...'
              : 'Jump to page... (Unlock 2FA Vault for codes)'
          }
          aria-label="Search commands"
        />

        <div className="flex max-h-[340px] min-h-0 flex-col gap-1 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.03] p-1.5">
          {filtered.length === 0 ? (
            <p className="py-4 text-center text-sm opacity-60">No matching results</p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => activate(item)}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                  idx === activeIndex
                    ? 'bg-white/12 text-white'
                    : 'text-white/80 hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate text-sm font-semibold">{item.label}</span>
                {item.kind === 'totp' && item.code ? (
                  <span className="shrink-0 tabular-nums text-sm font-extrabold text-emerald-400">
                    {item.code}{' '}
                    <span className="text-xs font-medium opacity-70">({item.remaining}s)</span>
                  </span>
                ) : (
                  <span className="shrink-0 truncate text-xs opacity-60">{item.hint}</span>
                )}
              </button>
            ))
          )}
        </div>
      </GlassDialogContent>
    </GlassDialog>
  )
}
