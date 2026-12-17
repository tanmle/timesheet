'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { createClient } from '@/utils/supabase/client'
import {
  GlassActionButton,
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import {
  getCategoryMeta,
  TRANSACTION_CATEGORIES,
} from '@/utils/bankNotifications/categorizer'
import {
  autoTagUncategorizedTransactions,
  createCategoryRuleAndApply,
  deleteCategoryBudget,
  deleteCategoryRule,
  getTransactionsDashboardData,
  markInvoicePaidFromTx,
  reparseAllFailedNotifications,
  reparseNotification,
  saveCategoryBudget,
  updateTransactionCategory,
  updateTransactionNote,
} from './actions'
import type {
  BankNotificationRow,
  BankTransactionRow,
  CategoryBudgetRow,
  CategoryRuleRow,
  UnpaidInvoiceSummary,
} from './types'

type DirectionFilter = 'all' | 'in' | 'out'
type PeriodFilter = 'today' | '7d' | 'this_month' | 'last_month' | 'all'
type ActiveTab = 'transactions' | 'notifications'
type NotifStatusFilter =
  | 'all'
  | 'processed'
  | 'duplicate'
  | 'ignored'
  | 'failed'

function RefreshIcon({ spinning = false }: { spinning?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={spinning ? 'animate-spin' : undefined}
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  )
}

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} ₫`
}

function formatDateTimeVn(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function getVnDateKey(iso: string): string {
  const date = new Date(iso)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function isWithinPeriod(iso: string | null, period: PeriodFilter): boolean {
  if (period === 'all') return true
  if (!iso) return false
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return false

  const now = new Date()
  const todayKey = getVnDateKey(now.toISOString())
  const txKey = getVnDateKey(iso)

  if (period === 'today') {
    return txKey === todayKey
  }

  if (period === '7d') {
    const sevenDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000)
    return txKey >= getVnDateKey(sevenDaysAgo.toISOString())
  }

  const [nowY, nowM] = todayKey.split('-').map(Number)
  const [txY, txM] = txKey.split('-').map(Number)

  if (period === 'this_month') {
    return txY === nowY && txM === nowM
  }

  if (period === 'last_month') {
    const lastM = nowM === 1 ? 12 : nowM - 1
    const lastY = nowM === 1 ? nowY - 1 : nowY
    return txY === lastY && txM === lastM
  }

  return true
}

const NOTIF_STATUS_STYLES: Record<
  BankNotificationRow['processing_status'],
  string
> = {
  processed: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  duplicate: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  ignored: 'border-white/15 bg-white/[0.06] text-slate-300',
  failed: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
  pending: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
}

export default function TransactionsClient({
  initialTransactions,
  initialNotifications,
  initialRules = [],
  initialBudgets = [],
  initialUnpaidInvoices = [],
  initialTxId,
}: {
  initialTransactions: BankTransactionRow[]
  initialNotifications: BankNotificationRow[]
  initialRules?: CategoryRuleRow[]
  initialBudgets?: CategoryBudgetRow[]
  initialUnpaidInvoices?: UnpaidInvoiceSummary[]
  initialTxId?: string
}) {
  const [transactions, setTransactions] =
    useState<BankTransactionRow[]>(initialTransactions)
  const [notifications, setNotifications] =
    useState<BankNotificationRow[]>(initialNotifications)
  const [rules, setRules] = useState<CategoryRuleRow[]>(initialRules)
  const [budgets, setBudgets] = useState<CategoryBudgetRow[]>(initialBudgets)
  const [unpaidInvoices, setUnpaidInvoices] = useState<UnpaidInvoiceSummary[]>(
    initialUnpaidInvoices
  )

  const [activeTab, setActiveTab] = useState<ActiveTab>('transactions')
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all')
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('this_month')
  const [bankFilter, setBankFilter] = useState<string>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [notifStatusFilter, setNotifStatusFilter] =
    useState<NotifStatusFilter>('all')

  const [showRulesModal, setShowRulesModal] = useState(false)
  const [showBudgetsModal, setShowBudgetsModal] = useState(false)
  const [budgetCat, setBudgetCat] = useState('food')
  const [budgetAmountInput, setBudgetAmountInput] = useState('')
  const [newRuleKeyword, setNewRuleKeyword] = useState('')
  const [newRuleCategory, setNewRuleCategory] = useState('shopping')
  const [newRuleDirection, setNewRuleDirection] = useState<
    'out' | 'in' | 'any'
  >('out')

  const [selectedTx, setSelectedTx] = useState<BankTransactionRow | null>(
    () =>
      initialTxId
        ? (initialTransactions.find((t) => t.id === initialTxId) ?? null)
        : null
  )
  const [noteDraft, setNoteDraft] = useState(
    () =>
      (initialTxId
        ? initialTransactions.find((t) => t.id === initialTxId)?.note
        : null) ?? ''
  )
  const [savingNote, setSavingNote] = useState(false)
  const [hoveredDay, setHoveredDay] = useState<{
    label: string
    inflow: number
    outflow: number
  } | null>(null)
  const [isLive, setIsLive] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [reparsingId, setReparsingId] = useState<string | null>(null)

  // Live Supabase Realtime feed
  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel('bank-feed-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'bank_transactions' },
        (payload) => {
          const row = payload.new as BankTransactionRow
          const normalized: BankTransactionRow = {
            ...row,
            amount: Number(row.amount),
            balance: row.balance !== null ? Number(row.balance) : null,
          }
          setTransactions((prev) => {
            if (prev.some((t) => t.id === normalized.id)) return prev
            return [normalized, ...prev]
          })
          const prefix = normalized.direction === 'in' ? '+' : '-'
          toast.success(
            `${prefix}${formatVnd(normalized.amount)} · ${normalized.bank_app}`,
            {
              description: normalized.description || 'New bank transaction',
            }
          )
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bank_notifications' },
        (payload) => {
          const row = payload.new as BankNotificationRow
          setNotifications((prev) => {
            const idx = prev.findIndex((n) => n.id === row.id)
            if (idx === -1) return [row, ...prev]
            const next = [...prev]
            next[idx] = row
            return next
          })
        }
      )
      .subscribe((status) => {
        setIsLive(status === 'SUBSCRIBED')
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const availableBanks = useMemo(() => {
    const set = new Set(transactions.map((t) => t.bank_app))
    return Array.from(set).sort()
  }, [transactions])

  const periodTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (bankFilter !== 'all' && t.bank_app !== bankFilter) return false
      return isWithinPeriod(t.transaction_at ?? t.created_at, periodFilter)
    })
  }, [transactions, bankFilter, periodFilter])

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return periodTransactions.filter((t) => {
      if (directionFilter !== 'all' && t.direction !== directionFilter) {
        return false
      }
      const cat = t.category ?? 'uncategorized'
      if (categoryFilter !== 'all' && cat !== categoryFilter) {
        return false
      }
      if (!q) return true
      return (
        (t.description ?? '').toLowerCase().includes(q) ||
        (t.note ?? '').toLowerCase().includes(q) ||
        (t.reference ?? '').toLowerCase().includes(q) ||
        (t.account_number ?? '').toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        String(t.amount).includes(q)
      )
    })
  }, [periodTransactions, directionFilter, categoryFilter, searchQuery])

  const budgetMap = useMemo(
    () => new Map(budgets.map((b) => [b.category, b.monthly_limit])),
    [budgets]
  )

  const expenseBreakdown = useMemo(() => {
    const totals = new Map<string, { amount: number; count: number }>()
    let totalOut = 0
    for (const tx of periodTransactions) {
      if (tx.direction !== 'out') continue
      totalOut += tx.amount
      const cat = tx.category ?? 'uncategorized'
      const cur = totals.get(cat) ?? { amount: 0, count: 0 }
      cur.amount += tx.amount
      cur.count += 1
      totals.set(cat, cur)
    }
    return {
      totalOut,
      items: Array.from(totals.entries())
        .map(([category, stat]) => {
          const budgetLimit = budgetMap.get(category) ?? null
          const budgetPct =
            budgetLimit && budgetLimit > 0
              ? Math.round((stat.amount / budgetLimit) * 100)
              : null
          return {
            category,
            meta: getCategoryMeta(category),
            amount: stat.amount,
            count: stat.count,
            percent:
              totalOut > 0 ? Math.round((stat.amount / totalOut) * 100) : 0,
            budgetLimit,
            budgetPct,
          }
        })
        .sort((a, b) => b.amount - a.amount),
    }
  }, [periodTransactions, budgetMap])

  const uncategorizedCount = useMemo(
    () =>
      periodTransactions.filter(
        (t) => (t.category ?? 'uncategorized') === 'uncategorized'
      ).length,
    [periodTransactions]
  )

  const kpis = useMemo(() => {
    let inflow = 0
    let inflowCount = 0
    let outflow = 0
    let outflowCount = 0

    for (const tx of periodTransactions) {
      if (tx.direction === 'in') {
        inflow += tx.amount
        inflowCount += 1
      } else {
        outflow += tx.amount
        outflowCount += 1
      }
    }

    const latestWithBalance = transactions.find((t) => t.balance !== null)
    return {
      inflow,
      inflowCount,
      outflow,
      outflowCount,
      net: inflow - outflow,
      latestBalance: latestWithBalance?.balance ?? null,
      latestBalanceAccount: latestWithBalance?.account_number ?? null,
      latestBalanceAt:
        latestWithBalance?.transaction_at ??
        latestWithBalance?.created_at ??
        null,
    }
  }, [periodTransactions, transactions])

  // 14-day daily inflow/outflow chart data
  const chartDays = useMemo(() => {
    const days: {
      key: string
      label: string
      inflow: number
      outflow: number
    }[] = []
    const now = new Date()
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000)
      const key = getVnDateKey(d.toISOString())
      const [, mm, dd] = key.split('-')
      days.push({ key, label: `${dd}/${mm}`, inflow: 0, outflow: 0 })
    }

    const byKey = new Map(days.map((d) => [d.key, d]))
    for (const tx of transactions) {
      if (bankFilter !== 'all' && tx.bank_app !== bankFilter) continue
      const key = getVnDateKey(tx.transaction_at ?? tx.created_at)
      const bucket = byKey.get(key)
      if (!bucket) continue
      if (tx.direction === 'in') bucket.inflow += tx.amount
      else bucket.outflow += tx.amount
    }

    return days
  }, [transactions, bankFilter])

  const maxChartValue = useMemo(() => {
    let max = 0
    for (const d of chartDays) {
      if (d.inflow > max) max = d.inflow
      if (d.outflow > max) max = d.outflow
    }
    return max || 1
  }, [chartDays])

  const failedCount = useMemo(
    () =>
      notifications.filter((n) => n.processing_status === 'failed').length,
    [notifications]
  )

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return notifications.filter((n) => {
      if (
        notifStatusFilter !== 'all' &&
        n.processing_status !== notifStatusFilter
      ) {
        return false
      }
      if (!q) return true
      return (
        n.notification.toLowerCase().includes(q) ||
        n.app.toLowerCase().includes(q) ||
        (n.parse_error ?? '').toLowerCase().includes(q)
      )
    })
  }, [notifications, notifStatusFilter, searchQuery])

  const linkedNotification = useMemo(() => {
    if (!selectedTx) return null
    return (
      notifications.find((n) => n.transaction_id === selectedTx.id) ?? null
    )
  }, [selectedTx, notifications])

  const categoryFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All Categories' },
      ...TRANSACTION_CATEGORIES.map((c) => ({
        value: c.id,
        label: `${c.icon} ${c.label}`,
      })),
    ],
    []
  )

  const bankFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All Banks' },
      ...availableBanks.map((bank) => ({ value: bank, label: bank })),
    ],
    [availableBanks]
  )

  const budgetCategoryOptions = useMemo(
    () =>
      TRANSACTION_CATEGORIES.filter(
        (c) => c.id !== 'uncategorized' && c.id !== 'income'
      ).map((c) => ({
        value: c.id,
        label: `${c.icon} ${c.label}`,
      })),
    []
  )

  const ruleCategoryOptions = useMemo(
    () =>
      TRANSACTION_CATEGORIES.filter((c) => c.id !== 'uncategorized').map(
        (c) => ({
          value: c.id,
          label: `${c.icon} ${c.label}`,
        })
      ),
    []
  )

  const ruleDirectionOptions = useMemo(
    () => [
      { value: 'out', label: 'Outflow' },
      { value: 'in', label: 'Inflow' },
      { value: 'any', label: 'Any' },
    ],
    []
  )

  const handleRefresh = () => {
    startTransition(async () => {
      const data = await getTransactionsDashboardData()
      setTransactions(data.transactions)
      setNotifications(data.notifications)
      setRules(data.rules)
      setBudgets(data.budgets)
      setUnpaidInvoices(data.unpaidInvoices)
      toast.success('Refreshed bank data')
    })
  }

  const handleCategoryChange = async (txId: string, category: string) => {
    setTransactions((prev) =>
      prev.map((t) =>
        t.id === txId ? { ...t, category, category_source: 'manual' } : t
      )
    )
    setSelectedTx((prev) =>
      prev?.id === txId
        ? { ...prev, category, category_source: 'manual' }
        : prev
    )
    const res = await updateTransactionCategory(txId, category)
    if (!res.ok) {
      toast.error(res.error || 'Failed to update category')
      return
    }
    const meta = getCategoryMeta(category)
    toast.success(`Category set to ${meta.icon} ${meta.label}`)
  }

  const openTxDrawer = (tx: BankTransactionRow) => {
    setSelectedTx(tx)
    setNoteDraft(tx.note ?? '')
  }

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedTx) return
    setSavingNote(true)
    try {
      const res = await updateTransactionNote(selectedTx.id, noteDraft)
      if (!res.ok) {
        toast.error(res.error || 'Failed to save note')
        return
      }
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === selectedTx.id ? { ...t, note: res.note } : t
        )
      )
      setSelectedTx((prev) =>
        prev?.id === selectedTx.id ? { ...prev, note: res.note } : prev
      )
      toast.success(res.note ? 'Note saved' : 'Note cleared')
    } finally {
      setSavingNote(false)
    }
  }

  const handleAutoTagAll = async () => {
    const res = await autoTagUncategorizedTransactions()
    const fresh = await getTransactionsDashboardData()
    setTransactions(fresh.transactions)
    setNotifications(fresh.notifications)
    setRules(fresh.rules)
    setBudgets(fresh.budgets)
    setUnpaidInvoices(fresh.unpaidInvoices)
    toast.success(
      `Auto-tagged ${res.updatedCount} tx${res.backfilledBalances > 0 ? ` · synced ${res.backfilledBalances} balance(s)` : ''}`
    )
  }

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await createCategoryRuleAndApply({
        keyword: newRuleKeyword,
        category: newRuleCategory,
        matchDirection: newRuleDirection,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      const fresh = await getTransactionsDashboardData()
      setTransactions(fresh.transactions)
      setRules(fresh.rules)
      setNewRuleKeyword('')
      toast.success(
        `Saved rule "${res.rule.keyword}" (applied to ${res.appliedCount} existing tx)`
      )
    })
  }

  const handleExportExcel = () => {
    if (filteredTransactions.length === 0) {
      toast.info('No transactions to export')
      return
    }
    const rows = filteredTransactions.map((t) => ({
      Date: formatDateTimeVn(t.transaction_at ?? t.created_at),
      Bank: t.bank_app,
      Direction: t.direction === 'in' ? 'IN' : 'OUT',
      Category: getCategoryMeta(t.category).label,
      Amount_VND: t.amount,
      Account: t.account_number ?? '',
      Balance_VND: t.balance ?? '',
      Reference: t.reference ?? '',
      Description: t.description ?? '',
      Note: t.note ?? '',
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Transactions')
    const dateTag = getVnDateKey(new Date().toISOString())
    XLSX.writeFile(wb, `MyDay_Bank_Transactions_${dateTag}.xlsx`)
    toast.success(`Exported ${rows.length} transactions`)
  }

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`Copied ${label}`)
    } catch {
      toast.error('Failed to copy')
    }
  }

  const handleReparseOne = async (id: string) => {
    setReparsingId(id)
    try {
      const res = await reparseNotification(id)
      if (!res.ok) {
        toast.error(res.error || 'Reparse failed')
        return
      }
      const fresh = await getTransactionsDashboardData()
      setTransactions(fresh.transactions)
      setNotifications(fresh.notifications)
      toast.success(`Reparse result: ${res.status}`)
    } finally {
      setReparsingId(null)
    }
  }

  const handleReparseAllFailed = () => {
    startTransition(async () => {
      const res = await reparseAllFailedNotifications()
      const fresh = await getTransactionsDashboardData()
      setTransactions(fresh.transactions)
      setNotifications(fresh.notifications)
      toast.success(
        `Reparsed ${res.total}: ${res.processed} processed, ${res.duplicate} duplicate, ${res.ignored} ignored, ${res.stillFailed} failed`
      )
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-4 pb-24 sm:px-6">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Bank &amp; Cashflow
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                isLive
                  ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
              }`}
              title={
                isLive
                  ? 'Connected to Supabase Realtime'
                  : 'Realtime connecting or standby'
              }
            >
              <span
                className={`size-2 rounded-full ${
                  isLive ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {isLive ? 'Live' : 'Sync'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Real-time Vietcombank notification ledger &amp; audit trail
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButtonGroup
            aria-label="Ledger tools"
            size="md"
            material="clear"
          >
            <GlassButtonGroupItem onClick={() => setShowBudgetsModal(true)}>
              Budgets ({budgets.length})
            </GlassButtonGroupItem>
            <GlassButtonGroupItem onClick={() => setShowRulesModal(true)}>
              Rules ({rules.length})
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem
              aria-label="Refresh bank data"
              onClick={handleRefresh}
              disabled={isPending}
            >
              <RefreshIcon spinning={isPending} />
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              aria-label="Export Excel"
              onClick={handleExportExcel}
            >
              <DownloadIcon />
            </GlassButtonGroupItem>
          </GlassButtonGroup>

          <GlassActionButton
            size="md"
            material="tinted"
            className="bg-indigo-600/85 text-white"
            pendingLabel="Tagging"
            successLabel="Tagged"
            resetAfter={2500}
            onAction={handleAutoTagAll}
          >
            Auto-Tag
          </GlassActionButton>
        </div>
      </header>

      {/* KPI Cards (plain panels) */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Inflow (Thu)
          </span>
          <span className="text-xl font-bold text-emerald-400 tabular-nums">
            +{formatVnd(kpis.inflow)}
          </span>
          <span className="text-xs text-slate-400">
            {kpis.inflowCount} incoming transfer
            {kpis.inflowCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Outflow (Chi)
          </span>
          <span className="text-xl font-bold text-rose-400 tabular-nums">
            -{formatVnd(kpis.outflow)}
          </span>
          <span className="text-xs text-slate-400">
            {kpis.outflowCount} outgoing transfer
            {kpis.outflowCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Net Cashflow
          </span>
          <span
            className={`text-xl font-bold tabular-nums ${
              kpis.net >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {kpis.net >= 0 ? '+' : '-'}
            {formatVnd(Math.abs(kpis.net))}
          </span>
          <span className="text-xs text-slate-400">
            {periodTransactions.length} total in selected period
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Latest Balance
          </span>
          <span className="text-xl font-bold text-white tabular-nums">
            {kpis.latestBalance !== null ? formatVnd(kpis.latestBalance) : '—'}
          </span>
          <span className="truncate text-xs text-slate-400">
            {kpis.latestBalance !== null
              ? `${kpis.latestBalanceAccount ?? 'VCB'} · ${formatDateTimeVn(kpis.latestBalanceAt)}`
              : 'Waiting for notification with balance'}
          </span>
        </div>
      </section>

      {/* 14-Day Cashflow Chart + Expense Breakdown (plain panels) */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              14-Day Cashflow (Inflow vs Outflow)
            </h2>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-emerald-500" />
                Inflow
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-rose-400" />
                Outflow
              </span>
            </div>
          </div>

          <div className="h-[156px] w-full">
            <svg
              className="h-full w-full overflow-visible"
              viewBox="0 0 700 150"
              preserveAspectRatio="none"
              role="img"
              aria-label="14-day inflow and outflow bar chart"
            >
              <line
                x1="0"
                y1="122"
                x2="700"
                y2="122"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1"
              />
              {chartDays.map((day, idx) => {
                const groupWidth = 700 / chartDays.length
                const xCenter = idx * groupWidth + groupWidth / 2
                const inH = Math.max(
                  day.inflow > 0 ? 4 : 0,
                  (day.inflow / maxChartValue) * 108
                )
                const outH = Math.max(
                  day.outflow > 0 ? 4 : 0,
                  (day.outflow / maxChartValue) * 108
                )

                return (
                  <g
                    key={day.key}
                    onMouseEnter={() => setHoveredDay(day)}
                    onMouseLeave={() => setHoveredDay(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={idx * groupWidth}
                      y={0}
                      width={groupWidth}
                      height={145}
                      fill="transparent"
                    />
                    <rect
                      x={xCenter - 11}
                      y={122 - inH}
                      width={9}
                      height={inH}
                      rx={3}
                      fill="#22c55e"
                      opacity={day.inflow > 0 ? 0.9 : 0.12}
                    />
                    <rect
                      x={xCenter + 2}
                      y={122 - outH}
                      width={9}
                      height={outH}
                      rx={3}
                      fill="#f87171"
                      opacity={day.outflow > 0 ? 0.9 : 0.12}
                    />
                    <text
                      x={xCenter}
                      y={140}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize="10"
                    >
                      {day.label}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>

          <div className="flex min-h-5 flex-wrap items-center gap-3 text-xs text-slate-400">
            {hoveredDay ? (
              <>
                <strong className="text-white">{hoveredDay.label}:</strong>
                <span className="text-emerald-400 tabular-nums">
                  +{formatVnd(hoveredDay.inflow)}
                </span>
                <span className="text-rose-400 tabular-nums">
                  -{formatVnd(hoveredDay.outflow)}
                </span>
                <span className="tabular-nums">
                  Net:{' '}
                  {hoveredDay.inflow - hoveredDay.outflow >= 0 ? '+' : '-'}
                  {formatVnd(Math.abs(hoveredDay.inflow - hoveredDay.outflow))}
                </span>
              </>
            ) : (
              <span>
                Hover over any day bar to inspect daily inflow &amp; outflow
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              Expense Breakdown
            </h2>
            {categoryFilter !== 'all' && (
              <GlassButton
                size="sm"
                material="clear"
                onClick={() => setCategoryFilter('all')}
              >
                Clear filter
              </GlassButton>
            )}
          </div>

          {expenseBreakdown.items.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No outgoing expenses in selected period.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {expenseBreakdown.items.slice(0, 6).map((item) => {
                const isActive = categoryFilter === item.category
                const barColor =
                  item.budgetPct !== null
                    ? item.budgetPct >= 100
                      ? '#f87171'
                      : item.budgetPct >= 80
                        ? '#fbbf24'
                        : '#22c55e'
                    : item.meta.color
                const barWidth =
                  item.budgetPct !== null
                    ? Math.min(100, Math.max(4, item.budgetPct))
                    : Math.max(4, item.percent)

                return (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() =>
                      setCategoryFilter(isActive ? 'all' : item.category)
                    }
                    className={`flex flex-col gap-1.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isActive
                        ? 'border-sky-400/50 bg-sky-500/15'
                        : 'border-white/5 bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-white">
                        {item.meta.icon} {item.meta.label}{' '}
                        <span className="text-slate-400">({item.count})</span>
                      </span>
                      <span className="font-semibold text-slate-200 tabular-nums">
                        {formatVnd(item.amount)}
                        {item.budgetLimit
                          ? ` / ${formatVnd(item.budgetLimit)} (${item.budgetPct}%)`
                          : ` · ${item.percent}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${barWidth}%`,
                          background: barColor,
                        }}
                      />
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Tabs + Search + Select Row (48px lg row) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <GlassTabs
          aria-label="Ledger view"
          size="lg"
          value={activeTab}
          onValueChange={setActiveTab}
          options={[
            {
              value: 'transactions',
              label: `Transactions (${filteredTransactions.length})`,
            },
            {
              value: 'notifications',
              label: `Notifications (${failedCount > 0 ? `${failedCount} failed` : notifications.length})`,
            },
          ]}
        />

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <GlassInput
            size="lg"
            material="clear"
            className="w-full sm:w-72"
            start={<SearchIcon />}
            clearLabel="Clear search"
            placeholder={
              activeTab === 'transactions'
                ? 'Search description, ref, amount...'
                : 'Search raw notification, app...'
            }
            value={searchQuery}
            onValueChange={setSearchQuery}
          />

          {activeTab === 'transactions' && (
            <GlassSelect
              label={<span className="sr-only">Filter by category</span>}
              className="w-full sm:w-52"
              value={categoryFilter}
              onValueChange={(val) => setCategoryFilter(val ?? 'all')}
              options={categoryFilterOptions}
            />
          )}

          {activeTab === 'transactions' && availableBanks.length > 0 && (
            <GlassSelect
              label={<span className="sr-only">Filter by bank</span>}
              className="w-full sm:w-44"
              value={bankFilter}
              onValueChange={(val) => setBankFilter(val ?? 'all')}
              options={bankFilterOptions}
            />
          )}
        </div>
      </div>

      {activeTab === 'transactions' ? (
        <>
          {/* Filter Row (40px md row) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <GlassTabs
                aria-label="Direction filter"
                size="md"
                value={directionFilter}
                onValueChange={setDirectionFilter}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'in', label: 'Inflow (+)' },
                  { value: 'out', label: 'Outflow (-)' },
                ]}
              />

              {uncategorizedCount > 0 && (
                <GlassButton
                  size="md"
                  material={categoryFilter === 'uncategorized' ? 'tinted' : 'clear'}
                  className={
                    categoryFilter === 'uncategorized'
                      ? 'bg-amber-500/80 text-white'
                      : ''
                  }
                  onClick={() =>
                    setCategoryFilter(
                      categoryFilter === 'uncategorized'
                        ? 'all'
                        : 'uncategorized'
                    )
                  }
                >
                  Uncategorized ({uncategorizedCount})
                </GlassButton>
              )}
            </div>

            <GlassTabs
              aria-label="Period filter"
              size="md"
              value={periodFilter}
              onValueChange={setPeriodFilter}
              options={[
                { value: 'today', label: 'Today' },
                { value: '7d', label: '7 Days' },
                { value: 'this_month', label: 'This Month' },
                { value: 'last_month', label: 'Last Month' },
                { value: 'all', label: 'All Time' },
              ]}
            />
          </div>

          {/* Transactions Table / Mobile Cards (plain panel) */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            {filteredTransactions.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No transactions match the current filter.
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="divide-y divide-white/[0.06] md:hidden">
                  {filteredTransactions.map((tx) => {
                    const billCode = tx.description
                      ?.match(/\b(MDBILL[A-Z0-9]{6,12})\b/i)?.[1]
                      ?.toUpperCase()
                    const isPayrollMatch = /\bMDPAY[A-Z0-9]{6,12}\b/i.test(
                      tx.description ?? ''
                    )
                    const matchedInv =
                      tx.direction === 'in'
                        ? unpaidInvoices.find((inv) => {
                            const approxVnd =
                              inv.total > 100000
                                ? inv.total
                                : inv.total * 25000
                            return (
                              approxVnd > 0 &&
                              Math.abs(tx.amount - approxVnd) / approxVnd <=
                                0.03
                            )
                          })
                        : undefined

                    return (
                      <div
                        key={tx.id}
                        onClick={() => openTxDrawer(tx)}
                        className="flex cursor-pointer flex-col gap-2 p-3.5 transition-colors hover:bg-white/[0.04]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                tx.direction === 'in'
                                  ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                                  : 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {tx.direction === 'in' ? '↓ IN' : '↑ OUT'}
                            </span>
                            <span className="truncate text-[11px] text-slate-400">
                              {formatDateTimeVn(
                                tx.transaction_at ?? tx.created_at
                              )}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 text-sm font-bold whitespace-nowrap tabular-nums ${
                              tx.direction === 'in'
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {tx.direction === 'in' ? '+' : '-'}
                            {formatVnd(tx.amount)}
                          </span>
                        </div>

                        <div className="line-clamp-2 break-words text-sm font-medium text-white">
                          {tx.description || (
                            <span className="text-slate-500">
                              No description
                            </span>
                          )}
                        </div>

                        {tx.note && (
                          <div className="truncate text-xs text-slate-300">
                            📝 {tx.note}
                          </div>
                        )}

                        <div
                          className="flex flex-wrap items-center justify-between gap-2 pt-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            className="h-7 rounded-full border border-white/15 bg-white/[0.06] px-2.5 text-[11px] font-medium text-white outline-none"
                            value={tx.category ?? 'uncategorized'}
                            aria-label="Transaction category mobile"
                            onChange={(e) =>
                              handleCategoryChange(tx.id, e.target.value)
                            }
                          >
                            {TRANSACTION_CATEGORIES.map((c) => (
                              <option
                                key={c.id}
                                value={c.id}
                                className="bg-slate-900 text-white"
                              >
                                {c.icon} {c.label}
                              </option>
                            ))}
                          </select>

                          {tx.reference && (
                            <button
                              type="button"
                              className="inline-flex max-w-[160px] cursor-pointer items-center gap-1 truncate rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 hover:border-white/25 hover:text-white"
                              onClick={() =>
                                handleCopy(tx.reference!, 'reference')
                              }
                            >
                              <span className="truncate">{tx.reference}</span>
                            </button>
                          )}
                        </div>

                        {(billCode || isPayrollMatch || matchedInv) && (
                          <div
                            className="flex flex-wrap items-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {billCode && (
                              <Link
                                href={`/bills?code=${encodeURIComponent(billCode)}`}
                                className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20"
                              >
                                View Bill ({billCode})
                              </Link>
                            )}
                            {isPayrollMatch && (
                              <Link
                                href="/payroll"
                                className="inline-flex items-center rounded-full border border-indigo-400/35 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/20"
                              >
                                Payroll Match
                              </Link>
                            )}
                            {matchedInv && (
                              <button
                                type="button"
                                className="inline-flex cursor-pointer items-center rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25"
                                onClick={() => {
                                  startTransition(async () => {
                                    const res = await markInvoicePaidFromTx(
                                      matchedInv.id
                                    )
                                    if (res.ok) {
                                      setUnpaidInvoices((prev) =>
                                        prev.filter(
                                          (i) => i.id !== matchedInv.id
                                        )
                                      )
                                      toast.success(
                                        `Invoice #${matchedInv.invoice_number} marked Paid!`
                                      )
                                    }
                                  })
                                }}
                              >
                                Mark Invoice #{matchedInv.invoice_number} Paid
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full table-fixed border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        <th className="w-[82px] px-3 py-3">Type</th>
                        <th className="w-[156px] px-3 py-3">Category</th>
                        <th className="w-[132px] px-3 py-3">Time</th>
                        <th className="px-3 py-3">Description</th>
                        <th className="hidden w-[144px] px-3 py-3 xl:table-cell">
                          Reference
                        </th>
                        <th className="w-[124px] px-3 py-3 text-right">
                          Amount
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredTransactions.map((tx) => {
                        const billCode = tx.description
                          ?.match(/\b(MDBILL[A-Z0-9]{6,12})\b/i)?.[1]
                          ?.toUpperCase()
                        const isPayrollMatch = /\bMDPAY[A-Z0-9]{6,12}\b/i.test(
                          tx.description ?? ''
                        )
                        const matchedInv =
                          tx.direction === 'in'
                            ? unpaidInvoices.find((inv) => {
                                const approxVnd =
                                  inv.total > 100000
                                    ? inv.total
                                    : inv.total * 25000
                                return (
                                  approxVnd > 0 &&
                                  Math.abs(tx.amount - approxVnd) / approxVnd <=
                                    0.03
                                )
                              })
                            : undefined

                        return (
                          <tr
                            key={tx.id}
                            onClick={() => openTxDrawer(tx)}
                            className="cursor-pointer transition-colors hover:bg-white/[0.04]"
                          >
                            <td className="px-3 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${
                                  tx.direction === 'in'
                                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                                    : 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {tx.direction === 'in' ? '↓ IN' : '↑ OUT'}
                              </span>
                            </td>

                            <td
                              className="px-3 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                className="h-8 w-full rounded-full border border-white/15 bg-white/[0.06] px-2 text-xs font-medium text-white outline-none focus:border-sky-400"
                                value={tx.category ?? 'uncategorized'}
                                aria-label="Transaction category"
                                onChange={(e) =>
                                  handleCategoryChange(tx.id, e.target.value)
                                }
                              >
                                {TRANSACTION_CATEGORIES.map((c) => (
                                  <option
                                    key={c.id}
                                    value={c.id}
                                    className="bg-slate-900 text-white"
                                  >
                                    {c.icon} {c.label}
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td className="px-3 py-3 whitespace-nowrap">
                              <div className="text-xs text-slate-300">
                                {formatDateTimeVn(
                                  tx.transaction_at ?? tx.created_at
                                )}
                              </div>
                              {tx.account_number && (
                                <div className="truncate text-[11px] text-slate-500">
                                  {tx.account_number}
                                </div>
                              )}
                            </td>

                            <td className="min-w-0 px-3 py-3">
                              <div
                                className="truncate font-medium text-white"
                                title={tx.description ?? undefined}
                              >
                                {tx.description || (
                                  <span className="text-slate-500">
                                    No description
                                  </span>
                                )}
                              </div>

                              {tx.note && (
                                <div className="mt-1 truncate text-xs text-slate-300">
                                  📝 {tx.note}
                                </div>
                              )}

                              {(billCode || isPayrollMatch || matchedInv) && (
                                <div
                                  className="mt-1.5 flex flex-wrap items-center gap-2"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {billCode && (
                                    <Link
                                      href={`/bills?code=${encodeURIComponent(billCode)}`}
                                      className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20"
                                    >
                                      View Bill ({billCode})
                                    </Link>
                                  )}
                                  {isPayrollMatch && (
                                    <Link
                                      href="/payroll"
                                      className="inline-flex items-center rounded-full border border-indigo-400/35 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/20"
                                    >
                                      Payroll Match
                                    </Link>
                                  )}
                                  {matchedInv && (
                                    <button
                                      type="button"
                                      className="inline-flex cursor-pointer items-center rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25"
                                      onClick={() => {
                                        startTransition(async () => {
                                          const res =
                                            await markInvoicePaidFromTx(
                                              matchedInv.id
                                            )
                                          if (res.ok) {
                                            setUnpaidInvoices((prev) =>
                                              prev.filter(
                                                (i) => i.id !== matchedInv.id
                                              )
                                            )
                                            toast.success(
                                              `Invoice #${matchedInv.invoice_number} marked Paid!`
                                            )
                                          }
                                        })
                                      }}
                                    >
                                      Mark Invoice #{matchedInv.invoice_number}{' '}
                                      Paid
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>

                            <td
                              className="hidden px-3 py-3 xl:table-cell"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {tx.reference ? (
                                <button
                                  type="button"
                                  className="inline-flex max-w-full cursor-pointer items-center gap-1 truncate rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 hover:border-white/25 hover:text-white"
                                  onClick={() =>
                                    handleCopy(tx.reference!, 'reference')
                                  }
                                  title="Click to copy reference"
                                >
                                  <span className="truncate">
                                    {tx.reference}
                                  </span>
                                </button>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </td>

                            <td
                              className={`px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums ${
                                tx.direction === 'in'
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {tx.direction === 'in' ? '+' : '-'}
                              {formatVnd(tx.amount)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Notifications Filter Row (40px md row) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <GlassTabs
              aria-label="Notification status filter"
              size="md"
              value={notifStatusFilter}
              onValueChange={setNotifStatusFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'processed', label: 'Processed' },
                { value: 'duplicate', label: 'Duplicate' },
                { value: 'ignored', label: 'Ignored' },
                { value: 'failed', label: 'Failed' },
              ]}
            />

            {failedCount > 0 && (
              <GlassButton
                size="md"
                material="tinted"
                className="bg-blue-600 text-white"
                onClick={handleReparseAllFailed}
                disabled={isPending}
              >
                {isPending
                  ? 'Reparsing...'
                  : `Reparse All Failed (${failedCount})`}
              </GlassButton>
            )}
          </div>

          {/* Notifications Table (plain panel) */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            <div className="overflow-x-auto">
              {filteredNotifications.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  No notifications match the current filter.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      <th className="px-4 py-3">Status</th>
                      <th className="hidden px-4 py-3 md:table-cell">App</th>
                      <th className="hidden px-4 py-3 md:table-cell">
                        Received
                      </th>
                      <th className="px-4 py-3">Notification Content</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredNotifications.map((notif) => (
                      <tr
                        key={notif.id}
                        className="transition-colors hover:bg-white/[0.03]"
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                              NOTIF_STATUS_STYLES[notif.processing_status]
                            }`}
                          >
                            {notif.processing_status}
                          </span>
                        </td>

                        <td className="hidden px-4 py-3 text-xs text-slate-400 md:table-cell">
                          {notif.app}
                        </td>

                        <td className="hidden px-4 py-3 text-xs whitespace-nowrap text-slate-400 md:table-cell">
                          {formatDateTimeVn(
                            notif.received_at ?? notif.created_at
                          )}
                        </td>

                        <td className="max-w-[420px] px-4 py-3">
                          <div className="mb-1 text-[11px] text-slate-400 md:hidden">
                            {notif.app} ·{' '}
                            {formatDateTimeVn(
                              notif.received_at ?? notif.created_at
                            )}
                          </div>
                          <div className="text-xs leading-relaxed break-words text-slate-200">
                            {notif.notification}
                          </div>
                          {notif.parse_error && (
                            <div className="mt-1 text-xs text-rose-300">
                              Note: {notif.parse_error}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <GlassButtonGroup
                              aria-label="Notification actions"
                              size="sm"
                              material="clear"
                            >
                              <GlassButtonGroupItem
                                aria-label="Copy notification"
                                onClick={() =>
                                  handleCopy(notif.notification, 'notification')
                                }
                              >
                                <CopyIcon />
                              </GlassButtonGroupItem>
                              {notif.transaction_id && (
                                <GlassButtonGroupItem
                                  onClick={() => {
                                    const tx = transactions.find(
                                      (t) => t.id === notif.transaction_id
                                    )
                                    if (tx) openTxDrawer(tx)
                                  }}
                                >
                                  View Tx
                                </GlassButtonGroupItem>
                              )}
                            </GlassButtonGroup>

                            {notif.processing_status === 'failed' && (
                              <GlassButton
                                size="sm"
                                material="tinted"
                                className="bg-blue-600 text-white"
                                onClick={() => handleReparseOne(notif.id)}
                                disabled={reparsingId === notif.id}
                              >
                                {reparsingId === notif.id
                                  ? 'Reparsing...'
                                  : 'Reparse'}
                              </GlassButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}

      {/* Transaction Detail Dialog */}
      <GlassDialog
        open={!!selectedTx}
        onOpenChange={(open) => {
          if (!open) setSelectedTx(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>Transaction Details</GlassDialogTitle>
          {selectedTx && (
            <>
              <GlassDialogDescription>
                {selectedTx.bank_app} ·{' '}
                {formatDateTimeVn(
                  selectedTx.transaction_at ?? selectedTx.created_at
                )}
              </GlassDialogDescription>

              <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 text-sm">
                <div className="flex items-baseline justify-between gap-2 rounded-xl border border-current/10 bg-current/[0.04] px-3 py-2.5">
                  <span className="text-xs opacity-70">Amount</span>
                  <span
                    className={`text-lg font-bold tabular-nums ${
                      selectedTx.direction === 'in'
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {selectedTx.direction === 'in' ? '+' : '-'}
                    {formatVnd(selectedTx.amount)}
                  </span>
                </div>

                <GlassSelect
                  label={`Category (${selectedTx.category_source || 'auto'})`}
                  className="w-full"
                  value={selectedTx.category ?? 'uncategorized'}
                  onValueChange={(val) => {
                    if (val) handleCategoryChange(selectedTx.id, val)
                  }}
                  options={TRANSACTION_CATEGORIES.map((c) => ({
                    value: c.id,
                    label: `${c.icon} ${c.label}`,
                  }))}
                />

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border border-current/10 bg-current/[0.03] px-3 py-2">
                    <div className="opacity-60">Account</div>
                    <div className="mt-0.5 font-medium">
                      {selectedTx.account_number || '—'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-current/10 bg-current/[0.03] px-3 py-2">
                    <div className="opacity-60">Ending Balance</div>
                    <div className="mt-0.5 font-medium tabular-nums">
                      {selectedTx.balance !== null
                        ? formatVnd(selectedTx.balance)
                        : '—'}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-current/10 bg-current/[0.03] px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="opacity-60">Reference</span>
                    {selectedTx.reference && (
                      <button
                        type="button"
                        className="cursor-pointer font-medium text-sky-400 hover:underline"
                        onClick={() =>
                          handleCopy(selectedTx.reference!, 'reference')
                        }
                      >
                        Copy
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono break-all">
                    {selectedTx.reference || '—'}
                  </div>
                </div>

                <div className="rounded-xl border border-current/10 bg-current/[0.03] px-3 py-2 text-xs">
                  <div className="opacity-60">Description</div>
                  <div className="mt-0.5 leading-relaxed break-words">
                    {selectedTx.description || '—'}
                  </div>
                </div>

                <form
                  onSubmit={handleSaveNote}
                  className="flex flex-col gap-2"
                >
                  <GlassInput
                    size="md"
                    className="w-full"
                    aria-label="Transaction note"
                    placeholder="Add a personal note (e.g. Lunch with team)..."
                    value={noteDraft}
                    onValueChange={setNoteDraft}
                  />
                  <div className="flex justify-end">
                    <GlassButton
                      type="submit"
                      size="sm"
                      material="tinted"
                      className="bg-blue-600 text-white"
                      disabled={savingNote}
                    >
                      {savingNote ? 'Saving...' : 'Save Note'}
                    </GlassButton>
                  </div>
                </form>

                <div className="rounded-xl border border-current/10 bg-current/[0.03] px-3 py-2 text-xs">
                  <div className="opacity-60">Raw Notification Source</div>
                  <div className="mt-1 font-mono leading-relaxed break-words opacity-85">
                    {linkedNotification
                      ? linkedNotification.notification
                      : 'Raw notification not in recent cache'}
                  </div>
                </div>
              </div>

              <GlassDialogFooter>
                <GlassDialogClose variant="solid">Done</GlassDialogClose>
              </GlassDialogFooter>
            </>
          )}
        </GlassDialogContent>
      </GlassDialog>

      {/* Monthly Budgets Dialog */}
      <GlassDialog open={showBudgetsModal} onOpenChange={setShowBudgetsModal}>
        <GlassDialogContent>
          <GlassDialogTitle>Monthly Category Budgets</GlassDialogTitle>
          <GlassDialogDescription>
            Set monthly spending limits per expense category.
          </GlassDialogDescription>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              const digits = budgetAmountInput.replace(/\D/g, '')
              const limit = digits ? Number(digits) : 0
              if (!limit || limit <= 0) {
                toast.error('Enter a valid positive VND amount')
                return
              }
              startTransition(async () => {
                const res = await saveCategoryBudget(budgetCat, limit)
                if (!res.ok) {
                  toast.error(res.error)
                  return
                }
                const fresh = await getTransactionsDashboardData()
                setBudgets(fresh.budgets)
                setBudgetAmountInput('')
                toast.success('Budget saved')
              })
            }}
            className="flex flex-col gap-2"
          >
            <GlassSelect
              label={<span className="sr-only">Budget category</span>}
              className="w-full"
              value={budgetCat}
              onValueChange={(val) => {
                if (val) setBudgetCat(val)
              }}
              options={budgetCategoryOptions}
            />
            <div className="flex items-center gap-2">
              <GlassInput
                required
                size="lg"
                inputMode="numeric"
                className="flex-1"
                placeholder="Limit (e.g. 5.000.000)"
                value={budgetAmountInput}
                onValueChange={(val) => {
                  const d = val.replace(/\D/g, '')
                  setBudgetAmountInput(
                    d ? new Intl.NumberFormat('vi-VN').format(Number(d)) : ''
                  )
                }}
              />
              <GlassButton
                type="submit"
                size="lg"
                material="tinted"
                className="bg-blue-600 text-white"
                disabled={isPending}
              >
                Save
              </GlassButton>
            </div>
          </form>

          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto pr-1 text-xs">
            {budgets.length === 0 ? (
              <div className="py-3 text-center opacity-60">
                No monthly budgets set yet.
              </div>
            ) : (
              budgets.map((b) => {
                const meta = getCategoryMeta(b.category)
                return (
                  <div
                    key={b.category}
                    className="flex items-center justify-between gap-2 rounded-xl border border-current/10 bg-current/[0.04] px-3 py-2"
                  >
                    <span>
                      {meta.icon} {meta.label}:{' '}
                      <strong className="tabular-nums">
                        {formatVnd(b.monthly_limit)}
                      </strong>
                      /mo
                    </span>
                    <GlassButton
                      size="sm"
                      className="w-8 !px-0"
                      aria-label={`Remove ${meta.label} budget`}
                      icon={<TrashIcon />}
                      onClick={() =>
                        startTransition(async () => {
                          await deleteCategoryBudget(b.category)
                          setBudgets((prev) =>
                            prev.filter((x) => x.category !== b.category)
                          )
                          toast.info('Budget removed')
                        })
                      }
                    />
                  </div>
                )
              })
            )}
          </div>

          <GlassDialogFooter>
            <GlassDialogClose variant="solid">Done</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Auto-Category Rules Dialog */}
      <GlassDialog open={showRulesModal} onOpenChange={setShowRulesModal}>
        <GlassDialogContent>
          <GlassDialogTitle>Auto-Category Rules</GlassDialogTitle>
          <GlassDialogDescription>
            Match keywords to categorize incoming and outgoing transfers.
          </GlassDialogDescription>

          <form onSubmit={handleCreateRule} className="flex flex-col gap-2">
            <GlassInput
              required
              size="lg"
              className="w-full"
              placeholder="Keyword (e.g. shopee, grab, highlands)"
              value={newRuleKeyword}
              onValueChange={setNewRuleKeyword}
            />
            <div className="grid grid-cols-2 gap-2">
              <GlassSelect
                label={<span className="sr-only">Rule category</span>}
                className="w-full"
                value={newRuleCategory}
                onValueChange={(val) => {
                  if (val) setNewRuleCategory(val)
                }}
                options={ruleCategoryOptions}
              />
              <GlassSelect
                label={<span className="sr-only">Rule direction</span>}
                className="w-full"
                value={newRuleDirection}
                onValueChange={(val) => {
                  if (val) setNewRuleDirection(val as 'out' | 'in' | 'any')
                }}
                options={ruleDirectionOptions}
              />
            </div>
            <GlassButton
              type="submit"
              size="lg"
              material="tinted"
              className="w-full bg-blue-600 text-white"
              disabled={isPending}
            >
              Add Rule &amp; Apply
            </GlassButton>
          </form>

          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto pr-1 text-xs">
            {rules.length === 0 ? (
              <div className="py-3 text-center opacity-60">
                No custom DB rules loaded (built-in Vietnam merchant dictionary
                is active).
              </div>
            ) : (
              rules.map((rule) => {
                const meta = getCategoryMeta(rule.category)
                return (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-current/10 bg-current/[0.04] px-3 py-2"
                  >
                    <div className="min-w-0 truncate">
                      <code className="rounded bg-current/10 px-1.5 py-0.5 font-mono">
                        {rule.keyword}
                      </code>{' '}
                      <span className="opacity-70">
                        ({rule.match_direction}) → {meta.icon} {meta.label}
                      </span>
                    </div>
                    <GlassButton
                      size="sm"
                      className="w-8 !px-0"
                      aria-label={`Delete rule ${rule.keyword}`}
                      icon={<TrashIcon />}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await deleteCategoryRule(rule.id)
                          if (res.ok) {
                            setRules((prev) =>
                              prev.filter((r) => r.id !== rule.id)
                            )
                            toast.info('Rule deleted')
                          }
                        })
                      }
                    />
                  </div>
                )
              })
            )}
          </div>

          <GlassDialogFooter>
            <GlassDialogClose variant="solid">Done</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}
