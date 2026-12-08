'use client'

import styles from './page.module.css'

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

interface InvoiceHistoryListProps {
  invoiceHistory: InvoiceHistoryItem[]
  onTogglePaid: (inv: InvoiceHistoryItem) => void
  onDownload: (inv: InvoiceHistoryItem) => void
  onDelete: (id: string) => void
}

export default function InvoiceHistoryList({
  invoiceHistory,
  onTogglePaid,
  onDownload,
  onDelete,
}: InvoiceHistoryListProps) {
  return (
    <section className={`${styles.historySection} animate-fade-in-up delay-3`}>
      <div className={styles.historyHeader}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>Invoice History</h3>
        {invoiceHistory.length > 0 && (
          <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
            <span className={styles.grandTotal} style={{ background: 'rgba(34, 197, 94, 0.1)', color: 'var(--tertiary)' }}>
              ${invoiceHistory.filter((i) => i.is_paid).reduce((s, i) => s + i.total, 0).toFixed(2)} paid
            </span>
            <span className={styles.grandTotal} style={{ background: 'rgba(234, 179, 8, 0.1)', color: '#FACC15' }}>
              ${invoiceHistory.filter((i) => !i.is_paid).reduce((s, i) => s + i.total, 0).toFixed(2)} unpaid
            </span>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        {invoiceHistory.length === 0 && (
          <p className="text-muted" style={{ padding: '1rem' }}>No invoices generated yet.</p>
        )}
        {invoiceHistory.map((inv) => (
          <div key={inv.id} className={`glass-card ${styles.historyCard}`}>
            <div className={styles.historyInfo}>
              <div className={styles.historyIcon}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <p className={styles.historyName}>Invoice #{inv.invoice_number}</p>
                  <span className={`badge ${inv.is_paid ? 'badge-success' : 'badge-info'}`}>
                    {inv.is_paid ? 'Paid' : 'Unpaid'}
                  </span>
                </div>
                <p className={styles.historyMeta}>
                  {inv.sender_name} → {inv.bill_to} •{' '}
                  {(() => {
                    const [y, m, d] = inv.invoice_date.split('-').map(Number)
                    return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                  })()}
                  {inv.date_range_str && ` • ${inv.date_range_str.replace('_', ' - ')}`}
                </p>
              </div>
            </div>
            <div className={styles.historyRight}>
              <span className={`${styles.historyTotal} tabular-nums`}>${inv.total.toFixed(2)}</span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => onTogglePaid(inv)}
                title={inv.is_paid ? 'Mark as unpaid' : 'Mark as paid'}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={inv.is_paid ? 'var(--tertiary)' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                  {inv.is_paid && <polyline points="22 4 12 14.01 9 11.01" />}
                  {!inv.is_paid && <circle cx="12" cy="12" r="1" />}
                </svg>
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => onDownload(inv)}
                title="Re-download PDF"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
              </button>
              <button
                className={styles.deleteBtn}
                onClick={() => onDelete(inv.id)}
                title="Delete Invoice"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                </svg>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
