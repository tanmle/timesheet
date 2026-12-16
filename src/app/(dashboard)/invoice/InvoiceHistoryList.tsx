'use client'

import { useState } from 'react'
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass'
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'

export type InvoiceHistoryItem = {
  id: string
  invoice_number: number
  sender_name: string
  bill_to: string
  invoice_date: string
  items: { name: string; quantity: number; rate: number; amount: number }[]
  subtotal: number
  tax_rate: number
  total: number
  notes: string | null
  is_paid: boolean
  date_range_str: string | null
  created_at: string
}

type HistoryFilter = 'all' | 'unpaid' | 'paid'

interface InvoiceHistoryListProps {
  invoiceHistory: InvoiceHistoryItem[]
  onTogglePaid: (inv: InvoiceHistoryItem) => void
  onDownload: (inv: InvoiceHistoryItem) => void
  onDelete: (inv: InvoiceHistoryItem) => void
}

function DocumentIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  )
}

function CheckCircleIcon({ paid }: { paid: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={paid ? '#22c55e' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
      {paid ? <polyline points="22 4 12 14.01 9 11.01" /> : <circle cx="12" cy="12" r="1" />}
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}

function MoreHorizontalIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  )
}

export default function InvoiceHistoryList({
  invoiceHistory,
  onTogglePaid,
  onDownload,
  onDelete,
}: InvoiceHistoryListProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all')

  const paidTotal = invoiceHistory
    .filter((i) => i.is_paid)
    .reduce((s, i) => s + i.total, 0)
  const unpaidTotal = invoiceHistory
    .filter((i) => !i.is_paid)
    .reduce((s, i) => s + i.total, 0)

  const filteredInvoices = invoiceHistory.filter((inv) => {
    if (filter === 'paid') return inv.is_paid
    if (filter === 'unpaid') return !inv.is_paid
    return true
  })

  return (
    <section className="mt-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-base font-bold text-slate-100">Invoice History</h3>
          {invoiceHistory.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-400 tabular-nums">
                ${paidTotal.toFixed(2)} paid
              </span>
              <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300 tabular-nums">
                ${unpaidTotal.toFixed(2)} unpaid
              </span>
            </div>
          )}
        </div>

        {invoiceHistory.length > 0 && (
          <GlassTabs
            aria-label="Filter invoice history"
            size="sm"
            value={filter}
            onValueChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'unpaid', label: 'Unpaid' },
              { value: 'paid', label: 'Paid' },
            ]}
          />
        )}
      </div>

      <div className="flex flex-col gap-3">
        {filteredInvoices.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-slate-400">
            {invoiceHistory.length === 0
              ? 'No invoices generated yet.'
              : `No ${filter} invoices found.`}
          </div>
        ) : (
          filteredInvoices.map((inv) => {
            const [y, m, d] = inv.invoice_date.split('-').map(Number)
            const formattedDate = new Date(y, m - 1, d).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })

            return (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-400">
                    <DocumentIcon />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-100">
                        Invoice #{inv.invoice_number}
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          inv.is_paid
                            ? 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                            : 'border border-indigo-400/25 bg-indigo-500/10 text-indigo-300'
                        }`}
                      >
                        {inv.is_paid ? 'Paid' : 'Unpaid'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-400">
                      {inv.sender_name} → {inv.bill_to} • {formattedDate}
                      {inv.date_range_str && ` • ${inv.date_range_str.replace('_', ' - ')}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <span className="text-lg font-extrabold text-indigo-400 tabular-nums">
                    ${inv.total.toFixed(2)}
                  </span>

                  <GlassDropdownMenu>
                    <GlassButtonGroup
                      size="md"
                      material="clear"
                      aria-label={`Actions for Invoice #${inv.invoice_number}`}
                    >
                      <GlassButtonGroupItem
                        aria-label={inv.is_paid ? 'Mark as unpaid' : 'Mark as paid'}
                        title={inv.is_paid ? 'Mark as unpaid' : 'Mark as paid'}
                        onClick={() => onTogglePaid(inv)}
                      >
                        <CheckCircleIcon paid={inv.is_paid} />
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem
                        aria-label="Re-download PDF"
                        title="Re-download PDF"
                        onClick={() => onDownload(inv)}
                      >
                        <DownloadIcon />
                      </GlassButtonGroupItem>
                      <GlassButtonGroupSeparator />
                      <GlassDropdownMenuTrigger asChild>
                        <GlassButtonGroupItem aria-label="More invoice actions" title="More actions">
                          <MoreHorizontalIcon />
                        </GlassButtonGroupItem>
                      </GlassDropdownMenuTrigger>
                    </GlassButtonGroup>

                    <GlassDropdownMenuContent align="end">
                      <GlassDropdownMenuItem onSelect={() => onTogglePaid(inv)}>
                        {inv.is_paid ? 'Mark as Unpaid' : 'Mark as Paid'}
                      </GlassDropdownMenuItem>
                      <GlassDropdownMenuItem onSelect={() => onDownload(inv)}>
                        Download PDF
                      </GlassDropdownMenuItem>
                      <GlassDropdownMenuSeparator />
                      <GlassDropdownMenuItem
                        destructive
                        onSelect={() => onDelete(inv)}
                      >
                        Delete Invoice
                      </GlassDropdownMenuItem>
                    </GlassDropdownMenuContent>
                  </GlassDropdownMenu>
                </div>
              </div>
            )
          })
        )}
      </div>
    </section>
  )
}
