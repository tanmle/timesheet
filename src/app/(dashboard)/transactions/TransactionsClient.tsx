'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { createClient } from '@/utils/supabase/client'
import {
  getTransactionsDashboardData,
  reparseAllFailedNotifications,
  reparseNotification,
} from './actions'
import type { BankNotificationRow, BankTransactionRow } from './types'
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
  initialTxId,
}: {
  initialTransactions: BankTransactionRow[]
  initialNotifications: BankNotificationRow[]
  initialTxId?: string
}) {
  const [transactions, setTransactions] =
    useState<BankTransactionRow[]>(initialTransactions)
  const [notifications, setNotifications] =
    useState<BankNotificationRow[]>(initialNotifications)

  const [activeTab, setActiveTab] = useState<ActiveTab>('transactions')
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all')
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('this_month')
  const [bankFilter, setBankFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [notifStatusFilter, setNotifStatusFilter] =
    useState<NotifStatusFilter>('all')

  const [selectedTx, setSelectedTx] = useState<BankTransactionRow | null>(
    () =>
      initialTxId
        ? initialTransactions.find((t) => t.id === initialTxId) ?? null
        : null
  )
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
      if (!q) return true
      return (
        (t.description ?? '').toLowerCase().includes(q) ||
        (t.reference ?? '').toLowerCase().includes(q) ||
        (t.account_number ?? '').toLowerCase().includes(q) ||
        String(t.amount).includes(q)
      )
    })
  }, [periodTransactions, directionFilter, searchQuery])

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
      toast.success('Refreshed bank data')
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
      Amount_VND: t.amount,
      Account: t.account_number ?? '',
      Balance_VND: t.balance ?? '',
      Reference: t.reference ?? '',
      Description: t.description ?? '',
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

      {/* 14-Day Cashflow Chart */}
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
                ? 'Search description, Ref, account...'
                : 'Search raw notification, app, error...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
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
                      <th>Type</th>
                      <th>Time (UTC+7)</th>
                      <th>Description</th>
                      <th>Reference</th>
                      <th>Account</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransactions.map((tx) => (
                      <tr
                        key={tx.id}
                        className={styles.txRow}
                        onClick={() => setSelectedTx(tx)}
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
                        <td className={styles.muted}>
                          {formatDateTimeVn(tx.transaction_at ?? tx.created_at)}
                        </td>
                        <td>
                          <div className={styles.descText}>
                            {tx.description || (
                              <span className={styles.muted}>No description</span>
                            )}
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
                        </td>
                        <td>
                          {tx.reference ? (
                            <button
                              type="button"
                              className={styles.refBtn}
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
                        <td className={styles.muted}>
                          {tx.account_number || tx.bank_app}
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
                      <th>App</th>
                      <th>Received</th>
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
                          <td className={styles.muted}>{notif.app}</td>
                          <td className={styles.muted}>
                            {formatDateTimeVn(
                              notif.received_at ?? notif.created_at
                            )}
                          </td>
                          <td>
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
                                    if (tx) setSelectedTx(tx)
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
    </div>
  )
}
