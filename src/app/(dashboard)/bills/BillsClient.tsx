'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import ModalOverlay from '@/components/ModalOverlay'
import { createClient } from '@/utils/supabase/client'
import { getVietQRUrl, VIETQR_BANKS } from '@/utils/vietqr'
import {
  cancelBill,
  createBill,
  deletePayee,
  duplicateBillNextMonth,
  getBillsDashboardData,
  markBillPaidManually,
  savePayee,
  togglePayeeFavorite,
} from './actions'
import type { BankPayeeRow, PayeeCategory, PaymentBillRow } from './types'
import styles from './Bills.module.css'

type ActiveTab = 'bills' | 'payees'
type BillFilter = 'all' | 'unpaid' | 'overdue' | 'paid' | 'cancelled'

interface VietQrBankOption {
  code: string
  shortName: string
  name: string
}

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} ₫`
}

function formatVndInput(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  return new Intl.NumberFormat('vi-VN').format(Number(digits))
}

function parseVndInput(formatted: string): number {
  const digits = formatted.replace(/\D/g, '')
  return digits ? Number(digits) : 0
}

function getTodayVn(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function isBillOverdue(bill: PaymentBillRow, todayKey: string): boolean {
  return (
    bill.status === 'unpaid' &&
    Boolean(bill.due_date) &&
    bill.due_date! < todayKey
  )
}

function isDueSoon(bill: PaymentBillRow, todayKey: string): boolean {
  if (bill.status !== 'unpaid' || !bill.due_date) return false
  if (bill.due_date < todayKey) return false
  const due = new Date(`${bill.due_date}T00:00:00Z`).getTime()
  const today = new Date(`${todayKey}T00:00:00Z`).getTime()
  const diffDays = (due - today) / (24 * 60 * 60 * 1000)
  return diffDays <= 7
}

interface QuickPayCommandDraft {
  quickPayId: string | null
  bankCode: string | null
  accountNumber: string | null
  amountVND: number | null
  note: string | null
  auto: boolean
}

export default function BillsClient({
  initialBills,
  initialPayees,
  initialSearchCode,
  initialQuickPayId,
  initialCommandDraft,
}: {
  initialBills: PaymentBillRow[]
  initialPayees: BankPayeeRow[]
  initialSearchCode?: string
  initialQuickPayId?: string
  initialCommandDraft?: QuickPayCommandDraft
}) {
  const [bills, setBills] = useState<PaymentBillRow[]>(initialBills)
  const [payees, setPayees] = useState<BankPayeeRow[]>(initialPayees)
  const [banks, setBanks] = useState<VietQrBankOption[]>(
    VIETQR_BANKS.map((b) => ({ code: b.code, shortName: b.name, name: b.name }))
  )
  const [isLive, setIsLive] = useState(false)
  const [activeTab, setActiveTab] = useState<ActiveTab>('bills')
  const [billFilter, setBillFilter] = useState<BillFilter>(
    initialSearchCode ? 'all' : 'unpaid'
  )
  const [searchQuery, setSearchQuery] = useState(initialSearchCode ?? '')
  const [isPending, startTransition] = useTransition()

  const isPrefilledNewStk = Boolean(
    !initialCommandDraft?.auto &&
      initialCommandDraft?.accountNumber &&
      initialCommandDraft?.amountVND
  )

  // Modals
  const [payingBill, setPayingBill] = useState<PaymentBillRow | null>(null)
  const [creatingAutoQr, setCreatingAutoQr] = useState(() => {
    if (!initialCommandDraft?.auto || !initialCommandDraft?.amountVND) return false
    const hasPayee = Boolean(
      initialCommandDraft.quickPayId &&
        initialPayees.some((p) => p.id === initialCommandDraft.quickPayId)
    )
    const hasBankAndAcc = Boolean(
      initialCommandDraft.bankCode && initialCommandDraft.accountNumber
    )
    return hasPayee || hasBankAndAcc
  })
  const [qrError, setQrError] = useState(false)
  const [showCreateBill, setShowCreateBill] = useState(isPrefilledNewStk)
  const [editingPayee, setEditingPayee] = useState<BankPayeeRow | null>(null)
  const [showPayeeModal, setShowPayeeModal] = useState(false)
  const [quickPayPayee, setQuickPayPayee] = useState<BankPayeeRow | null>(
    () =>
      !initialCommandDraft?.auto && initialQuickPayId
        ? initialPayees.find((p) => p.id === initialQuickPayId) ?? null
        : null
  )
  const [quickPayAmount, setQuickPayAmount] = useState('')
  const [quickPayTitle, setQuickPayTitle] = useState(() => {
    const found = initialQuickPayId
      ? initialPayees.find((p) => p.id === initialQuickPayId)
      : null
    return found ? found.default_note || found.alias : ''
  })

  // Create Bill form state
  const [selectedPayeeId, setSelectedPayeeId] = useState('')
  const [billTitle, setBillTitle] = useState(() =>
    isPrefilledNewStk
      ? initialCommandDraft?.note ||
        `Transfer ${initialCommandDraft?.accountNumber}`
      : ''
  )
  const [billAmount, setBillAmount] = useState(() =>
    isPrefilledNewStk && initialCommandDraft?.amountVND
      ? formatVndInput(String(initialCommandDraft.amountVND))
      : ''
  )
  const [billBankCode, setBillBankCode] = useState(
    () => initialCommandDraft?.bankCode || 'VCB'
  )
  const [billBankName, setBillBankName] = useState('Vietcombank')
  const [billAccountNumber, setBillAccountNumber] = useState(() =>
    isPrefilledNewStk ? initialCommandDraft?.accountNumber || '' : ''
  )
  const [billAccountName, setBillAccountName] = useState('')
  const [billNote, setBillNote] = useState(() =>
    isPrefilledNewStk ? initialCommandDraft?.note || '' : ''
  )
  const [billDueDate, setBillDueDate] = useState('')
  const [billRecurring, setBillRecurring] = useState(false)
  const [saveNewPayee, setSaveNewPayee] = useState(true)
  const [newPayeeAlias, setNewPayeeAlias] = useState('')
  const [newPayeeCategory, setNewPayeeCategory] =
    useState<PayeeCategory>('other')

  const autoRanRef = useRef(false)
  useEffect(() => {
    if (autoRanRef.current) return
    if (!initialCommandDraft) return
    const hasAuto =
      initialCommandDraft.auto &&
      initialCommandDraft.amountVND &&
      initialCommandDraft.amountVND > 0
    const hasPrefill = Boolean(
      initialCommandDraft.accountNumber || initialCommandDraft.quickPayId
    )
    if (!hasAuto && !hasPrefill) return

    autoRanRef.current = true
    toast.dismiss('quick-pay-nav')
    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        window.history.replaceState(window.history.state, '', '/bills')
      })
    }

    if (!hasAuto) return

    const amountVND = initialCommandDraft.amountVND!
    const matchedPayee = initialCommandDraft.quickPayId
      ? initialPayees.find((p) => p.id === initialCommandDraft.quickPayId)
      : null

    if (matchedPayee) {
      const title =
        initialCommandDraft.note?.trim() ||
        matchedPayee.default_note ||
        `Pay ${matchedPayee.alias}`
      createBill({
        payee_id: matchedPayee.id,
        title,
        amount: amountVND,
        bank_code: matchedPayee.bank_code,
        bank_name: matchedPayee.bank_name,
        account_number: matchedPayee.account_number,
        account_name: matchedPayee.account_name,
        transfer_note: initialCommandDraft.note?.trim() || title,
        due_date: getTodayVn(),
        is_recurring: false,
      }).then((res) => {
        setCreatingAutoQr(false)
        if (!res.ok) {
          toast.error(res.error)
          return
        }
        setBills((prev) => [res.bill, ...prev])
        setQrError(false)
        setPayingBill(res.bill)
        toast.success(`QR ready (${res.bill.payment_code})`)
      })
      return
    }

    if (initialCommandDraft.bankCode && initialCommandDraft.accountNumber) {
      const title =
        initialCommandDraft.note?.trim() ||
        `Transfer ${initialCommandDraft.accountNumber}`
      createBill({
        payee_id: null,
        title,
        amount: amountVND,
        bank_code: initialCommandDraft.bankCode,
        bank_name: initialCommandDraft.bankCode,
        account_number: initialCommandDraft.accountNumber,
        account_name: null,
        transfer_note: initialCommandDraft.note?.trim() || title,
        due_date: getTodayVn(),
        is_recurring: false,
        save_payee: false,
      }).then((res) => {
        setCreatingAutoQr(false)
        if (!res.ok) {
          toast.error(res.error)
          return
        }
        setBills((prev) => [res.bill, ...prev])
        setQrError(false)
        setPayingBill(res.bill)
        toast.success(`QR ready (${res.bill.payment_code})`)
      })
      return
    }
  }, [initialCommandDraft, initialPayees])

  // Payee Modal form state
  const [payeeAlias, setPayeeAlias] = useState('')
  const [payeeAccountName, setPayeeAccountName] = useState('')
  const [payeeBankCode, setPayeeBankCode] = useState('VCB')
  const [payeeBankName, setPayeeBankName] = useState('Vietcombank')
  const [payeeAccountNumber, setPayeeAccountNumber] = useState('')
  const [payeeCategory, setPayeeCategory] = useState<PayeeCategory>('other')
  const [payeeDefaultNote, setPayeeDefaultNote] = useState('')
  const [payeeFavorite, setPayeeFavorite] = useState(false)

  // Fetch full VietQR bank list for convenience
  useEffect(() => {
    let active = true
    fetch('https://api.vietqr.io/v2/banks')
      .then((res) => res.json())
      .then((json) => {
        if (!active || !Array.isArray(json?.data)) return
        const mapped: VietQrBankOption[] = json.data.map(
          (b: { code: string; shortName: string; name: string }) => ({
            code: b.code,
            shortName: b.shortName,
            name: b.name,
          })
        )
        if (mapped.length > 0) setBanks(mapped)
      })
      .catch(() => {
        // Keep built-in VIETQR_BANKS fallback
      })
    return () => {
      active = false
    }
  }, [])

  // Realtime sync for payment_bills (auto-mark-paid)
  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel('bills-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payment_bills' },
        (payload) => {
          const row = payload.new as PaymentBillRow
          if (!row?.id) return
          const normalized: PaymentBillRow = {
            ...row,
            amount: Number(row.amount),
          }
          setBills((prev) => {
            const idx = prev.findIndex((b) => b.id === normalized.id)
            if (idx === -1) return [normalized, ...prev]
            const next = [...prev]
            next[idx] = normalized
            return next
          })
          setPayingBill((current) => {
            if (current?.id === normalized.id && normalized.status === 'paid') {
              toast.success(
                `Bill "${normalized.title}" auto-marked PAID via VCB!`
              )
              return null
            }
            return current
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

  const todayKey = useMemo(() => getTodayVn(), [])

  const favoritePayees = useMemo(
    () => payees.filter((p) => p.is_favorite),
    [payees]
  )

  const kpis = useMemo(() => {
    const monthPrefix = todayKey.slice(0, 7)
    let unpaidTotal = 0
    let unpaidCount = 0
    let overdueCount = 0
    let dueSoonCount = 0
    let paidMonthTotal = 0
    let paidMonthCount = 0

    for (const b of bills) {
      if (b.status === 'unpaid') {
        unpaidTotal += b.amount
        unpaidCount += 1
        if (isBillOverdue(b, todayKey)) overdueCount += 1
        else if (isDueSoon(b, todayKey)) dueSoonCount += 1
      } else if (
        b.status === 'paid' &&
        (b.paid_at ?? b.created_at).slice(0, 7) === monthPrefix
      ) {
        paidMonthTotal += b.amount
        paidMonthCount += 1
      }
    }

    return {
      unpaidTotal,
      unpaidCount,
      overdueCount,
      dueSoonCount,
      paidMonthTotal,
      paidMonthCount,
    }
  }, [bills, todayKey])

  const payeeStats = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>()
    for (const b of bills) {
      if (b.status !== 'paid' || !b.payee_id) continue
      const cur = map.get(b.payee_id) ?? { total: 0, count: 0 }
      cur.total += b.amount
      cur.count += 1
      map.set(b.payee_id, cur)
    }
    return map
  }, [bills])

  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return bills.filter((b) => {
      if (billFilter === 'unpaid' && b.status !== 'unpaid') return false
      if (billFilter === 'overdue' && !isBillOverdue(b, todayKey)) return false
      if (billFilter === 'paid' && b.status !== 'paid') return false
      if (billFilter === 'cancelled' && b.status !== 'cancelled') return false
      if (!q) return true
      return (
        b.title.toLowerCase().includes(q) ||
        b.account_number.toLowerCase().includes(q) ||
        (b.account_name ?? '').toLowerCase().includes(q) ||
        b.payment_code.toLowerCase().includes(q)
      )
    })
  }, [bills, billFilter, searchQuery, todayKey])

  const filteredPayees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return payees
    return payees.filter(
      (p) =>
        p.alias.toLowerCase().includes(q) ||
        p.account_number.toLowerCase().includes(q) ||
        (p.account_name ?? '').toLowerCase().includes(q) ||
        p.bank_code.toLowerCase().includes(q)
    )
  }, [payees, searchQuery])

  const refreshData = async () => {
    const fresh = await getBillsDashboardData()
    setBills(fresh.bills)
    setPayees(fresh.payees)
  }

  const openCreateBillWithPayee = (payee?: BankPayeeRow) => {
    if (payee) {
      setSelectedPayeeId(payee.id)
      setBillTitle(payee.default_note || payee.alias)
      setBillBankCode(payee.bank_code)
      setBillBankName(payee.bank_name)
      setBillAccountNumber(payee.account_number)
      setBillAccountName(payee.account_name ?? '')
      setBillNote(payee.default_note || payee.alias)
      setSaveNewPayee(false)
    } else {
      setSelectedPayeeId('')
      setBillTitle('')
      setBillBankCode('VCB')
      setBillBankName('Vietcombank')
      setBillAccountNumber('')
      setBillAccountName('')
      setBillNote('')
      setSaveNewPayee(true)
    }
    setBillAmount('')
    setBillDueDate('')
    setBillRecurring(false)
    setNewPayeeAlias('')
    setNewPayeeCategory('other')
    setShowCreateBill(true)
  }

  const openPayeeForm = (payee?: BankPayeeRow) => {
    if (payee) {
      setEditingPayee(payee)
      setPayeeAlias(payee.alias)
      setPayeeAccountName(payee.account_name ?? '')
      setPayeeBankCode(payee.bank_code)
      setPayeeBankName(payee.bank_name)
      setPayeeAccountNumber(payee.account_number)
      setPayeeCategory(payee.category)
      setPayeeDefaultNote(payee.default_note ?? '')
      setPayeeFavorite(payee.is_favorite)
    } else {
      setEditingPayee(null)
      setPayeeAlias('')
      setPayeeAccountName('')
      setPayeeBankCode('VCB')
      setPayeeBankName('Vietcombank')
      setPayeeAccountNumber('')
      setPayeeCategory('other')
      setPayeeDefaultNote('')
      setPayeeFavorite(false)
    }
    setShowPayeeModal(true)
  }

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`Copied ${label}`)
    } catch {
      toast.error('Failed to copy')
    }
  }

  const handleSubmitBill = async (e: React.FormEvent) => {
    e.preventDefault()
    const amountNum = parseVndInput(billAmount)
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error('Please enter a valid positive amount')
      return
    }
    startTransition(async () => {
      const res = await createBill({
        payee_id: selectedPayeeId || null,
        title: billTitle,
        amount: amountNum,
        bank_code: billBankCode,
        bank_name: billBankName,
        account_number: billAccountNumber,
        account_name: billAccountName || null,
        transfer_note: billNote || billTitle,
        due_date: billDueDate || null,
        is_recurring: billRecurring,
        save_payee: !selectedPayeeId && saveNewPayee,
        payee_alias: newPayeeAlias || billTitle,
        payee_category: newPayeeCategory,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      await refreshData()
      setShowCreateBill(false)
      setQrError(false)
      setPayingBill(res.bill)
      toast.success(`Bill created (${res.bill.payment_code})`)
    })
  }

  const handleSubmitPayee = async (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await savePayee({
        id: editingPayee?.id,
        alias: payeeAlias,
        account_name: payeeAccountName || null,
        bank_code: payeeBankCode,
        bank_name: payeeBankName,
        account_number: payeeAccountNumber,
        category: payeeCategory,
        default_note: payeeDefaultNote || null,
        is_favorite: payeeFavorite,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      await refreshData()
      setShowPayeeModal(false)
      toast.success(editingPayee ? 'Updated payee' : 'Saved new payee')
    })
  }

  const handleQuickPaySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickPayPayee) return
    const amountNum = parseVndInput(quickPayAmount)
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error('Please enter a valid positive amount')
      return
    }
    startTransition(async () => {
      const title = quickPayTitle.trim() || `Pay ${quickPayPayee.alias}`
      const res = await createBill({
        payee_id: quickPayPayee.id,
        title,
        amount: amountNum,
        bank_code: quickPayPayee.bank_code,
        bank_name: quickPayPayee.bank_name,
        account_number: quickPayPayee.account_number,
        account_name: quickPayPayee.account_name,
        transfer_note: quickPayPayee.default_note || title,
        due_date: todayKey,
        is_recurring: false,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      await refreshData()
      setQuickPayPayee(null)
      setQrError(false)
      setPayingBill(res.bill)
    })
  }

  return (
    <div className={styles.page}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>Bills &amp; Payees</h1>
            <span
              className={`${styles.liveBadge} ${
                isLive ? '' : styles.liveBadgeOffline
              }`}
            >
              <span className={styles.liveDot} />
              {isLive ? 'Live Auto-Paid' : 'Sync'}
            </span>
          </div>
          <p className={styles.subtitle}>
            Save bank accounts, create bills, scan VietQR &amp; auto-mark paid via VCB
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => openPayeeForm()}
          >
            + Save STK
          </button>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={() => openCreateBillWithPayee()}
          >
            + Create Bill
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Unpaid Bills</span>
          <span className={`${styles.kpiValue} ${styles.kpiValueWarn}`}>
            {formatVnd(kpis.unpaidTotal)}
          </span>
          <span className={styles.kpiMeta}>
            {kpis.unpaidCount} pending bill{kpis.unpaidCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Overdue / Due Soon</span>
          <span
            className={`${styles.kpiValue} ${
              kpis.overdueCount > 0 ? styles.kpiValueDanger : ''
            }`}
          >
            {kpis.overdueCount} overdue
          </span>
          <span className={styles.kpiMeta}>
            {kpis.dueSoonCount} due within 7 days
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Paid This Month</span>
          <span className={`${styles.kpiValue} ${styles.kpiValueSuccess}`}>
            {formatVnd(kpis.paidMonthTotal)}
          </span>
          <span className={styles.kpiMeta}>
            {kpis.paidMonthCount} bill{kpis.paidMonthCount === 1 ? '' : 's'} settled
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Saved Payees (STK)</span>
          <span className={styles.kpiValue}>{payees.length}</span>
          <span className={styles.kpiMeta}>
            {favoritePayees.length} pinned favorite{favoritePayees.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Favorite Quick-Pay Chips */}
      {favoritePayees.length > 0 && (
        <div className={styles.favBar}>
          <span className={styles.favLabel}>Quick Pay:</span>
          {favoritePayees.map((p) => (
            <button
              key={p.id}
              type="button"
              className={styles.favChip}
              onClick={() => {
                setQuickPayPayee(p)
                setQuickPayAmount('')
                setQuickPayTitle(p.default_note || p.alias)
              }}
            >
              ★ {p.alias} ({p.bank_code})
            </button>
          ))}
        </div>
      )}

      {/* Tabs & Search */}
      <div className={styles.tabsBar}>
        <div className={styles.tabGroup}>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              activeTab === 'bills' ? styles.tabBtnActive : ''
            }`}
            onClick={() => setActiveTab('bills')}
          >
            Bills Queue
            <span className={styles.countPill}>{filteredBills.length}</span>
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              activeTab === 'payees' ? styles.tabBtnActive : ''
            }`}
            onClick={() => setActiveTab('payees')}
          >
            Saved Payees (STK)
            <span className={styles.countPill}>{payees.length}</span>
          </button>
        </div>

        <input
          type="search"
          className={styles.searchInput}
          placeholder={
            activeTab === 'bills'
              ? 'Search title, STK, MDBILL code...'
              : 'Search alias, bank, STK...'
          }
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {activeTab === 'bills' ? (
        <>
          <div className={styles.pillGroup}>
            {(
              [
                ['unpaid', 'Unpaid'],
                ['overdue', 'Overdue'],
                ['paid', 'Paid'],
                ['cancelled', 'Cancelled'],
                ['all', 'All'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`${styles.filterPill} ${
                  billFilter === val ? styles.filterPillActive : ''
                }`}
                onClick={() => setBillFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={styles.tableCard}>
            <div className={styles.tableWrap}>
              {filteredBills.length === 0 ? (
                <div className={styles.emptyState}>
                  No bills in this view. Click &ldquo;+ Create Bill&rdquo; to add one.
                </div>
              ) : (
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Bill</th>
                      <th className={styles.hideMobile}>Recipient (STK)</th>
                      <th className={styles.hideMobile}>Due Date</th>
                      <th className={styles.hideMobile}>Status</th>
                      <th>Amount</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBills.map((bill) => {
                      const overdue = isBillOverdue(bill, todayKey)
                      return (
                        <tr key={bill.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{bill.title}</div>
                            <div className={styles.muted}>
                              <code>{bill.payment_code}</code>
                              {bill.is_recurring ? ' · Monthly' : ''}
                            </div>
                            <div
                              className={`${styles.showMobileOnly} ${styles.muted}`}
                              style={{ marginTop: '0.25rem', fontSize: '0.74rem' }}
                            >
                              {bill.bank_code} · {bill.account_number}
                              {bill.due_date ? ` · Due ${bill.due_date}` : ''}
                              <div style={{ marginTop: '0.2rem' }}>
                                <span
                                  className={`${styles.badge} ${
                                    bill.status === 'paid'
                                      ? styles.badgePaid
                                      : bill.status === 'cancelled'
                                        ? styles.badgeCancelled
                                        : overdue
                                          ? styles.badgeOverdue
                                          : styles.badgeUnpaid
                                  }`}
                                >
                                  {overdue ? 'overdue' : bill.status}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className={styles.hideMobile}>
                            <div>
                              {bill.bank_code} · {bill.account_number}
                            </div>
                            {bill.account_name && (
                              <div className={styles.muted}>
                                {bill.account_name}
                              </div>
                            )}
                          </td>
                          <td className={`${styles.muted} ${styles.hideMobile}`}>
                            {bill.due_date || '—'}
                          </td>
                          <td className={styles.hideMobile}>
                            <span
                              className={`${styles.badge} ${
                                bill.status === 'paid'
                                  ? styles.badgePaid
                                  : bill.status === 'cancelled'
                                    ? styles.badgeCancelled
                                    : overdue
                                      ? styles.badgeOverdue
                                      : styles.badgeUnpaid
                              }`}
                            >
                              {overdue ? 'overdue' : bill.status}
                            </span>
                          </td>
                          <td className={styles.amountCell}>
                            {formatVnd(bill.amount)}
                          </td>
                          <td>
                            <div
                              style={{
                                display: 'flex',
                                gap: '0.4rem',
                                flexWrap: 'wrap',
                              }}
                            >
                              {bill.status === 'unpaid' && (
                                <>
                                  <button
                                    type="button"
                                    className={styles.btnIndigo}
                                    onClick={() => {
                                      setQrError(false)
                                      setPayingBill(bill)
                                    }}
                                  >
                                    Pay QR
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.btnGhostSmall}
                                    onClick={() =>
                                      startTransition(async () => {
                                        const res =
                                          await markBillPaidManually(bill.id)
                                        if (!res.ok) toast.error(res.error)
                                        else {
                                          await refreshData()
                                          toast.success('Marked bill paid')
                                        }
                                      })
                                    }
                                  >
                                    Mark Paid
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.btnDangerSmall}
                                    onClick={() =>
                                      startTransition(async () => {
                                        const res = await cancelBill(bill.id)
                                        if (!res.ok) toast.error(res.error)
                                        else {
                                          await refreshData()
                                          toast.info('Bill cancelled')
                                        }
                                      })
                                    }
                                  >
                                    Cancel
                                  </button>
                                </>
                              )}
                              {bill.status === 'paid' &&
                                bill.bank_transaction_id && (
                                  <Link
                                    href={`/transactions?txId=${encodeURIComponent(bill.bank_transaction_id)}`}
                                    className={styles.btnGhostSmall}
                                    style={{ textDecoration: 'none' }}
                                  >
                                    View Tx
                                  </Link>
                                )}
                              {bill.is_recurring && bill.status === 'paid' && (
                                <button
                                  type="button"
                                  className={styles.btnGhostSmall}
                                  onClick={() =>
                                    startTransition(async () => {
                                      const res = await duplicateBillNextMonth(
                                        bill.id
                                      )
                                      if (!res.ok) toast.error(res.error)
                                      else {
                                        await refreshData()
                                        toast.success(
                                          `Created next month bill (${res.bill.payment_code})`
                                        )
                                      }
                                    })
                                  }
                                >
                                  + Next Month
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
      ) : filteredPayees.length === 0 ? (
        <div className={styles.tableCard}>
          <div className={styles.emptyState}>
            No saved bank accounts yet. Click &ldquo;+ Save STK&rdquo; to save
            frequently used recipients.
          </div>
        </div>
      ) : (
        <div className={styles.payeesGrid}>
          {filteredPayees.map((p) => {
            const stat = payeeStats.get(p.id)
            return (
              <div key={p.id} className={styles.payeeCard}>
                <div className={styles.payeeTop}>
                  <div>
                    <h3 className={styles.payeeAlias}>{p.alias}</h3>
                    <span className={`${styles.badge} ${styles.badgeCategory}`}>
                      {p.category}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.starBtn}
                    title={
                      p.is_favorite ? 'Remove favorite' : 'Pin to Quick Pay'
                    }
                    onClick={() =>
                      startTransition(async () => {
                        await togglePayeeFavorite(p.id, !p.is_favorite)
                        await refreshData()
                      })
                    }
                  >
                    {p.is_favorite ? '★' : '☆'}
                  </button>
                </div>

                <div className={styles.payeeAccountBox}>
                  <div style={{ fontWeight: 600 }}>
                    {p.bank_code} · {p.account_number}
                  </div>
                  <div className={styles.muted}>
                    {p.account_name || p.bank_name}
                  </div>
                  {p.default_note && (
                    <div className={styles.muted}>Note: {p.default_note}</div>
                  )}
                </div>

                <div className={styles.muted}>
                  {stat
                    ? `Paid ${stat.count}× · Total ${formatVnd(stat.total)}`
                    : 'No paid bills yet'}
                </div>

                <div className={styles.payeeActions}>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      className={styles.btnIndigo}
                      onClick={() => {
                        setQuickPayPayee(p)
                        setQuickPayAmount('')
                        setQuickPayTitle(p.default_note || p.alias)
                      }}
                    >
                      Quick Pay
                    </button>
                    <button
                      type="button"
                      className={styles.btnGhostSmall}
                      onClick={() => openCreateBillWithPayee(p)}
                    >
                      + Bill
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button
                      type="button"
                      className={styles.btnGhostSmall}
                      onClick={() => openPayeeForm(p)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className={styles.btnDangerSmall}
                      onClick={() =>
                        startTransition(async () => {
                          await deletePayee(p.id)
                          await refreshData()
                          toast.info('Payee deleted')
                        })
                      }
                    >
                      Del
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Auto Quick-Pay Loading Modal */}
      {creatingAutoQr && !payingBill && (
        <ModalOverlay onClose={() => setCreatingAutoQr(false)}>
          <div className={styles.modalBox} style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--on-surface)' }}>
              Generating VietQR...
            </div>
            <div className={styles.muted}>
              Creating bill &amp; embedding auto-match code
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Pay Bill QR Modal */}
      {payingBill && (
        <ModalOverlay onClose={() => setPayingBill(null)}>
          <div className={styles.modalBox}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>Pay: {payingBill.title}</h3>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={() => setPayingBill(null)}
              >
                Close
              </button>
            </div>

            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: '1.5rem',
                  fontWeight: 700,
                  color: 'var(--primary)',
                }}
              >
                {formatVnd(payingBill.amount)}
              </div>
              <div className={styles.muted}>
                {payingBill.bank_code} · {payingBill.account_number}
                {payingBill.account_name ? ` (${payingBill.account_name})` : ''}
              </div>
            </div>

            {qrError ? (
              <div className={styles.emptyState}>
                Could not load VietQR for bank code {payingBill.bank_code}.
              </div>
            ) : (
              <div className={styles.qrFrame}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={getVietQRUrl({
                    bankName: payingBill.bank_code,
                    bankNumber: payingBill.account_number,
                    amount: payingBill.amount,
                    addInfo: payingBill.transfer_note,
                    accountName: payingBill.account_name ?? undefined,
                  })}
                  alt="Bill VietQR"
                  onError={() => setQrError(true)}
                  style={{ width: '230px', height: '230px', display: 'block' }}
                />
              </div>
            )}

            <div className={styles.waitingBanner}>
              <strong>Waiting for VCB transfer...</strong>
              <div>
                Keep code <code>{payingBill.payment_code}</code> in transfer
                note to auto-mark this bill Paid.
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={() =>
                  handleCopy(payingBill.account_number, 'account number')
                }
              >
                Copy STK
              </button>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={() => handleCopy(String(payingBill.amount), 'amount')}
              >
                Copy Amount
              </button>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={() =>
                  handleCopy(payingBill.transfer_note, 'transfer note')
                }
              >
                Copy Note
              </button>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem' }}>
              <button
                type="button"
                className={styles.btnSecondary}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setPayingBill(null)}
              >
                Close
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                style={{ flex: 1, justifyContent: 'center' }}
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await markBillPaidManually(payingBill.id)
                    if (!res.ok) toast.error(res.error)
                    else {
                      await refreshData()
                      setPayingBill(null)
                      toast.success('Bill marked Paid')
                    }
                  })
                }
              >
                Mark Paid Manually
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Create Bill Modal */}
      {showCreateBill && (
        <ModalOverlay onClose={() => setShowCreateBill(false)}>
          <form className={styles.modalBox} onSubmit={handleSubmitBill}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>Create Payment Bill</h3>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={() => setShowCreateBill(false)}
              >
                Close
              </button>
            </div>

            <div className={styles.formGrid}>
              {payees.length > 0 && (
                <div>
                  <label className={styles.fieldLabel}>
                    Pick Saved Payee (Optional)
                  </label>
                  <select
                    className={styles.input}
                    value={selectedPayeeId}
                    onChange={(e) => {
                      const id = e.target.value
                      setSelectedPayeeId(id)
                      const found = payees.find((p) => p.id === id)
                      if (found) {
                        setBillBankCode(found.bank_code)
                        setBillBankName(found.bank_name)
                        setBillAccountNumber(found.account_number)
                        setBillAccountName(found.account_name ?? '')
                        if (!billTitle) setBillTitle(found.alias)
                        setBillNote(found.default_note || found.alias)
                      }
                    }}
                  >
                    <option value="">-- Enter New STK --</option>
                    {payees.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.is_favorite ? '★ ' : ''}
                        {p.alias} ({p.bank_code} - {p.account_number})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={styles.formRow2}>
                <div>
                  <label className={styles.fieldLabel}>Bill Title *</label>
                  <input
                    required
                    className={styles.input}
                    value={billTitle}
                    onChange={(e) => setBillTitle(e.target.value)}
                    placeholder="e.g. Tien nha T12"
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Amount (VND) *</label>
                  <input
                    required
                    inputMode="numeric"
                    className={styles.input}
                    value={billAmount}
                    onChange={(e) => setBillAmount(formatVndInput(e.target.value))}
                    placeholder="6.500.000"
                  />
                </div>
              </div>

              <div className={styles.formRow2}>
                <div>
                  <label className={styles.fieldLabel}>Bank *</label>
                  <select
                    className={styles.input}
                    value={billBankCode}
                    onChange={(e) => {
                      const code = e.target.value
                      setBillBankCode(code)
                      const b = banks.find((x) => x.code === code)
                      setBillBankName(b?.shortName || code)
                    }}
                  >
                    {banks.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.code} - {b.shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={styles.fieldLabel}>Account Number *</label>
                  <input
                    required
                    className={styles.input}
                    value={billAccountNumber}
                    onChange={(e) => setBillAccountNumber(e.target.value)}
                    placeholder="001100..."
                  />
                </div>
              </div>

              <div className={styles.formRow2}>
                <div>
                  <label className={styles.fieldLabel}>Recipient Name</label>
                  <input
                    className={styles.input}
                    value={billAccountName}
                    onChange={(e) => setBillAccountName(e.target.value)}
                    placeholder="NGUYEN VAN A"
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Due Date</label>
                  <input
                    type="date"
                    className={styles.input}
                    value={billDueDate}
                    onChange={(e) => setBillDueDate(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className={styles.fieldLabel}>
                  Transfer Note (auto-appends MDBILL code)
                </label>
                <input
                  className={styles.input}
                  value={billNote}
                  onChange={(e) => setBillNote(e.target.value)}
                  placeholder="Tien nha T12"
                />
              </div>

              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={billRecurring}
                  onChange={(e) => setBillRecurring(e.target.checked)}
                />
                Monthly recurring bill (enables 1-click Next Month)
              </label>

              {!selectedPayeeId && (
                <>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={saveNewPayee}
                      onChange={(e) => setSaveNewPayee(e.target.checked)}
                    />
                    Save this STK to Saved Payees for reuse
                  </label>

                  {saveNewPayee && (
                    <div className={styles.formRow2}>
                      <div>
                        <label className={styles.fieldLabel}>Payee Alias</label>
                        <input
                          className={styles.input}
                          value={newPayeeAlias}
                          onChange={(e) => setNewPayeeAlias(e.target.value)}
                          placeholder={billTitle || 'e.g. Chu nha'}
                        />
                      </div>
                      <div>
                        <label className={styles.fieldLabel}>Category</label>
                        <select
                          className={styles.input}
                          value={newPayeeCategory}
                          onChange={(e) =>
                            setNewPayeeCategory(e.target.value as PayeeCategory)
                          }
                        >
                          <option value="rent">Rent</option>
                          <option value="utilities">Utilities</option>
                          <option value="vendor">Vendor</option>
                          <option value="personal">Personal</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <button
              type="submit"
              className={styles.btnPrimary}
              style={{ justifyContent: 'center' }}
              disabled={isPending}
            >
              {isPending ? 'Creating...' : 'Create Bill & Open VietQR'}
            </button>
          </form>
        </ModalOverlay>
      )}

      {/* Save / Edit Payee Modal */}
      {showPayeeModal && (
        <ModalOverlay onClose={() => setShowPayeeModal(false)}>
          <form className={styles.modalBox} onSubmit={handleSubmitPayee}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>
                {editingPayee ? 'Edit Saved Payee' : 'Save Bank Account (STK)'}
              </h3>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={() => setShowPayeeModal(false)}
              >
                Close
              </button>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formRow2}>
                <div>
                  <label className={styles.fieldLabel}>Alias *</label>
                  <input
                    required
                    className={styles.input}
                    value={payeeAlias}
                    onChange={(e) => setPayeeAlias(e.target.value)}
                    placeholder="e.g. Chu nha"
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Category</label>
                  <select
                    className={styles.input}
                    value={payeeCategory}
                    onChange={(e) =>
                      setPayeeCategory(e.target.value as PayeeCategory)
                    }
                  >
                    <option value="rent">Rent</option>
                    <option value="utilities">Utilities</option>
                    <option value="vendor">Vendor</option>
                    <option value="personal">Personal</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div className={styles.formRow2}>
                <div>
                  <label className={styles.fieldLabel}>Bank *</label>
                  <select
                    className={styles.input}
                    value={payeeBankCode}
                    onChange={(e) => {
                      const code = e.target.value
                      setPayeeBankCode(code)
                      const b = banks.find((x) => x.code === code)
                      setPayeeBankName(b?.shortName || code)
                    }}
                  >
                    {banks.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.code} - {b.shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={styles.fieldLabel}>Account Number *</label>
                  <input
                    required
                    className={styles.input}
                    value={payeeAccountNumber}
                    onChange={(e) => setPayeeAccountNumber(e.target.value)}
                    placeholder="001100..."
                  />
                </div>
              </div>

              <div className={styles.formRow2}>
                <div>
                  <label className={styles.fieldLabel}>Account Name</label>
                  <input
                    className={styles.input}
                    value={payeeAccountName}
                    onChange={(e) => setPayeeAccountName(e.target.value)}
                    placeholder="NGUYEN VAN A"
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>Default Note</label>
                  <input
                    className={styles.input}
                    value={payeeDefaultNote}
                    onChange={(e) => setPayeeDefaultNote(e.target.value)}
                    placeholder="Tien nha"
                  />
                </div>
              </div>

              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={payeeFavorite}
                  onChange={(e) => setPayeeFavorite(e.target.checked)}
                />
                Pin to Quick Pay favorites ★
              </label>
            </div>

            <button
              type="submit"
              className={styles.btnPrimary}
              style={{ justifyContent: 'center' }}
              disabled={isPending}
            >
              {isPending ? 'Saving...' : 'Save Payee'}
            </button>
          </form>
        </ModalOverlay>
      )}

      {/* 1-Click Quick Pay Modal */}
      {quickPayPayee && (
        <ModalOverlay onClose={() => setQuickPayPayee(null)}>
          <form className={styles.modalBox} onSubmit={handleQuickPaySubmit}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>
                Quick Pay: {quickPayPayee.alias}
              </h3>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={() => setQuickPayPayee(null)}
              >
                Close
              </button>
            </div>

            <div className={styles.muted}>
              {quickPayPayee.bank_code} · {quickPayPayee.account_number}
              {quickPayPayee.account_name
                ? ` (${quickPayPayee.account_name})`
                : ''}
            </div>

            <div className={styles.formGrid}>
              <div>
                <label className={styles.fieldLabel}>Title</label>
                <input
                  required
                  className={styles.input}
                  value={quickPayTitle}
                  onChange={(e) => setQuickPayTitle(e.target.value)}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>Amount (VND) *</label>
                <input
                  required
                  autoFocus
                  inputMode="numeric"
                  className={styles.input}
                  value={quickPayAmount}
                  onChange={(e) => setQuickPayAmount(formatVndInput(e.target.value))}
                  placeholder="500.000"
                />
              </div>
            </div>

            <button
              type="submit"
              className={styles.btnPrimary}
              style={{ justifyContent: 'center' }}
              disabled={isPending}
            >
              {isPending ? 'Generating QR...' : 'Generate VietQR'}
            </button>
          </form>
        </ModalOverlay>
      )}
    </div>
  )
}
