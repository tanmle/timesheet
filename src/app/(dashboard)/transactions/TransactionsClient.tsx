'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { createClient } from '@/utils/supabase/client'
import ModalOverlay from '@/components/ModalOverlay'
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
import styles from './Transactions.module.css'

type DirectionFilter = 'all' | 'in' | 'out'
type PeriodFilter = 'today' | '7d' | 'this_month' | 'last_month' | 'all'
type ActiveTab = 'transactions' | 'notifications'
type NotifStatusFilter =
  | 'all'
  | 'processed'
  | 'duplicate'
  | 'ignored'
  | 'failed'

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
  const [newRuleDirection, setNewRuleDirection] = useState<'out' | 'in' | 'any'>('out')

  const [selectedTx, setSelectedTx] = useState<BankTransactionRow | null>(
    () =>
      initialTxId
        ? initialTransactions.find((t) => t.id === initialTxId) ?? null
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
            percent: totalOut > 0 ? Math.round((stat.amount / totalOut) * 100) : 0,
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
    const days: { key: string; label: string; inflow: number; outflow: number }[] =
      []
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

  const handleRefresh = () => {
    startTransition(async () => {
      const data = await getTransactionsDashboardData()
      setTransactions(data.transactions)
      setNotifications(data.notifications)
      setRules(data.rules)
      toast.success('Refreshed bank data')
    })
  }

  const handleCategoryChange = async (txId: string, category: string) => {
    setTransactions((prev) =>
      prev.map((t) =>
        t.id === txId
          ? { ...t, category, category_source: 'manual' }
          : t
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

  const handleAutoTagAll = () => {
    startTransition(async () => {
      const res = await autoTagUncategorizedTransactions()
      const fresh = await getTransactionsDashboardData()
      setTransactions(fresh.transactions)
      setNotifications(fresh.notifications)
      setRules(fresh.rules)
      toast.success(
        `Auto-tagged ${res.updatedCount} tx${res.backfilledBalances > 0 ? ` · synced ${res.backfilledBalances} balance(s)` : ''}`
      )
    })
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
    <div className={styles.page}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>Bank &amp; Cashflow</h1>
            <span
              className={`${styles.liveBadge} ${
                isLive ? '' : styles.liveBadgeOffline
              }`}
              title={
                isLive
                  ? 'Connected to Supabase Realtime'
                  : 'Realtime connecting or standby'
              }
            >
              <span className={styles.liveDot} />
              {isLive ? 'Live' : 'Sync'}
            </span>
          </div>
          <p className={styles.subtitle}>
            Real-time Vietcombank notification ledger &amp; audit trail
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => setShowBudgetsModal(true)}
          >
            Budgets ({budgets.length})
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => setShowRulesModal(true)}
          >
            Rules ({rules.length})
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={handleAutoTagAll}
            disabled={isPending}
          >
            Auto-Tag
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={handleRefresh}
            disabled={isPending}
          >
            {isPending ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={handleExportExcel}
          >
            Export Excel
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Inflow (Thu)</span>
          <span className={`${styles.kpiValue} ${styles.kpiValueIn}`}>
            +{formatVnd(kpis.inflow)}
          </span>
          <span className={styles.kpiMeta}>
            {kpis.inflowCount} incoming transfer{kpis.inflowCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Outflow (Chi)</span>
          <span className={`${styles.kpiValue} ${styles.kpiValueOut}`}>
            -{formatVnd(kpis.outflow)}
          </span>
          <span className={styles.kpiMeta}>
            {kpis.outflowCount} outgoing transfer{kpis.outflowCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Net Cashflow</span>
          <span
            className={`${styles.kpiValue} ${
              kpis.net >= 0 ? styles.kpiValueIn : styles.kpiValueOut
            }`}
          >
            {kpis.net >= 0 ? '+' : '-'}
            {formatVnd(Math.abs(kpis.net))}
          </span>
          <span className={styles.kpiMeta}>
            {periodTransactions.length} total in selected period
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Latest Balance</span>
          <span className={styles.kpiValue}>
            {kpis.latestBalance !== null ? formatVnd(kpis.latestBalance) : '—'}
          </span>
          <span className={styles.kpiMeta}>
            {kpis.latestBalance !== null
              ? `${kpis.latestBalanceAccount ?? 'VCB'} · ${formatDateTimeVn(kpis.latestBalanceAt)}`
              : 'Waiting for notification with balance'}
          </span>
        </div>
      </div>

      {/* 14-Day Cashflow Chart + Expense Breakdown */}
      <div className={styles.chartsRow}>
        <div className={styles.chartCard}>
          <div className={styles.chartHeader}>
            <h2 className={styles.chartTitle}>14-Day Cashflow (Inflow vs Outflow)</h2>
            <div className={styles.chartLegend}>
              <span className={styles.legendItem}>
                <span className={styles.legendSwatchIn} /> Inflow
              </span>
              <span className={styles.legendItem}>
                <span className={styles.legendSwatchOut} /> Outflow
              </span>
            </div>
          </div>

          <div className={styles.chartWrap}>
            <svg
              className={styles.chartSvg}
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
                stroke="rgba(51,65,85,0.7)"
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
                    style={{ cursor: 'pointer' }}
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

          <div className={styles.chartTooltip}>
            {hoveredDay ? (
              <>
                <strong>{hoveredDay.label}:</strong>
                <span style={{ color: '#22c55e' }}>
                  +{formatVnd(hoveredDay.inflow)}
                </span>
                <span style={{ color: '#f87171' }}>
                  -{formatVnd(hoveredDay.outflow)}
                </span>
                <span>
                  Net:{' '}
                  {hoveredDay.inflow - hoveredDay.outflow >= 0 ? '+' : '-'}
                  {formatVnd(Math.abs(hoveredDay.inflow - hoveredDay.outflow))}
                </span>
              </>
            ) : (
              <span>Hover over any day bar to inspect daily inflow &amp; outflow</span>
            )}
          </div>
        </div>

        <div className={styles.chartCard}>
          <div className={styles.chartHeader}>
            <h2 className={styles.chartTitle}>Expense Breakdown</h2>
            {categoryFilter !== 'all' && (
              <button
                type="button"
                className={styles.refBtn}
                onClick={() => setCategoryFilter('all')}
              >
                Clear filter
              </button>
            )}
          </div>

          {expenseBreakdown.items.length === 0 ? (
            <div className={styles.muted}>No outgoing expenses in selected period.</div>
          ) : (
            <div className={styles.breakdownList}>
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
                    className={`${styles.breakdownItem} ${
                      isActive ? styles.breakdownItemActive : ''
                    }`}
                    onClick={() =>
                      setCategoryFilter(isActive ? 'all' : item.category)
                    }
                  >
                    <div className={styles.breakdownTop}>
                      <span>
                        {item.meta.icon} {item.meta.label}{' '}
                        <span className={styles.muted}>({item.count})</span>
                      </span>
                      <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                        {formatVnd(item.amount)}
                        {item.budgetLimit
                          ? ` / ${formatVnd(item.budgetLimit)} (${item.budgetPct}%)`
                          : ` · ${item.percent}%`}
                      </span>
                    </div>
                    <div className={styles.breakdownBarBg}>
                      <div
                        className={styles.breakdownBarFill}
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
      </div>

      {/* Tabs */}
      <div className={styles.tabsBar}>
        <div className={styles.tabGroup}>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              activeTab === 'transactions' ? styles.tabBtnActive : ''
            }`}
            onClick={() => setActiveTab('transactions')}
          >
            Transactions
            <span className={styles.countPill}>{filteredTransactions.length}</span>
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              activeTab === 'notifications' ? styles.tabBtnActive : ''
            }`}
            onClick={() => setActiveTab('notifications')}
          >
            Notifications Log
            <span
              className={`${styles.countPill} ${
                failedCount > 0 ? styles.countPillAlert : ''
              }`}
            >
              {failedCount > 0 ? `${failedCount} failed` : notifications.length}
            </span>
          </button>
        </div>

        <div className={styles.searchRow}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder={
              activeTab === 'transactions'
                ? 'Search description, Ref, category...'
                : 'Search raw notification, app, error...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {activeTab === 'transactions' && (
            <select
              className={styles.selectInput}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
            >
              <option value="all">All Categories</option>
              {TRANSACTION_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.label}
                </option>
              ))}
            </select>
          )}
          {activeTab === 'transactions' && availableBanks.length > 0 && (
            <select
              className={styles.selectInput}
              value={bankFilter}
              onChange={(e) => setBankFilter(e.target.value)}
              aria-label="Filter by bank"
            >
              <option value="all">All Banks</option>
              {availableBanks.map((bank) => (
                <option key={bank} value={bank}>
                  {bank}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {activeTab === 'transactions' ? (
        <>
          <div className={styles.filtersBar}>
            <div className={styles.pillGroup}>
              {(
                [
                  ['all', 'All'],
                  ['in', 'Inflow (+)'],
                  ['out', 'Outflow (-)'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`${styles.filterPill} ${
                    directionFilter === val ? styles.filterPillActive : ''
                  }`}
                  onClick={() => setDirectionFilter(val)}
                >
                  {label}
                </button>
              ))}
              {uncategorizedCount > 0 && (
                <button
                  type="button"
                  className={`${styles.filterPill} ${
                    categoryFilter === 'uncategorized'
                      ? styles.filterPillActive
                      : ''
                  }`}
                  onClick={() =>
                    setCategoryFilter(
                      categoryFilter === 'uncategorized'
                        ? 'all'
                        : 'uncategorized'
                    )
                  }
                >
                  ❓ Uncategorized ({uncategorizedCount})
                </button>
              )}
            </div>

            <div className={styles.pillGroup}>
              {(
                [
                  ['today', 'Today'],
                  ['7d', '7 Days'],
                  ['this_month', 'This Month'],
                  ['last_month', 'Last Month'],
                  ['all', 'All Time'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`${styles.filterPill} ${
                    periodFilter === val ? styles.filterPillActive : ''
                  }`}
                  onClick={() => setPeriodFilter(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.tableCard}>
            <div className={styles.tableWrap}>
              {filteredTransactions.length === 0 ? (
                <div className={styles.emptyState}>
                  No transactions match the current filter.
                </div>
              ) : (
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th className={styles.colType}>Type</th>
                      <th className={`${styles.colCategory} ${styles.hideMobile}`}>Category</th>
                      <th className={`${styles.colTime} ${styles.hideMobile}`}>Time</th>
                      <th>Description</th>
                      <th className={`${styles.colRef} ${styles.hideMobile}`}>Reference</th>
                      <th className={styles.colAmount}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransactions.map((tx) => (
                      <tr
                        key={tx.id}
                        className={styles.txRow}
                        onClick={() => openTxDrawer(tx)}
                      >
                        <td>
                          <span
                            className={`${styles.dirBadge} ${
                              tx.direction === 'in'
                                ? styles.dirIn
                                : styles.dirOut
                            }`}
                          >
                            {tx.direction === 'in' ? '↓ IN' : '↑ OUT'}
                          </span>
                        </td>
                        <td className={styles.hideMobile} onClick={(e) => e.stopPropagation()}>
                          <select
                            className={styles.catSelect}
                            value={tx.category ?? 'uncategorized'}
                            aria-label="Transaction category"
                            onChange={(e) =>
                              handleCategoryChange(tx.id, e.target.value)
                            }
                          >
                            {TRANSACTION_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.icon} {c.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className={styles.hideMobile}>
                          <div className={styles.muted}>
                            {formatDateTimeVn(tx.transaction_at ?? tx.created_at)}
                          </div>
                          {tx.account_number && (
                            <div className={styles.muted} style={{ fontSize: '0.72rem', opacity: 0.75 }}>
                              {tx.account_number}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className={styles.descText} title={tx.description ?? undefined}>
                            {tx.description || (
                              <span className={styles.muted}>No description</span>
                            )}
                          </div>
                          {tx.note && (
                            <div
                              className={styles.muted}
                              style={{
                                marginTop: '0.2rem',
                                color: '#e2e8f0',
                                fontSize: '0.78rem',
                              }}
                            >
                              📝 {tx.note}
                            </div>
                          )}
                          <div
                            className={styles.showMobileOnly}
                            style={{ marginTop: '0.35rem' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                              <select
                                className={styles.catSelect}
                                style={{ fontSize: '0.72rem', padding: '0.16rem 0.4rem' }}
                                value={tx.category ?? 'uncategorized'}
                                aria-label="Transaction category mobile"
                                onChange={(e) =>
                                  handleCategoryChange(tx.id, e.target.value)
                                }
                              >
                                {TRANSACTION_CATEGORIES.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.icon} {c.label}
                                  </option>
                                ))}
                              </select>
                              <span className={styles.muted} style={{ fontSize: '0.72rem' }}>
                                {formatDateTimeVn(tx.transaction_at ?? tx.created_at)}
                              </span>
                            </div>
                          </div>
                          {(() => {
                            const billCode = tx.description?.match(
                              /\b(MDBILL[A-Z0-9]{6,12})\b/i
                            )?.[1]?.toUpperCase()
                            if (!billCode) return null
                            return (
                              <Link
                                href={`/bills?code=${encodeURIComponent(billCode)}`}
                                onClick={(e) => e.stopPropagation()}
                                className={styles.refBtn}
                                style={{
                                  marginTop: '0.25rem',
                                  textDecoration: 'none',
                                  color: '#bbf7d0',
                                  borderColor: 'rgba(34, 197, 94, 0.35)',
                                }}
                              >
                                View Bill ({billCode})
                              </Link>
                            )
                          })()}
                          {/\bMDPAY[A-Z0-9]{6,12}\b/i.test(tx.description ?? '') && (
                            <Link
                              href="/payroll"
                              onClick={(e) => e.stopPropagation()}
                              className={styles.refBtn}
                              style={{ marginTop: '0.25rem', textDecoration: 'none', color: '#c7d2fe', borderColor: 'rgba(129, 140, 248, 0.35)' }}
                            >
                              Payroll Match
                            </Link>
                          )}
                          {tx.direction === 'in' &&
                            (() => {
                              const matchedInv = unpaidInvoices.find((inv) => {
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
                              if (!matchedInv) return null
                              return (
                                <button
                                  type="button"
                                  className={styles.refBtn}
                                  style={{
                                    marginTop: '0.25rem',
                                    color: '#fde68a',
                                    borderColor: 'rgba(251, 191, 36, 0.45)',
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation()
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
                              )
                            })()}
                        </td>
                        <td className={styles.hideMobile}>
                          {tx.reference ? (
                            <button
                              type="button"
                              className={styles.refBtn}
                              style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}
                              onClick={(e) => {
                                e.stopPropagation()
                                handleCopy(tx.reference!, 'reference')
                              }}
                              title="Click to copy reference"
                            >
                              {tx.reference}
                            </button>
                          ) : (
                            <span className={styles.muted}>—</span>
                          )}
                        </td>
                        <td
                          className={`${styles.amountCell} ${
                            tx.direction === 'in'
                              ? styles.kpiValueIn
                              : styles.kpiValueOut
                          }`}
                        >
                          {tx.direction === 'in' ? '+' : '-'}
                          {formatVnd(tx.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className={styles.filtersBar}>
            <div className={styles.pillGroup}>
              {(
                [
                  ['all', 'All'],
                  ['processed', 'Processed'],
                  ['duplicate', 'Duplicate'],
                  ['ignored', 'Ignored'],
                  ['failed', 'Failed'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`${styles.filterPill} ${
                    notifStatusFilter === val ? styles.filterPillActive : ''
                  }`}
                  onClick={() => setNotifStatusFilter(val)}
                >
                  {label}
                </button>
              ))}
            </div>

            {failedCount > 0 && (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={handleReparseAllFailed}
                disabled={isPending}
              >
                {isPending
                  ? 'Reparsing...'
                  : `Reparse All Failed (${failedCount})`}
              </button>
            )}
          </div>

          <div className={styles.tableCard}>
            <div className={styles.tableWrap}>
              {filteredNotifications.length === 0 ? (
                <div className={styles.emptyState}>
                  No notifications match the current filter.
                </div>
              ) : (
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th className={styles.hideMobile}>App</th>
                      <th className={styles.hideMobile}>Received</th>
                      <th>Notification Content</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredNotifications.map((notif) => {
                      const statusClass =
                        notif.processing_status === 'processed'
                          ? styles.statusProcessed
                          : notif.processing_status === 'duplicate'
                            ? styles.statusDuplicate
                            : notif.processing_status === 'ignored'
                              ? styles.statusIgnored
                              : notif.processing_status === 'failed'
                                ? styles.statusFailed
                                : styles.statusPending

                      return (
                        <tr key={notif.id}>
                          <td>
                            <span
                              className={`${styles.statusBadge} ${statusClass}`}
                            >
                              {notif.processing_status}
                            </span>
                          </td>
                          <td className={styles.hideMobile}>
                            <span className={styles.muted}>{notif.app}</span>
                          </td>
                          <td className={styles.hideMobile}>
                            <span className={styles.muted}>
                              {formatDateTimeVn(
                                notif.received_at ?? notif.created_at
                              )}
                            </span>
                          </td>
                          <td>
                            <div
                              className={`${styles.showMobileOnly} ${styles.muted}`}
                              style={{ fontSize: '0.72rem', marginBottom: '0.2rem' }}
                            >
                              {notif.app} ·{' '}
                              {formatDateTimeVn(
                                notif.received_at ?? notif.created_at
                              )}
                            </div>
                            <div className={styles.notifText}>
                              {notif.notification}
                            </div>
                            {notif.parse_error && (
                              <div
                                className={styles.muted}
                                style={{ marginTop: '0.25rem' }}
                              >
                                Note: {notif.parse_error}
                              </div>
                            )}
                          </td>
                          <td>
                            <div
                              style={{
                                display: 'flex',
                                gap: '0.4rem',
                                flexWrap: 'wrap',
                              }}
                            >
                              <button
                                type="button"
                                className={styles.refBtn}
                                onClick={() =>
                                  handleCopy(notif.notification, 'notification')
                                }
                              >
                                Copy
                              </button>
                              {notif.processing_status === 'failed' && (
                                <button
                                  type="button"
                                  className={styles.btnPrimary}
                                  style={{ padding: '0.22rem 0.6rem', fontSize: '0.75rem' }}
                                  onClick={() => handleReparseOne(notif.id)}
                                  disabled={reparsingId === notif.id}
                                >
                                  {reparsingId === notif.id
                                    ? 'Reparsing...'
                                    : 'Reparse'}
                                </button>
                              )}
                              {notif.transaction_id && (
                                <button
                                  type="button"
                                  className={styles.refBtn}
                                  onClick={() => {
                                    const tx = transactions.find(
                                      (t) => t.id === notif.transaction_id
                                    )
                                    if (tx) openTxDrawer(tx)
                                  }}
                                >
                                  View Tx
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}

      {/* Transaction Detail Drawer */}
      {selectedTx && (
        <div
          className={styles.drawerBackdrop}
          onClick={() => setSelectedTx(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Transaction details"
        >
          <div
            className={styles.drawerPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.drawerHeader}>
              <h2 className={styles.drawerTitle}>Transaction Details</h2>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setSelectedTx(null)}
                aria-label="Close drawer"
              >
                ×
              </button>
            </div>

            <div className={styles.detailList}>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Amount</span>
                <span
                  className={`${styles.kpiValue} ${
                    selectedTx.direction === 'in'
                      ? styles.kpiValueIn
                      : styles.kpiValueOut
                  }`}
                >
                  {selectedTx.direction === 'in' ? '+' : '-'}
                  {formatVnd(selectedTx.amount)}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  Category ({selectedTx.category_source || 'auto'})
                </span>
                <select
                  className={styles.catSelect}
                  style={{ padding: '0.45rem 0.7rem', fontSize: '0.86rem' }}
                  value={selectedTx.category ?? 'uncategorized'}
                  onChange={(e) =>
                    handleCategoryChange(selectedTx.id, e.target.value)
                  }
                >
                  {TRANSACTION_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Bank &amp; Account</span>
                <span className={styles.detailValue}>
                  {selectedTx.bank_app} · {selectedTx.account_number || '—'}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Transaction Time</span>
                <span className={styles.detailValue}>
                  {formatDateTimeVn(
                    selectedTx.transaction_at ?? selectedTx.created_at
                  )}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Reference</span>
                <span className={styles.detailValue}>
                  {selectedTx.reference || '—'}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Ending Balance</span>
                <span className={styles.detailValue}>
                  {selectedTx.balance !== null
                    ? formatVnd(selectedTx.balance)
                    : '—'}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Description</span>
                <span className={styles.detailValue}>
                  {selectedTx.description || '—'}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Note</span>
                <form
                  onSubmit={handleSaveNote}
                  style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}
                >
                  <textarea
                    rows={2}
                    className={styles.rawBox}
                    style={{
                      width: '100%',
                      resize: 'vertical',
                      fontFamily: 'inherit',
                      outline: 'none',
                    }}
                    placeholder="Add a personal note (e.g. Lunch with team)..."
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="submit"
                      className={styles.btnPrimary}
                      style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem' }}
                      disabled={savingNote}
                    >
                      {savingNote ? 'Saving...' : 'Save Note'}
                    </button>
                  </div>
                </form>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  Raw Notification Source
                </span>
                <div className={styles.rawBox}>
                  {linkedNotification
                    ? linkedNotification.notification
                    : 'Raw notification not in recent cache'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Monthly Budgets Modal */}
      {showBudgetsModal && (
        <ModalOverlay onClose={() => setShowBudgetsModal(false)}>
          <div className={styles.modalBox}>
            <div className={styles.drawerHeader}>
              <h2 className={styles.drawerTitle}>Monthly Category Budgets</h2>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setShowBudgetsModal(false)}
              >
                ×
              </button>
            </div>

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
              style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}
            >
              <select
                className={styles.selectInput}
                value={budgetCat}
                onChange={(e) => setBudgetCat(e.target.value)}
              >
                {TRANSACTION_CATEGORIES.filter(
                  (c) => c.id !== 'uncategorized' && c.id !== 'income'
                ).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.label}
                  </option>
                ))}
              </select>
              <input
                required
                inputMode="numeric"
                className={styles.searchInput}
                style={{ flex: 1, minWidth: '140px' }}
                placeholder="Monthly limit (e.g. 5.000.000)"
                value={budgetAmountInput}
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, '')
                  setBudgetAmountInput(
                    d ? new Intl.NumberFormat('vi-VN').format(Number(d)) : ''
                  )
                }}
              />
              <button
                type="submit"
                className={styles.btnPrimary}
                disabled={isPending}
              >
                Save
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {budgets.length === 0 ? (
                <div className={styles.muted}>No monthly budgets set yet.</div>
              ) : (
                budgets.map((b) => {
                  const meta = getCategoryMeta(b.category)
                  return (
                    <div key={b.category} className={styles.ruleRow}>
                      <span>
                        {meta.icon} {meta.label}:{' '}
                        <strong>{formatVnd(b.monthly_limit)}</strong>/mo
                      </span>
                      <button
                        type="button"
                        className={styles.refBtn}
                        onClick={() =>
                          startTransition(async () => {
                            await deleteCategoryBudget(b.category)
                            setBudgets((prev) =>
                              prev.filter((x) => x.category !== b.category)
                            )
                            toast.info('Budget removed')
                          })
                        }
                      >
                        Del
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Category Rules Modal */}
      {showRulesModal && (
        <ModalOverlay onClose={() => setShowRulesModal(false)}>
          <div className={styles.modalBox}>
            <div className={styles.drawerHeader}>
              <h2 className={styles.drawerTitle}>Auto-Category Rules</h2>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setShowRulesModal(false)}
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleCreateRule}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
            >
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <input
                  required
                  className={styles.searchInput}
                  style={{ flex: 1, minWidth: '150px' }}
                  placeholder="Keyword (e.g. shopee, grab, highlands)"
                  value={newRuleKeyword}
                  onChange={(e) => setNewRuleKeyword(e.target.value)}
                />
                <select
                  className={styles.selectInput}
                  value={newRuleCategory}
                  onChange={(e) => setNewRuleCategory(e.target.value)}
                >
                  {TRANSACTION_CATEGORIES.filter(
                    (c) => c.id !== 'uncategorized'
                  ).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.label}
                    </option>
                  ))}
                </select>
                <select
                  className={styles.selectInput}
                  value={newRuleDirection}
                  onChange={(e) =>
                    setNewRuleDirection(
                      e.target.value as 'out' | 'in' | 'any'
                    )
                  }
                >
                  <option value="out">Outflow</option>
                  <option value="in">Inflow</option>
                  <option value="any">Any</option>
                </select>
              </div>
              <button
                type="submit"
                className={styles.btnPrimary}
                style={{ justifyContent: 'center' }}
                disabled={isPending}
              >
                Add Rule &amp; Apply to Past Transactions
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {rules.length === 0 ? (
                <div className={styles.muted}>
                  No custom DB rules loaded (built-in Vietnam merchant dictionary is active).
                </div>
              ) : (
                rules.map((rule) => {
                  const meta = getCategoryMeta(rule.category)
                  return (
                    <div key={rule.id} className={styles.ruleRow}>
                      <div>
                        <code>{rule.keyword}</code>{' '}
                        <span className={styles.muted}>
                          ({rule.match_direction}) → {meta.icon} {meta.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        className={styles.refBtn}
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
                      >
                        Del
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  )
}
