'use client'

import { useState, useCallback } from 'react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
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
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { parseWorklogExcel, type ParsedWorklog } from '@/utils/parseWorklog'
import { downloadInvoicePdf, type InvoiceData } from '@/utils/generateInvoicePdf'
import { saveInvoice, deleteInvoice, toggleInvoicePaid } from './actions'
import type { InvoiceDefaults } from '@/utils/invoiceConfig'
import InvoiceHistoryList, { type InvoiceHistoryItem } from './InvoiceHistoryList'
import TimesheetInvoicePicker from './TimesheetInvoicePicker'

type ProjectEditItem = {
  originalName: string
  displayName: string
  totalHours: number
  billableHours: number // capped by maxBillableHours
}

type StepValue = '1' | '2' | '3'

function FileBadgeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  )
}

function UploadCloudIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  )
}

function ArrowLeftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  )
}

function ArrowRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  )
}

export default function InvoiceClient({
  nextInvoiceNumber,
  invoiceHistory,
  defaults,
  members,
}: {
  nextInvoiceNumber: number
  invoiceHistory: InvoiceHistoryItem[]
  defaults: InvoiceDefaults
  members: { id: string; full_name: string }[]
}) {
  const router = useRouter()

  // Step management (1 = Upload, 2 = Review, 3 = Preview)
  const [step, setStep] = useState(1)

  // Parsed data
  const [parsedData, setParsedData] = useState<ParsedWorklog | null>(null)
  const [projects, setProjects] = useState<ProjectEditItem[]>([])
  const [fileName, setFileName] = useState('')
  const [dateRangeStr, setDateRangeStr] = useState('')

  // Form state (seeded from server-provided env defaults; never hardcoded PII)
  const [senderName, setSenderName] = useState(defaults.senderName)
  const [billTo, setBillTo] = useState(defaults.billTo)
  const [invoiceNumber, setInvoiceNumber] = useState(nextInvoiceNumber)
  const [invoiceDate, setInvoiceDate] = useState(() => {
    const d = new Date()
    return d.toISOString().split('T')[0]
  })
  const [rate, setRate] = useState(defaults.hourlyRate)
  const [maxBillableHours, setMaxBillableHours] = useState(defaults.maxBillableHours)
  const [lastCap, setLastCap] = useState(defaults.maxBillableHours > 0 ? defaults.maxBillableHours : 160)

  // Drag state
  const [isDragging, setIsDragging] = useState(false)

  // Loading
  const [isSaving, setIsSaving] = useState(false)

  // Delete confirmation dialog
  const [deleteConfirm] = useState(() => createConfirm())
  const [invoicePendingDelete, setInvoicePendingDelete] = useState<InvoiceHistoryItem | null>(null)

  const handleFileSelect = useCallback(async (file: File) => {
    if (!file.name.endsWith('.xlsx') && !file.name.endsWith('.xls')) {
      toast.error('Please upload an Excel file (.xlsx or .xls)')
      return
    }

    try {
      const buffer = await file.arrayBuffer()
      const results = parseWorklogExcel(buffer)

      if (results.length === 0) {
        toast.error('No worklog data found in the file')
        return
      }

      const userData = results[0]
      setParsedData(userData)
      setProjects(
        userData.projects.map(p => ({
          originalName: p.name,
          displayName: defaults.projectMapping[p.name] || p.name,
          totalHours: p.totalHours,
          billableHours: p.totalHours,
        }))
      )
      setFileName(file.name)

      // Extract date range from filename (worklogs_DD.MM.YYYY_DD.MM.YYYY.xlsx)
      const dateMatch = file.name.match(/(\d{2}\.\d{2}\.\d{4})_(\d{2}\.\d{2}\.\d{4})/)
      if (dateMatch) {
        setDateRangeStr(`${dateMatch[1]}_${dateMatch[2]}`)
        // Use end date as invoice date
        const [d, m, y] = dateMatch[2].split('.')
        setInvoiceDate(`${y}-${m}-${d}`)
      }

      setStep(2)
      toast.success(`Parsed ${userData.projects.length} projects for ${userData.user}`)
    } catch {
      toast.error('Failed to parse the Excel file')
    }
  }, [defaults.projectMapping])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  const updateProjectName = (index: number, name: string) => {
    setProjects(prev => {
      const next = [...prev]
      next[index] = { ...next[index], displayName: name }
      return next
    })
  }

  // Recalculate billable hours when maxBillableHours changes
  const getEffectiveProjects = () => {
    if (maxBillableHours <= 0) {
      return projects.map(p => ({ ...p, billableHours: p.totalHours }))
    }
    const totalActual = projects.reduce((sum, p) => sum + p.totalHours, 0)
    if (totalActual <= maxBillableHours) {
      return projects.map(p => ({ ...p, billableHours: p.totalHours }))
    }
    // Pro-rate: each project gets proportional share of max hours
    const ratio = maxBillableHours / totalActual
    return projects.map(p => ({
      ...p,
      billableHours: Math.round(p.totalHours * ratio * 100) / 100,
    }))
  }

  const buildInvoiceData = (): InvoiceData => {
    const effective = getEffectiveProjects()
    return {
      senderName,
      billTo,
      invoiceNumber,
      invoiceDate: (() => {
        const [y, m, d] = invoiceDate.split('-').map(Number)
        return new Date(y, m - 1, d)
      })(),
      dateRangeStr,
      items: effective.map(p => ({
        name: p.displayName,
        quantity: Math.round(p.billableHours * 100) / 100,
        rate,
      })),
      taxRate: 0,
      bankDetails: defaults.bank,
    }
  }

  const handleGenerate = () => {
    const data = buildInvoiceData()
    downloadInvoicePdf(data)
    toast.success('Invoice PDF downloaded!')
  }

  const handleSaveAndGenerate = async () => {
    setIsSaving(true)
    const data = buildInvoiceData()
    const subtotal = data.items.reduce((sum, item) => sum + item.quantity * item.rate, 0)
    const total = subtotal // tax = 0

    try {
      await saveInvoice({
        invoiceNumber: data.invoiceNumber,
        senderName: data.senderName,
        billTo: data.billTo,
        invoiceDate: invoiceDate,
        dateRangeStr: data.dateRangeStr,
        items: data.items.map(i => ({
          name: i.name,
          quantity: i.quantity,
          rate: i.rate,
          amount: i.quantity * i.rate,
        })),
        subtotal,
        taxRate: 0,
        total,
        notes: `Bank Name: ${defaults.bank.bankName}\nAddress: ${defaults.bank.address}\nRouting Number: ${defaults.bank.routingNumber}\nAccount Number: ${defaults.bank.accountNumber}`,
      })

      downloadInvoicePdf(data)
      toast.success('Invoice saved and downloaded!')
      router.refresh()
    } catch {
      toast.error('Failed to save invoice')
    } finally {
      setIsSaving(false)
    }
  }

  const handleRequestDelete = async (inv: InvoiceHistoryItem) => {
    setInvoicePendingDelete(inv)
    const confirmed = await deleteConfirm()
    if (!confirmed) return

    try {
      await deleteInvoice(inv.id)
      toast.success('Invoice deleted')
      router.refresh()
    } catch {
      toast.error('Failed to delete invoice')
    }
  }

  const handleTogglePaid = async (id: string, currentPaid: boolean) => {
    try {
      await toggleInvoicePaid(id, !currentPaid)
      toast.success(!currentPaid ? 'Marked as paid' : 'Marked as unpaid')
      router.refresh()
    } catch {
      toast.error('Failed to update status')
    }
  }

  const handleRedownload = (item: InvoiceHistoryItem) => {
    const [y, m, d] = item.invoice_date.split('-').map(Number)
    const data: InvoiceData = {
      senderName: item.sender_name,
      billTo: item.bill_to,
      invoiceNumber: item.invoice_number,
      invoiceDate: new Date(y, m - 1, d),
      dateRangeStr: item.date_range_str || '',
      items: item.items.map(i => ({
        name: i.name,
        quantity: i.quantity,
        rate: i.rate,
      })),
      taxRate: item.tax_rate,
      bankDetails: defaults.bank,
    }
    downloadInvoicePdf(data)
    toast.success('Invoice re-downloaded!')
  }

  const handleStepChange = (next: StepValue) => {
    const nextNum = Number(next)
    if (nextNum <= step || parsedData) {
      setStep(nextNum)
    } else {
      toast.info('Upload an Excel file or load from timesheet first')
    }
  }

  // Calculate totals for preview (using effective billable hours)
  const effectiveProjects = getEffectiveProjects()
  const totalActualHours = projects.reduce((sum, p) => sum + p.totalHours, 0)
  const totalBillableHours = effectiveProjects.reduce((sum, p) => sum + p.billableHours, 0)
  const subtotal = effectiveProjects.reduce((sum, p) => sum + p.billableHours * rate, 0)
  const total = subtotal
  const isCapped = maxBillableHours > 0 && totalActualHours > maxBillableHours

  return (
    <div className="container pb-24">
      {/* Page Header */}
      <header className="mb-6">
        <h2 className="text-xl font-bold text-slate-100">Generate Invoice</h2>
        <p className="mt-1 text-sm text-slate-400">
          Upload worklog Excel, review data, and generate PDF invoices.
        </p>
      </header>

      {/* Step Indicator */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <GlassTabs<StepValue>
          aria-label="Invoice workflow steps"
          size="md"
          value={String(step) as StepValue}
          onValueChange={handleStepChange}
          options={[
            { value: '1', label: '1. Upload' },
            { value: '2', label: '2. Review' },
            { value: '3', label: '3. Preview' },
          ]}
        />

        {fileName && (
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-400">
            <FileBadgeIcon />
            {fileName}
          </span>
        )}
      </div>

      {/* Step 1: Upload or Load from Timesheet */}
      {step === 1 && (
        <div>
          <div
            className={`relative cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
              isDragging
                ? 'border-indigo-400 bg-indigo-500/10'
                : 'border-white/15 bg-white/[0.03] hover:border-indigo-400/60 hover:bg-indigo-500/[0.04]'
            }`}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleInputChange}
              className="absolute inset-0 cursor-pointer opacity-0"
              id="file-upload"
              aria-label="Upload worklog Excel file"
            />
            <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-indigo-500/10 text-indigo-400">
              <UploadCloudIcon />
            </div>
            <p className="mb-1.5 text-lg font-bold text-slate-100">
              Drop your worklog Excel file here
            </p>
            <p className="text-sm text-slate-400">
              or click to browse • Supports .xlsx, .xls
            </p>
          </div>

          <TimesheetInvoicePicker
            members={members}
            onLoaded={({ projects: loaded, startDate, endDate, label }) => {
              const grandTotal = loaded.reduce((s, p) => s + p.totalHours, 0)
              setParsedData({ user: label, projects: loaded, grandTotalHours: grandTotal })
              setProjects(
                loaded.map((p) => ({
                  originalName: p.name,
                  displayName: defaults.projectMapping[p.name] || p.name,
                  totalHours: p.totalHours,
                  billableHours: p.totalHours,
                }))
              )
              setFileName(label)
              setDateRangeStr(`${startDate}_${endDate}`)
              setInvoiceDate(endDate)
              setStep(2)
            }}
          />
        </div>
      )}

      {/* Step 2: Review & Configure */}
      {step === 2 && parsedData && (
        <div className="space-y-6">
          {/* Parsed Projects */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-100">Project Name Mapping</h3>
              <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-400 tabular-nums">
                {parsedData.grandTotalHours.toFixed(2)}h total
              </span>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {projects.map((p, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <span className="min-w-[120px] text-sm text-slate-400">
                      {p.originalName}
                    </span>
                    <span className="text-slate-500" aria-hidden>→</span>
                    <GlassInput
                      size="md"
                      material="clear"
                      className="w-full sm:w-64"
                      aria-label={`Display name for ${p.originalName}`}
                      value={p.displayName}
                      onValueChange={(val) => updateProjectName(i, val)}
                    />
                  </div>
                  <span className="text-sm font-bold text-indigo-400 tabular-nums">
                    {p.totalHours.toFixed(2)}h
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Invoice Config */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-100">Invoice Details</h3>
              <Switch
                size="sm"
                label="Cap billable hours"
                checked={maxBillableHours > 0}
                onChange={(checked) => {
                  if (checked) {
                    setMaxBillableHours(lastCap)
                  } else {
                    if (maxBillableHours > 0) setLastCap(maxBillableHours)
                    setMaxBillableHours(0)
                  }
                }}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Sender Name
                </span>
                <GlassInput
                  size="md"
                  material="clear"
                  className="w-full"
                  value={senderName}
                  onValueChange={setSenderName}
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Bill To
                </span>
                <GlassInput
                  size="md"
                  material="clear"
                  className="w-full"
                  value={billTo}
                  onValueChange={setBillTo}
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Invoice #
                </span>
                <GlassInput
                  size="md"
                  type="number"
                  clearable={false}
                  material="clear"
                  className="w-full"
                  value={String(invoiceNumber)}
                  onValueChange={(val) => setInvoiceNumber(parseInt(val, 10) || 1)}
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Invoice Date
                </span>
                <GlassInput
                  size="md"
                  type="date"
                  clearable={false}
                  material="clear"
                  className="w-full"
                  inputClassName="[color-scheme:dark]"
                  value={invoiceDate}
                  onValueChange={setInvoiceDate}
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Hourly Rate
                </span>
                <GlassInput
                  size="md"
                  type="number"
                  step="0.01"
                  start="$"
                  clearable={false}
                  material="clear"
                  className="w-full"
                  value={String(rate)}
                  onValueChange={(val) => setRate(parseFloat(val) || 0)}
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Max Billable Hours (0 = no cap)
                </span>
                <GlassInput
                  size="md"
                  type="number"
                  step="0.5"
                  end="h"
                  clearable={false}
                  material="clear"
                  className="w-full"
                  value={String(maxBillableHours)}
                  onValueChange={(val) => {
                    const parsed = parseFloat(val) || 0
                    setMaxBillableHours(parsed)
                    if (parsed > 0) setLastCap(parsed)
                  }}
                  placeholder="0 = bill all hours"
                />
              </label>
            </div>

            {/* Billing Summary */}
            <div className="mt-5 space-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Actual Hours</span>
                <span className="font-semibold text-slate-100 tabular-nums">
                  {totalActualHours.toFixed(2)}h
                </span>
              </div>
              {isCapped && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-amber-300">Capped to Max</span>
                  <span className="font-semibold text-amber-300 tabular-nums">
                    {totalBillableHours.toFixed(2)}h
                  </span>
                </div>
              )}
              <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-lg font-extrabold">
                <span className="text-slate-400">Estimated Total</span>
                <span className="text-indigo-400 tabular-nums">${total.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <GlassButton
              size="md"
              material="clear"
              iconPosition="start"
              icon={<ArrowLeftIcon />}
              onClick={() => setStep(1)}
            >
              Back
            </GlassButton>
            <GlassButton
              size="md"
              material="tinted"
              className="bg-indigo-500 text-white"
              icon={<ArrowRightIcon />}
              onClick={() => setStep(3)}
            >
              Preview Invoice
            </GlassButton>
          </div>
        </div>
      )}

      {/* Step 3: Preview & Download */}
      {step === 3 && parsedData && (
        <div className="space-y-6">
          {/* Live Preview */}
          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white p-6 text-neutral-800 shadow-lg">
            {/* Header */}
            <div className="mb-5 flex items-start justify-between gap-4">
              <span className="text-xl font-extrabold text-neutral-900">{senderName}</span>
              <div className="text-right">
                <div className="text-2xl font-extrabold text-neutral-900">INVOICE</div>
                <div className="mt-0.5 text-sm text-neutral-500"># {invoiceNumber}</div>
              </div>
            </div>

            {/* Meta */}
            <div className="mb-5 flex flex-wrap justify-between gap-4 border-t border-neutral-200 pt-4">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                  Bill To
                </span>
                <span className="text-sm font-bold text-neutral-800">{billTo}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                  Date
                </span>
                <span className="text-sm font-bold text-neutral-800">
                  {(() => {
                    const [y, m, d] = invoiceDate.split('-').map(Number)
                    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  })()}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                  Balance Due
                </span>
                <span className="rounded-md bg-neutral-100 px-3 py-1 text-sm font-extrabold text-neutral-900 tabular-nums">
                  ${total.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Table */}
            <table className="mb-5 w-full border-collapse text-sm">
              <thead>
                <tr className="bg-neutral-800 text-white">
                  <th className="px-3 py-2.5 text-left font-semibold">Item</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Quantity</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Rate</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {effectiveProjects.map((p, i) => (
                  <tr key={i} className="border-b border-neutral-100 even:bg-neutral-50">
                    <td className="px-3 py-2.5">{p.displayName}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {p.billableHours.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">${rate.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      ${(p.billableHours * rate).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals */}
            <div className="mb-5 flex flex-col items-end gap-1.5">
              <div className="flex gap-10 text-sm">
                <span className="min-w-20 text-neutral-500">Subtotal</span>
                <span className="min-w-20 text-right font-semibold tabular-nums">
                  ${subtotal.toFixed(2)}
                </span>
              </div>
              <div className="flex gap-10 text-sm">
                <span className="min-w-20 text-neutral-500">Tax (0%)</span>
                <span className="min-w-20 text-right font-semibold tabular-nums">$0.00</span>
              </div>
              <div className="flex gap-10 border-t border-neutral-300 pt-1.5 text-base font-extrabold">
                <span className="min-w-20 text-neutral-500">Total</span>
                <span className="min-w-20 text-right tabular-nums">${total.toFixed(2)}</span>
              </div>
            </div>

            {/* Notes */}
            <div className="mt-4 pt-4">
              <p className="mb-2 text-sm font-bold text-neutral-800">Notes</p>
              <p className="text-xs leading-relaxed text-neutral-600">
                Bank Name: {defaults.bank.bankName}
              </p>
              <p className="text-xs leading-relaxed text-neutral-600">
                Address: {defaults.bank.address}
              </p>
              <p className="text-xs leading-relaxed text-neutral-600">
                Routing Number: {defaults.bank.routingNumber}
              </p>
              <p className="text-xs leading-relaxed text-neutral-600">
                Account Number: {defaults.bank.accountNumber}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton
              size="md"
              material="clear"
              iconPosition="start"
              icon={<ArrowLeftIcon />}
              onClick={() => setStep(2)}
            >
              Edit
            </GlassButton>
            <GlassButton
              size="md"
              material="tinted"
              className="bg-indigo-500 text-white"
              onClick={handleSaveAndGenerate}
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : 'Save & Download PDF'}
            </GlassButton>
            <GlassButton
              size="md"
              material="clear"
              onClick={handleGenerate}
            >
              Download Only
            </GlassButton>
          </div>
        </div>
      )}

      <InvoiceHistoryList
        invoiceHistory={invoiceHistory}
        onTogglePaid={(inv) => handleTogglePaid(inv.id, inv.is_paid)}
        onDownload={handleRedownload}
        onDelete={handleRequestDelete}
      />

      {/* Delete Invoice Confirmation Alert */}
      <GlassDialog alert controller={deleteConfirm.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>
            Delete Invoice #{invoicePendingDelete?.invoice_number ?? ''}?
          </GlassDialogTitle>
          <GlassDialogDescription>
            This invoice will be permanently removed from your history.
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              Delete Invoice
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}
