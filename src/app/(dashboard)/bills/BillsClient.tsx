'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassSlideToConfirm,
  GlassTabs,
} from '@/components/liquid-glass'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import {
  createConfirm,
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { createClient } from '@/utils/supabase/client'
import { getVietQRUrl, VIETQR_BANKS } from '@/utils/vietqr'
import { formatVndInput, parseVndInput } from '@/utils/vnFormat'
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
import {
  CopyIcon,
  ExternalLinkIcon,
  MoreHorizontalIcon,
  PlusIcon,
  QrCodeIcon,
  SearchIcon,
  StarIcon,
  ZapIcon,
} from './BillsIcons'
import type { BankPayeeRow, PayeeCategory, PaymentBillRow } from './types'

type ActiveTab = 'bills' | 'payees'
type BillFilter = 'unpaid' | 'overdue' | 'paid' | 'cancelled' | 'all'

interface VietQrBankOption {
  code: string
  shortName: string
  name: string
}

interface QuickPayCommandDraft {
  quickPayId: string | null
  bankCode: string | null
  accountNumber: string | null
  amountVND: number | null
  note: string | null
  auto: boolean
}

const CATEGORY_OPTIONS: { value: PayeeCategory; label: string }[] = [
  { value: 'rent', label: 'Rent' },
  { value: 'utilities', label: 'Utilities' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'personal', label: 'Personal' },
  { value: 'other', label: 'Other' },
]

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} ₫`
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

function BillStatusPill({
  status,
  overdue,
}: {
  status: PaymentBillRow['status']
  overdue: boolean
}) {
  const tone =
    status === 'paid'
      ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
      : status === 'cancelled'
        ? 'border-slate-500/30 bg-slate-500/15 text-slate-400'
        : overdue
          ? 'border-rose-500/35 bg-rose-500/15 text-rose-300'
          : 'border-amber-500/35 bg-amber-500/15 text-amber-300'

  const label = overdue ? 'Overdue' : status === 'paid' ? 'Paid' : status === 'cancelled' ? 'Cancelled' : 'Unpaid'

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide capitalize ${tone}`}
    >
      {label}
    </span>
  )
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

  const [confirmDelete] = useState(() => createConfirm())
  const [payeePendingDelete, setPayeePendingDelete] =
    useState<BankPayeeRow | null>(null)

  const isPrefilledNewStk = Boolean(
    !initialCommandDraft?.auto &&
      initialCommandDraft?.accountNumber &&
      initialCommandDraft?.amountVND
  )

  // Dialogs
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

  const bankSelectOptions = useMemo(
    () =>
      banks.map((b) => ({
        value: b.code,
        label: `${b.code} — ${b.shortName}`,
      })),
    [banks]
  )

  const savedPayeeSelectOptions = useMemo(
    () => [
      { value: '__new__', label: 'Enter new bank account (STK)' },
      ...payees.map((p) => ({
        value: p.id,
        label: `${p.is_favorite ? '★ ' : ''}${p.alias} (${p.bank_code} · ${p.account_number})`,
      })),
    ],
    [payees]
  )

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

  const handleDeletePayee = async (payee: BankPayeeRow) => {
    setPayeePendingDelete(payee)
    const confirmed = await confirmDelete()
    if (!confirmed) return
    startTransition(async () => {
      await deletePayee(payee.id)
      await refreshData()
      toast.info('Payee deleted')
    })
  }

  return (
    <div className="flex flex-col gap-5 pb-24">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-100">
              Bills &amp; Payees
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                isLive
                  ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  isLive ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {isLive ? 'Live Auto-Paid' : 'Sync'}
            </span>
          </div>
          <p className="text-sm text-slate-400">
            Save bank accounts, create bills, scan VietQR &amp; auto-mark paid via VCB
          </p>
        </div>

        {/* One 40px row: both buttons size="md", 8px gap */}
        <div className="flex items-center gap-2">
          <GlassButton
            type="button"
            size="md"
            material="clear"
            icon={<PlusIcon />}
            onClick={() => openPayeeForm()}
          >
            Save STK
          </GlassButton>
          <GlassButton
            type="button"
            size="md"
            material="tinted"
            className="bg-emerald-600 text-white"
            icon={<PlusIcon />}
            onClick={() => openCreateBillWithPayee()}
          >
            Create Bill
          </GlassButton>
        </div>
      </header>

      {/* KPI Summary Panels (plain panels — glass stays on controls) */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
            Unpaid Bills
          </span>
          <span className="text-2xl font-bold tabular-nums text-amber-300">
            {formatVnd(kpis.unpaidTotal)}
          </span>
          <span className="text-xs text-slate-400">
            {kpis.unpaidCount} pending bill{kpis.unpaidCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
            Overdue / Due Soon
          </span>
          <span
            className={`text-2xl font-bold tabular-nums ${
              kpis.overdueCount > 0 ? 'text-rose-400' : 'text-slate-100'
            }`}
          >
            {kpis.overdueCount} overdue
          </span>
          <span className="text-xs text-slate-400">
            {kpis.dueSoonCount} due within 7 days
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
            Paid This Month
          </span>
          <span className="text-2xl font-bold tabular-nums text-emerald-400">
            {formatVnd(kpis.paidMonthTotal)}
          </span>
          <span className="text-xs text-slate-400">
            {kpis.paidMonthCount} bill{kpis.paidMonthCount === 1 ? '' : 's'} settled
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
            Saved Payees (STK)
          </span>
          <span className="text-2xl font-bold tabular-nums text-slate-100">
            {payees.length}
          </span>
          <span className="text-xs text-slate-400">
            {favoritePayees.length} pinned favorite{favoritePayees.length === 1 ? '' : 's'}
          </span>
        </div>
      </section>

      {/* Favorite Quick-Pay Chips (8px gap so glass buttons stay separate) */}
      {favoritePayees.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-2.5">
          <span className="mr-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
            Quick Pay
          </span>
          {favoritePayees.map((p) => (
            <GlassButton
              key={p.id}
              type="button"
              size="sm"
              material="clear"
              icon={<StarIcon filled className="text-amber-400" />}
              onClick={() => {
                setQuickPayPayee(p)
                setQuickPayAmount('')
                setQuickPayTitle(p.default_note || p.alias)
              }}
            >
              {p.alias} ({p.bank_code})
            </GlassButton>
          ))}
        </div>
      )}

      {/* Main View Tabs & Search (40px row: GlassTabs md + GlassInput md) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <GlassTabs
          aria-label="Bills section"
          size="md"
          value={activeTab}
          onValueChange={setActiveTab}
          options={[
            { value: 'bills', label: `Bills Queue (${filteredBills.length})` },
            { value: 'payees', label: `Saved Payees (${payees.length})` },
          ]}
        />

        <GlassInput
          size="md"
          type="search"
          start={<SearchIcon />}
          clearable
          clearLabel="Clear search"
          className="w-full sm:w-80"
          placeholder={
            activeTab === 'bills'
              ? 'Search title, STK, MDBILL code...'
              : 'Search alias, bank, STK...'
          }
          value={searchQuery}
          onValueChange={setSearchQuery}
        />
      </div>

      {activeTab === 'bills' ? (
        <div className="flex flex-col gap-3">
          {/* Status Filter Tabs */}
          <div className="flex items-center">
            <GlassTabs
              aria-label="Filter bills by status"
              size="sm"
              value={billFilter}
              onValueChange={setBillFilter}
              options={[
                { value: 'unpaid', label: 'Unpaid' },
                { value: 'overdue', label: 'Overdue' },
                { value: 'paid', label: 'Paid' },
                { value: 'cancelled', label: 'Cancelled' },
                { value: 'all', label: 'All' },
              ]}
            />
          </div>

          {/* Bills Table Panel */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            {filteredBills.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                No bills in this view. Click &ldquo;Create Bill&rdquo; to add one.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                      <th className="px-4 py-3">Bill</th>
                      <th className="hidden px-4 py-3 md:table-cell">Recipient (STK)</th>
                      <th className="hidden px-4 py-3 md:table-cell">Due Date</th>
                      <th className="hidden px-4 py-3 md:table-cell">Status</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredBills.map((bill) => {
                      const overdue = isBillOverdue(bill, todayKey)
                      return (
                        <tr
                          key={bill.id}
                          className="transition-colors hover:bg-white/[0.03]"
                        >
                          <td className="px-4 py-3.5 align-middle">
                            <div className="font-semibold text-slate-100">
                              {bill.title}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                              <code className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                                {bill.payment_code}
                              </code>
                              {bill.is_recurring && <span>· Monthly</span>}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400 md:hidden">
                              <span>
                                {bill.bank_code} · {bill.account_number}
                              </span>
                              {bill.due_date && <span>· Due {bill.due_date}</span>}
                              <BillStatusPill status={bill.status} overdue={overdue} />
                            </div>
                          </td>

                          <td className="hidden px-4 py-3.5 align-middle md:table-cell">
                            <div className="font-medium text-slate-200">
                              {bill.bank_code} · {bill.account_number}
                            </div>
                            {bill.account_name && (
                              <div className="text-xs text-slate-400">
                                {bill.account_name}
                              </div>
                            )}
                          </td>

                          <td className="hidden px-4 py-3.5 align-middle text-xs tabular-nums text-slate-400 md:table-cell">
                            {bill.due_date || '—'}
                          </td>

                          <td className="hidden px-4 py-3.5 align-middle md:table-cell">
                            <BillStatusPill status={bill.status} overdue={overdue} />
                          </td>

                          <td className="px-4 py-3.5 text-right align-middle font-semibold tabular-nums text-slate-100">
                            {formatVnd(bill.amount)}
                          </td>

                          <td className="px-4 py-3.5 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-2">
                              {bill.status === 'unpaid' && (
                                <GlassDropdownMenu>
                                  <GlassButtonGroup
                                    size="sm"
                                    material="clear"
                                    aria-label={`Actions for ${bill.title}`}
                                  >
                                    <GlassButtonGroupItem
                                      onClick={() => {
                                        setQrError(false)
                                        setPayingBill(bill)
                                      }}
                                    >
                                      <QrCodeIcon />
                                      Pay QR
                                    </GlassButtonGroupItem>
                                    <GlassButtonGroupSeparator />
                                    <GlassDropdownMenuTrigger asChild>
                                      <GlassButtonGroupItem aria-label="More bill actions">
                                        <MoreHorizontalIcon />
                                      </GlassButtonGroupItem>
                                    </GlassDropdownMenuTrigger>
                                  </GlassButtonGroup>
                                  <GlassDropdownMenuContent align="end">
                                    <GlassDropdownMenuItem
                                      onSelect={() =>
                                        startTransition(async () => {
                                          const res = await markBillPaidManually(
                                            bill.id
                                          )
                                          if (!res.ok) toast.error(res.error)
                                          else {
                                            await refreshData()
                                            toast.success('Marked bill paid')
                                          }
                                        })
                                      }
                                    >
                                      Mark Paid
                                    </GlassDropdownMenuItem>
                                    <GlassDropdownMenuSeparator />
                                    <GlassDropdownMenuItem
                                      destructive
                                      onSelect={() =>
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
                                      Cancel Bill
                                    </GlassDropdownMenuItem>
                                  </GlassDropdownMenuContent>
                                </GlassDropdownMenu>
                              )}

                              {bill.status === 'paid' && bill.bank_transaction_id && (
                                <GlassButton
                                  size="sm"
                                  material="clear"
                                  asChild
                                  icon={<ExternalLinkIcon />}
                                >
                                  <Link
                                    href={`/transactions?txId=${encodeURIComponent(bill.bank_transaction_id)}`}
                                  >
                                    View Tx
                                  </Link>
                                </GlassButton>
                              )}

                              {bill.is_recurring && bill.status === 'paid' && (
                                <GlassButton
                                  type="button"
                                  size="sm"
                                  material="clear"
                                  icon={<PlusIcon />}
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
                                  Next Month
                                </GlassButton>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : filteredPayees.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-sm text-slate-400">
          No saved bank accounts yet. Click &ldquo;Save STK&rdquo; to save
          frequently used recipients.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredPayees.map((p) => {
            const stat = payeeStats.get(p.id)
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-base font-semibold text-slate-100">
                      {p.alias}
                    </h3>
                    <span className="inline-flex w-fit items-center rounded-full border border-indigo-400/25 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-medium capitalize text-indigo-300">
                      {p.category}
                    </span>
                  </div>

                  <GlassButton
                    type="button"
                    size="sm"
                    material="clear"
                    className="w-8 !px-0"
                    aria-label={
                      p.is_favorite ? 'Remove from Quick Pay' : 'Pin to Quick Pay'
                    }
                    icon={
                      <StarIcon
                        filled={p.is_favorite}
                        className={p.is_favorite ? 'text-amber-400' : ''}
                      />
                    }
                    onClick={() =>
                      startTransition(async () => {
                        await togglePayeeFavorite(p.id, !p.is_favorite)
                        await refreshData()
                      })
                    }
                  />
                </div>

                <div className="flex flex-col gap-0.5 rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2.5 text-sm">
                  <div className="font-semibold tabular-nums text-slate-100">
                    {p.bank_code} · {p.account_number}
                  </div>
                  <div className="text-xs text-slate-400">
                    {p.account_name || p.bank_name}
                  </div>
                  {p.default_note && (
                    <div className="text-xs text-slate-400">
                      Note: {p.default_note}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-400">
                    {stat
                      ? `Paid ${stat.count}× · ${formatVnd(stat.total)}`
                      : 'No paid bills yet'}
                  </span>

                  <GlassDropdownMenu>
                    <GlassButtonGroup
                      size="sm"
                      material="clear"
                      aria-label={`Actions for ${p.alias}`}
                    >
                      <GlassButtonGroupItem
                        onClick={() => {
                          setQuickPayPayee(p)
                          setQuickPayAmount('')
                          setQuickPayTitle(p.default_note || p.alias)
                        }}
                      >
                        <ZapIcon />
                        Quick Pay
                      </GlassButtonGroupItem>
                      <GlassButtonGroupSeparator />
                      <GlassButtonGroupItem
                        onClick={() => openCreateBillWithPayee(p)}
                      >
                        <PlusIcon />
                        Bill
                      </GlassButtonGroupItem>
                      <GlassButtonGroupSeparator />
                      <GlassDropdownMenuTrigger asChild>
                        <GlassButtonGroupItem aria-label="More payee actions">
                          <MoreHorizontalIcon />
                        </GlassButtonGroupItem>
                      </GlassDropdownMenuTrigger>
                    </GlassButtonGroup>
                    <GlassDropdownMenuContent align="end">
                      <GlassDropdownMenuItem onSelect={() => openPayeeForm(p)}>
                        Edit Payee
                      </GlassDropdownMenuItem>
                      <GlassDropdownMenuSeparator />
                      <GlassDropdownMenuItem
                        destructive
                        onSelect={() => handleDeletePayee(p)}
                      >
                        Delete Payee
                      </GlassDropdownMenuItem>
                    </GlassDropdownMenuContent>
                  </GlassDropdownMenu>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Auto Quick-Pay Loading Dialog */}
      <GlassDialog
        open={creatingAutoQr && !payingBill}
        onOpenChange={(open) => {
          if (!open) setCreatingAutoQr(false)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>Generating VietQR</GlassDialogTitle>
          <GlassDialogDescription>
            Creating bill and embedding auto-match code...
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Pay Bill QR Dialog */}
      <GlassDialog
        open={Boolean(payingBill)}
        onOpenChange={(open) => {
          if (!open) setPayingBill(null)
        }}
      >
        <GlassDialogContent>
          {payingBill && (
            <>
              <GlassDialogTitle>Pay: {payingBill.title}</GlassDialogTitle>
              <GlassDialogDescription>
                {payingBill.bank_code} · {payingBill.account_number}
                {payingBill.account_name ? ` (${payingBill.account_name})` : ''}
              </GlassDialogDescription>

              <div className="flex min-h-0 flex-col items-center gap-3 overflow-y-auto py-1">
                <div className="text-2xl font-bold tabular-nums text-indigo-300">
                  {formatVnd(payingBill.amount)}
                </div>

                {qrError ? (
                  <div className="w-full rounded-xl border border-white/10 bg-white/5 p-6 text-center text-sm text-slate-400">
                    Could not load VietQR for bank code {payingBill.bank_code}.
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white p-3 shadow-lg">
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
                      className="block size-[220px]"
                    />
                  </div>
                )}

                <div className="w-full rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  <div className="font-semibold">Waiting for VCB transfer...</div>
                  <div className="mt-0.5 text-amber-200/85">
                    Keep code{' '}
                    <code className="rounded bg-black/30 px-1 py-0.5 font-mono">
                      {payingBill.payment_code}
                    </code>{' '}
                    in transfer note to auto-mark this bill Paid.
                  </div>
                </div>

                <GlassButtonGroup
                  size="sm"
                  material="clear"
                  aria-label="Copy transfer details"
                >
                  <GlassButtonGroupItem
                    onClick={() =>
                      handleCopy(payingBill.account_number, 'account number')
                    }
                  >
                    <CopyIcon />
                    STK
                  </GlassButtonGroupItem>
                  <GlassButtonGroupSeparator />
                  <GlassButtonGroupItem
                    onClick={() =>
                      handleCopy(String(payingBill.amount), 'amount')
                    }
                  >
                    <CopyIcon />
                    Amount
                  </GlassButtonGroupItem>
                  <GlassButtonGroupSeparator />
                  <GlassButtonGroupItem
                    onClick={() =>
                      handleCopy(payingBill.transfer_note, 'transfer note')
                    }
                  >
                    <CopyIcon />
                    Note
                  </GlassButtonGroupItem>
                </GlassButtonGroup>

                <div className="w-full pt-1">
                  <GlassSlideToConfirm
                    size="sm"
                    pendingLabel="Marking Paid..."
                    successLabel="Marked Paid"
                    errorLabel="Failed — Retry"
                    fillClassName="bg-emerald-600 text-white"
                    onConfirm={async () => {
                      const res = await markBillPaidManually(payingBill.id)
                      if (!res.ok) {
                        toast.error(res.error)
                        throw new Error(res.error)
                      }
                      await refreshData()
                      setPayingBill(null)
                      toast.success('Bill marked Paid')
                    }}
                  >
                    Slide to mark paid
                  </GlassSlideToConfirm>
                </div>
              </div>

              <GlassDialogFooter>
                <GlassDialogClose>Close</GlassDialogClose>
              </GlassDialogFooter>
            </>
          )}
        </GlassDialogContent>
      </GlassDialog>

      {/* Create Bill Dialog */}
      <GlassDialog open={showCreateBill} onOpenChange={setShowCreateBill}>
        <GlassDialogContent className="w-[min(34rem,calc(100%-2rem))]">
          <GlassDialogTitle>Create Payment Bill</GlassDialogTitle>
          <form
            onSubmit={handleSubmitBill}
            className="flex min-h-0 flex-1 flex-col gap-4"
          >
            <div className="flex min-h-0 max-h-[60dvh] flex-col gap-3 overflow-y-auto pr-1">
              {payees.length > 0 && (
                <GlassSelect
                  label="Saved Payee (Optional)"
                  className="w-full"
                  value={selectedPayeeId || '__new__'}
                  options={savedPayeeSelectOptions}
                  onValueChange={(val) => {
                    const id = !val || val === '__new__' ? '' : val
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
                />
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Bill Title *</span>
                  <GlassInput
                    size="md"
                    required
                    className="w-full"
                    value={billTitle}
                    onValueChange={setBillTitle}
                    placeholder="e.g. Tien nha T12"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Amount (VND) *</span>
                  <GlassInput
                    size="md"
                    required
                    inputMode="numeric"
                    className="w-full"
                    value={billAmount}
                    onValueChange={(v) => setBillAmount(formatVndInput(v))}
                    placeholder="6.500.000"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <GlassSelect
                  label="Bank *"
                  className="w-full"
                  value={billBankCode}
                  options={bankSelectOptions}
                  onValueChange={(code) => {
                    if (!code) return
                    setBillBankCode(code)
                    const b = banks.find((x) => x.code === code)
                    setBillBankName(b?.shortName || code)
                  }}
                />

                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Account Number *</span>
                  <GlassInput
                    size="md"
                    required
                    className="w-full"
                    value={billAccountNumber}
                    onValueChange={setBillAccountNumber}
                    placeholder="001100..."
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Recipient Name</span>
                  <GlassInput
                    size="md"
                    className="w-full"
                    value={billAccountName}
                    onValueChange={setBillAccountName}
                    placeholder="NGUYEN VAN A"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Due Date</span>
                  <input
                    type="date"
                    className="h-10 w-full rounded-full border border-white/15 bg-white/10 px-4 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF]"
                    value={billDueDate}
                    onChange={(e) => setBillDueDate(e.target.value)}
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                <span>Transfer Note (auto-appends MDBILL code)</span>
                <GlassInput
                  size="md"
                  className="w-full"
                  value={billNote}
                  onValueChange={setBillNote}
                  placeholder="Tien nha T12"
                />
              </label>

              <Checkbox
                size="sm"
                checked={billRecurring}
                onChange={setBillRecurring}
                label="Monthly recurring bill (enables 1-click Next Month)"
              />

              {!selectedPayeeId && (
                <>
                  <Checkbox
                    size="sm"
                    checked={saveNewPayee}
                    onChange={setSaveNewPayee}
                    label="Save this STK to Saved Payees for reuse"
                  />

                  {saveNewPayee && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                        <span>Payee Alias</span>
                        <GlassInput
                          size="md"
                          className="w-full"
                          value={newPayeeAlias}
                          onValueChange={setNewPayeeAlias}
                          placeholder={billTitle || 'e.g. Chu nha'}
                        />
                      </label>

                      <GlassSelect
                        label="Category"
                        className="w-full"
                        value={newPayeeCategory}
                        options={CATEGORY_OPTIONS}
                        onValueChange={(v) => {
                          if (v) setNewPayeeCategory(v as PayeeCategory)
                        }}
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            <GlassDialogFooter>
              <GlassDialogClose>Cancel</GlassDialogClose>
              <GlassButton
                type="submit"
                size="lg"
                material="tinted"
                className="bg-[#0088ff] text-white"
                disabled={isPending}
              >
                {isPending ? 'Creating...' : 'Create & Open QR'}
              </GlassButton>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Save / Edit Payee Dialog */}
      <GlassDialog open={showPayeeModal} onOpenChange={setShowPayeeModal}>
        <GlassDialogContent className="w-[min(34rem,calc(100%-2rem))]">
          <GlassDialogTitle>
            {editingPayee ? 'Edit Saved Payee' : 'Save Bank Account (STK)'}
          </GlassDialogTitle>
          <form
            onSubmit={handleSubmitPayee}
            className="flex min-h-0 flex-1 flex-col gap-4"
          >
            <div className="flex min-h-0 max-h-[60dvh] flex-col gap-3 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Alias *</span>
                  <GlassInput
                    size="md"
                    required
                    className="w-full"
                    value={payeeAlias}
                    onValueChange={setPayeeAlias}
                    placeholder="e.g. Chu nha"
                  />
                </label>

                <GlassSelect
                  label="Category"
                  className="w-full"
                  value={payeeCategory}
                  options={CATEGORY_OPTIONS}
                  onValueChange={(v) => {
                    if (v) setPayeeCategory(v as PayeeCategory)
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <GlassSelect
                  label="Bank *"
                  className="w-full"
                  value={payeeBankCode}
                  options={bankSelectOptions}
                  onValueChange={(code) => {
                    if (!code) return
                    setPayeeBankCode(code)
                    const b = banks.find((x) => x.code === code)
                    setPayeeBankName(b?.shortName || code)
                  }}
                />

                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Account Number *</span>
                  <GlassInput
                    size="md"
                    required
                    className="w-full"
                    value={payeeAccountNumber}
                    onValueChange={setPayeeAccountNumber}
                    placeholder="001100..."
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Account Name</span>
                  <GlassInput
                    size="md"
                    className="w-full"
                    value={payeeAccountName}
                    onValueChange={setPayeeAccountName}
                    placeholder="NGUYEN VAN A"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Default Note</span>
                  <GlassInput
                    size="md"
                    className="w-full"
                    value={payeeDefaultNote}
                    onValueChange={setPayeeDefaultNote}
                    placeholder="Tien nha"
                  />
                </label>
              </div>

              <div className="pt-1">
                <Switch
                  size="sm"
                  checked={payeeFavorite}
                  onChange={setPayeeFavorite}
                  label="Pin to Quick Pay favorites"
                />
              </div>
            </div>

            <GlassDialogFooter>
              <GlassDialogClose>Cancel</GlassDialogClose>
              <GlassButton
                type="submit"
                size="lg"
                material="tinted"
                className="bg-[#0088ff] text-white"
                disabled={isPending}
              >
                {isPending ? 'Saving...' : 'Save Payee'}
              </GlassButton>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* 1-Click Quick Pay Dialog */}
      <GlassDialog
        open={Boolean(quickPayPayee)}
        onOpenChange={(open) => {
          if (!open) setQuickPayPayee(null)
        }}
      >
        <GlassDialogContent>
          {quickPayPayee && (
            <>
              <GlassDialogTitle>
                Quick Pay: {quickPayPayee.alias}
              </GlassDialogTitle>
              <GlassDialogDescription>
                {quickPayPayee.bank_code} · {quickPayPayee.account_number}
                {quickPayPayee.account_name
                  ? ` (${quickPayPayee.account_name})`
                  : ''}
              </GlassDialogDescription>

              <form
                onSubmit={handleQuickPaySubmit}
                className="flex flex-col gap-3"
              >
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Title</span>
                  <GlassInput
                    size="md"
                    required
                    className="w-full"
                    value={quickPayTitle}
                    onValueChange={setQuickPayTitle}
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-200">
                  <span>Amount (VND) *</span>
                  <GlassInput
                    size="md"
                    required
                    autoFocus
                    inputMode="numeric"
                    className="w-full"
                    value={quickPayAmount}
                    onValueChange={(v) => setQuickPayAmount(formatVndInput(v))}
                    placeholder="500.000"
                  />
                </label>

                <GlassDialogFooter>
                  <GlassDialogClose>Cancel</GlassDialogClose>
                  <GlassButton
                    type="submit"
                    size="lg"
                    material="tinted"
                    className="bg-[#0088ff] text-white"
                    disabled={isPending}
                  >
                    {isPending ? 'Generating...' : 'Generate VietQR'}
                  </GlassButton>
                </GlassDialogFooter>
              </form>
            </>
          )}
        </GlassDialogContent>
      </GlassDialog>

      {/* Delete Payee Confirmation Alert */}
      <GlassDialog alert controller={confirmDelete.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>
            Delete &ldquo;{payeePendingDelete?.alias ?? 'Payee'}&rdquo;?
          </GlassDialogTitle>
          <GlassDialogDescription>
            This removes the saved bank account from your quick-pay list.
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              Delete
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}
