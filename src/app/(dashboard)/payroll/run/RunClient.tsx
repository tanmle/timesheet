'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import styles from './page.module.css'
import Link from 'next/link'
import {
  toggleEntryPaidStatus,
  processEmployeePayroll,
  createPendingPayrollRun,
  confirmPendingPayrollRun,
  cancelPendingPayrollRun,
} from './actions'
import ModalOverlay from '@/components/ModalOverlay'
import { calculateEmployeeSelectedTotals } from '@/utils/payroll'
import { getVietQRUrl } from '@/utils/vietqr'
import { createClient } from '@/utils/supabase/client'

type Profile = {
  id: string
  full_name: string
  avatar_url: string | null
  hourly_rate: number
  exchange_rate: number
  pricing_type?: string
  fixed_salary?: number
  bank_name: string | null
  bank_number: string | null
}

type EmployeeData = {
  profile: Profile
  totalHours: number
  totalAmountUSD: number
  totalAmountVND: number
  isFixed?: boolean
  entries: any[]
}

export default function RunClient({ 
  employeeDataObj,
  initialParams,
  businessDaysInMonth = 22
}: { 
  employeeDataObj: Record<string, EmployeeData>,
  initialParams?: { user_id?: string, month?: string, year?: string },
  businessDaysInMonth?: number
}) {
  const router = useRouter()
  const [payingEmpId, setPayingEmpId] = useState<string | null>(null)
  const [transferNote, setTransferNote] = useState('')
  const [qrError, setQrError] = useState(false)
  const [pendingRun, setPendingRun] = useState<{
    runId: string
    paymentCode: string
    empId: string
    periodLabel: string
    amountVND: number
  } | null>(null)
  const [creatingPending, setCreatingPending] = useState(false)
  const [filterMode, setFilterMode] = useState<'all' | 'hourly' | 'fixed' | 'missing-bank'>('all')

  // Listen for auto-mark-paid via Supabase Realtime when a pending QR run is open
  useEffect(() => {
    if (!pendingRun) return
    const supabase = createClient()
    const channel = supabase
      .channel(`payroll-auto-paid-${pendingRun.runId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'payroll',
          filter: `id=eq.${pendingRun.runId}`,
        },
        (payload) => {
          const updated = payload.new as { status?: string }
          if (updated?.status === 'paid') {
            toast.success(
              `Auto-marked PAID via VCB (${pendingRun.paymentCode})!`
            )
            setPendingRun(null)
            setPayingEmpId(null)
            router.refresh()
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [pendingRun, router])
  
  // Track selected IDs for all entries across all employees
  const allInitialIds = Object.values(employeeDataObj).flatMap(emp => emp.entries.map(e => e.id))
  const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(new Set(allInitialIds))

  const employeeData = Object.values(employeeDataObj)

  const handlePayClick = (empId: string) => {
    const emp = employeeDataObj[empId]
    const firstDate = emp?.entries.find((e) => selectedEntryIds.has(e.id))?.date
    const qrMonth =
      initialParams?.month !== undefined
        ? String(Number(initialParams.month) + 1).padStart(2, '0')
        : firstDate
          ? firstDate.slice(5, 7)
          : String(new Date().getMonth() + 1).padStart(2, '0')
    const qrYear =
      initialParams?.year ?? (firstDate ? firstDate.slice(0, 4) : String(new Date().getFullYear()))
    setTransferNote(`Thanh toan luong T${qrMonth}/${qrYear}`)
    setQrError(false)
    setPayingEmpId(empId)
  }

  const closePayModal = () => {
    setPayingEmpId(null)
    setQrError(false)
    setPendingRun(null)
  }

  const handleStartAutoMatchQR = async (empId: string) => {
    const emp = employeeDataObj[empId]
    if (!emp) return
    const selectedForThisEmp = emp.entries.filter(e => selectedEntryIds.has(e.id))
    const entryIds = selectedForThisEmp.map(e => e.id)
    if (entryIds.length === 0) {
      toast.error('No entries selected for this payout.')
      return
    }
    const { totalVND: selectedTotalVND } =
      calculateEmployeeSelectedTotals(selectedForThisEmp, emp.profile, businessDaysInMonth)

    setCreatingPending(true)
    try {
      const res = await createPendingPayrollRun(empId, entryIds, selectedTotalVND)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      const baseNote = transferNote.replace(/\s*MDPAY[A-Z0-9]+$/i, '').trim()
      setTransferNote(`${baseNote} ${res.paymentCode}`.trim())
      setQrError(false)
      setPendingRun({
        runId: res.runId,
        paymentCode: res.paymentCode,
        empId,
        periodLabel: res.periodLabel,
        amountVND: res.amountVND,
      })
      toast.success(`QR ready with code ${res.paymentCode} — waiting for VCB transfer`)
    } finally {
      setCreatingPending(false)
    }
  }

  const handleCancelPending = async () => {
    if (!pendingRun) {
      closePayModal()
      return
    }
    const res = await cancelPendingPayrollRun(pendingRun.runId)
    if (!res.ok) {
      toast.error(res.error || 'Failed to cancel pending run')
      return
    }
    toast.info('Pending payroll cancelled')
    closePayModal()
    router.refresh()
  }

  const handleCopyAccount = async (accountNumber: string) => {
    try {
      await navigator.clipboard.writeText(accountNumber)
      toast.success('Account number copied')
    } catch {
      toast.error('Failed to copy account number')
    }
  }

  const toggleEntry = (id: string) => {
    const next = new Set(selectedEntryIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedEntryIds(next)
  }

  const handleMarkAsPaid = async (empId: string) => {
    const emp = employeeDataObj[empId]
    if (!emp) return
    
    const toastId = toast.loading(`Processing payroll for ${emp.profile.full_name}...`)
    
    try {
      if (pendingRun && pendingRun.empId === empId) {
        const res = await confirmPendingPayrollRun(
          pendingRun.runId,
          empId,
          pendingRun.periodLabel,
          pendingRun.amountVND
        )
        if (!res.ok) {
          toast.error(res.error || 'Failed to confirm payment', { id: toastId })
          return
        }
        toast.success(`Payroll processed for ${emp.profile.full_name}!`, { id: toastId })
        closePayModal()
        router.refresh()
        return
      }

      // Filter the employee's entries by the global selection state
      const selectedForThisEmp = emp.entries.filter(e => selectedEntryIds.has(e.id))
      const entryIds = selectedForThisEmp.map(e => e.id)
      
      if (entryIds.length === 0) {
        toast.error('No entries selected for this payout.', { id: toastId })
        return
      }

      // Amount shown in the modal / QR; the server recomputes and must agree.
      const { totalVND: selectedTotalVND } =
        calculateEmployeeSelectedTotals(selectedForThisEmp, emp.profile, businessDaysInMonth)

      const res = await processEmployeePayroll(emp.profile.id, selectedTotalVND, entryIds)
      if (!res.ok) {
        toast.error(res.error, { id: toastId })
        return
      }
      
      toast.success(`Payroll processed for ${emp.profile.full_name}`, { id: toastId })
      closePayModal()
      router.refresh()
    } catch (error) {
      toast.error('Failed to process payment. Please try again.', { id: toastId })
      console.error(error)
    }
  }

  return (
    <div className="container" style={{ paddingBottom: '100px' }}>
      {/* Header */}
      <header className={`${styles.header} animate-fade-in-up`}>
        <div className={styles.headerTop} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div className={styles.titleWrap} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
            <Link href="/payroll" className={styles.backBtn} aria-label="Back" style={{ color: 'var(--on-surface)' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </Link>
            <h1 style={{ fontSize: '2rem', fontWeight: 800, margin: 0 }}>Run Payroll</h1>
          </div>
          
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--on-surface-variant)', fontWeight: 600 }}>Period:</span>
            <select 
              className="input-field" 
              value={initialParams?.month ?? ''} 
              onChange={(e) => {
                const url = new URL(window.location.href)
                if (e.target.value !== '') url.searchParams.set('month', e.target.value)
                else url.searchParams.delete('month')
                // Default to current year if not set
                if (!url.searchParams.has('year')) url.searchParams.set('year', new Date().getFullYear().toString())
                router.push(url.pathname + url.search)
              }}
              style={{ padding: '8px 12px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)' }}
            >
              <option value="" style={{ color: '#000' }}>All Unpaid</option>
              {["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((m, i) => (
                <option key={i} value={i} style={{ color: '#000' }}>{m}</option>
              ))}
            </select>
          </div>
        </div>
        <p className="text-muted" style={{ marginLeft: 'var(--space-10)', marginTop: 'var(--space-2)' }}>Review and process payouts securely.</p>
      </header>
      
      {employeeData.length === 0 && (
         <div className="glass-card animate-fade-in-up delay-1" style={{ padding: 'var(--space-6)', textAlign: 'center' }}>
            <p className="text-muted">No unbilled time entries found.</p>
         </div>
      )}

      {/* Summary & Quick Filters */}
      {employeeData.length > 0 && (() => {
        let grandTotalVND = 0
        let missingBankCount = 0
        for (const emp of employeeData) {
          const sel = emp.entries.filter(e => selectedEntryIds.has(e.id))
          grandTotalVND += calculateEmployeeSelectedTotals(sel, emp.profile, businessDaysInMonth).totalVND
          if (!emp.profile.bank_name || !emp.profile.bank_number) missingBankCount++
        }
        return (
          <section className="glass-card animate-fade-in-up delay-1" style={{ padding: 'var(--space-4)', marginBottom: 'var(--space-5)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-4)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)', alignItems: 'center' }}>
              <div>
                <div className="text-muted" style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase' }}>Total Selected Payout</div>
                <div className="tabular-nums" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--tertiary)' }}>
                  {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(grandTotalVND)}
                </div>
              </div>
              <div>
                <div className="text-muted" style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase' }}>Employees</div>
                <div className="tabular-nums" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{employeeData.length}</div>
              </div>
              {missingBankCount > 0 && (
                <span className="badge badge-warning">{missingBankCount} missing bank info</span>
              )}
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {([
                { id: 'all', label: 'All' },
                { id: 'hourly', label: 'Hourly' },
                { id: 'fixed', label: 'Fixed' },
                { id: 'missing-bank', label: 'Missing Bank' },
              ] as const).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={filterMode === tab.id ? 'btn btn-primary' : 'btn btn-ghost'}
                  style={{ fontSize: '0.75rem', padding: '5px 10px', borderRadius: '999px', minHeight: 'auto' }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </section>
        )
      })()}

      {/* Employee List */}
      <div className={`${styles.employeeList} animate-fade-in-up delay-1`} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        {employeeData.filter(emp => {
          if (filterMode === 'hourly') return emp.profile.pricing_type !== 'fixed'
          if (filterMode === 'fixed') return emp.profile.pricing_type === 'fixed'
          if (filterMode === 'missing-bank') return !emp.profile.bank_name || !emp.profile.bank_number
          return true
        }).map((emp) => {
          const initials = (emp.profile.full_name || 'U').split(' ').map((n: string) => n[0]).join('').substring(0, 2)
          
          // Calculate filtered summary for this employee
          const selectedEntries = emp.entries.filter(e => selectedEntryIds.has(e.id))
          const {
            totalVND: currentTotalVND,
            totalHours: currentTotalHours,
            uniqueDays,
            businessDaysDisplay,
          } = calculateEmployeeSelectedTotals(selectedEntries, emp.profile, businessDaysInMonth)

          return (
            <div key={emp.profile.id} className={`glass-card ${styles.employeeCard}`} style={{ padding: 'var(--space-5)' }}>
              <div className={styles.cardHeader} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 'var(--space-4)' }}>
                <div className={styles.employeeInfo} style={{ display: 'flex', gap: 'var(--space-4)', alignItems: 'center' }}>
                  <div className={styles.avatar} style={{ width: '48px', height: '48px', borderRadius: 'var(--radius-full)', background: 'linear-gradient(135deg, var(--secondary) 0%, var(--primary-container) 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800, fontSize: '1rem' }}>
                    <span>{initials}</span>
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <h2 className={styles.employeeName} style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: 'var(--on-surface)' }}>{emp.profile.full_name}</h2>
                      {initialParams?.user_id === emp.profile.id && (
                        <span style={{ background: 'rgba(234, 179, 8, 0.15)', color: '#FACC15', fontSize: '0.65rem', padding: '2px 8px', borderRadius: '4px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', border: '1px solid rgba(234, 179, 8, 0.3)' }}>
                          Request Target
                        </span>
                      )}
                    </div>
                    <p className={styles.employeeRole} style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: 'var(--on-surface-variant)' }}>
                      {(emp.isFixed || emp.profile.pricing_type === 'fixed') ? (
                        <>
                          Fixed: <strong style={{ color: 'var(--on-surface)' }}>{uniqueDays} / {businessDaysDisplay} days</strong> selected ({selectedEntries.length} items)
                        </>
                      ) : (
                        <>
                          Selected: <strong style={{ color: 'var(--on-surface)' }}>{currentTotalHours.toFixed(1)}h</strong> ({selectedEntries.length} items)
                        </>
                      )}
                      {(emp.isFixed || emp.profile.pricing_type === 'fixed') && (
                        <span style={{ marginLeft: '8px', fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(168, 85, 247, 0.15)', color: '#C084FC', fontWeight: 700 }}>FIXED SALARY</span>
                      )}
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                  <span className={`${styles.totalAmount} tabular-nums`} style={{ fontSize: '1.5rem', fontWeight: 800, color: currentTotalVND > 0 ? 'var(--primary)' : 'var(--outline)' }}>
                    {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(currentTotalVND)}
                  </span>
                  <button 
                    onClick={() => handlePayClick(emp.profile.id)} 
                    className="btn btn-primary btn-sm" 
                    style={{ padding: '6px 20px' }}
                    disabled={currentTotalVND === 0}
                  >
                    Pay Selected
                  </button>
                </div>
              </div>

              {/* Individual Entries Breakdown with Checkboxes */}
              <div className={styles.entriesBreakdown} style={{ marginTop: 'var(--space-4)', paddingTop: 'var(--space-4)', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                {emp.entries.map((entry) => (
                  <label key={entry.id} className={styles.breakdownRow} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                    <input 
                      type="checkbox" 
                      checked={selectedEntryIds.has(entry.id)} 
                      onChange={() => toggleEntry(entry.id)}
                      style={{ width: '18px', height: '18px', accentColor: 'var(--primary)', cursor: 'pointer' }}
                    />
                    <div style={{ flex: 1, display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                      <div style={{ display: 'flex', gap: '12px', color: selectedEntryIds.has(entry.id) ? 'var(--on-surface)' : 'var(--outline)' }}>
                        <span style={{ minWidth: '80px', fontWeight: 600 }}>
                          {(() => {
                            const [y, m, d] = entry.date.split('-').map(Number)
                            return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                          })()}
                        </span>
                        <span>{entry.task_description}</span>
                      </div>
                      <span style={{ fontWeight: 700, color: selectedEntryIds.has(entry.id) ? 'var(--primary)' : 'var(--outline)' }}>
                        {entry.duration_minutes / 60}h
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {/* Payment Modal */}
      {payingEmpId && (() => {
        const emp = employeeDataObj[payingEmpId]
        const selectedForThisEmp = emp.entries.filter(e => selectedEntryIds.has(e.id))
        const { totalVND: selectedTotalVND } = calculateEmployeeSelectedTotals(
          selectedForThisEmp,
          emp.profile,
          businessDaysInMonth
        )
        const firstDate = selectedForThisEmp[0]?.date
        const qrMonth =
          initialParams?.month !== undefined
            ? String(Number(initialParams.month) + 1).padStart(2, '0')
            : firstDate
              ? firstDate.slice(5, 7)
              : String(new Date().getMonth() + 1).padStart(2, '0')
        const qrYear =
          initialParams?.year ?? (firstDate ? firstDate.slice(0, 4) : String(new Date().getFullYear()))

        return (
          <ModalOverlay onClose={closePayModal}>
            <div style={{
              background: '#0F172A',
              width: '100%',
              maxWidth: '420px',
              borderRadius: '24px',
              padding: 'var(--space-6)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.8)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center'
            }} className="animate-fade-in-up">
              
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 'var(--space-2)' }}>Scan to Pay {emp.profile.full_name}</h3>
              
              <p style={{ margin: '0 0 var(--space-6) 0', color: 'var(--on-surface-variant)', fontSize: '0.9rem' }}>
                Amount Due ({selectedForThisEmp.length} items): <br/>
                <strong style={{ color: 'var(--primary)', fontSize: '1.4rem' }}>{new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(selectedTotalVND)}</strong>
              </p>

              {emp.profile.bank_name && emp.profile.bank_number ? (
                qrError ? (
                  <div style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#EF4444', padding: 'var(--space-5)', borderRadius: '16px', marginBottom: 'var(--space-4)', width: '100%' }}>
                    <p style={{ fontWeight: 600, margin: 0 }}>Could not load VietQR</p>
                    <p style={{ fontSize: '0.8rem', margin: '4px 0 0 0', opacity: 0.8 }}>
                      Check that Bank Name ({emp.profile.bank_name}) is a valid VietQR bank code (e.g. VCB, TCB, MB, TPB).
                    </p>
                  </div>
                ) : (
                  <div style={{ background: '#fff', padding: '16px', borderRadius: '16px', marginBottom: 'var(--space-4)' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getVietQRUrl({
                        bankName: emp.profile.bank_name,
                        bankNumber: emp.profile.bank_number,
                        amount: selectedTotalVND,
                        addInfo: transferNote || `Thanh toan luong T${qrMonth}/${qrYear}`,
                        accountName: emp.profile.full_name,
                      })}
                      alt="VietQR code"
                      onError={() => setQrError(true)}
                      style={{ width: '250px', height: '250px', display: 'block' }}
                    />
                  </div>
                )
              ) : (
                <div style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#EF4444', padding: 'var(--space-6)', borderRadius: '16px', marginBottom: 'var(--space-4)', width: '100%' }}>
                  <p style={{ fontWeight: 600, margin: 0 }}>Missing Bank Details</p>
                  <p style={{ fontSize: '0.8rem', margin: '4px 0 0 0', opacity: 0.8 }}>This employee has not linked a valid bank account for VietQR processing.</p>
                </div>
              )}

              {emp.profile.bank_name && emp.profile.bank_number && (
                <div style={{ width: '100%', marginBottom: 'var(--space-4)', textAlign: 'left' }}>
                  <label htmlFor="vietqr-transfer-note" className="input-label" style={{ marginBottom: '6px', display: 'block' }}>
                    Transfer Note
                  </label>
                  <input
                    id="vietqr-transfer-note"
                    type="text"
                    className="input-field"
                    value={transferNote}
                    onChange={(e) => {
                      setQrError(false)
                      setTransferNote(e.target.value)
                    }}
                    placeholder={`Thanh toan luong T${qrMonth}/${qrYear}`}
                    style={{ fontSize: '0.85rem', padding: '8px 12px' }}
                  />
                </div>
              )}

              <div style={{ width: '100%', background: 'rgba(255,255,255,0.05)', padding: '12px', borderRadius: '12px', marginBottom: 'var(--space-6)', textAlign: 'left', fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ color: 'var(--on-surface-variant)' }}>Bank Name</span>
                  <strong style={{ color: 'var(--on-surface)' }}>{emp.profile.bank_name || 'N/A'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--on-surface-variant)' }}>Account Number</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong style={{ color: 'var(--on-surface)' }}>{emp.profile.bank_number || 'N/A'}</strong>
                    {emp.profile.bank_number && (
                      <button
                        type="button"
                        onClick={() => handleCopyAccount(emp.profile.bank_number!)}
                        className="btn btn-ghost"
                        style={{ padding: '2px 8px', fontSize: '0.75rem', minHeight: 'auto' }}
                      >
                        Copy
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {pendingRun && pendingRun.empId === payingEmpId && (
                <div style={{
                  width: '100%',
                  background: 'rgba(34, 197, 94, 0.1)',
                  border: '1px solid rgba(34, 197, 94, 0.3)',
                  color: '#4ade80',
                  padding: '10px 12px',
                  borderRadius: '12px',
                  marginBottom: 'var(--space-4)',
                  fontSize: '0.82rem',
                  textAlign: 'left',
                }}>
                  <strong>Waiting for VCB transfer...</strong>
                  <div style={{ opacity: 0.9, marginTop: '2px' }}>
                    Scan QR above. Code <code>{pendingRun.paymentCode}</code> will auto-mark this payroll as Paid when VCB notifies.
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', width: '100%' }}>
                {emp.profile.bank_name && emp.profile.bank_number && !pendingRun && (
                  <button
                    type="button"
                    onClick={() => handleStartAutoMatchQR(payingEmpId)}
                    disabled={creatingPending}
                    className="btn btn-secondary"
                    style={{ width: '100%', borderColor: 'rgba(129, 140, 248, 0.45)', color: '#c7d2fe' }}
                  >
                    {creatingPending ? 'Generating Auto-Match QR...' : 'Enable Auto-Mark Paid (Embed Code in QR)'}
                  </button>
                )}
                <div style={{ display: 'flex', gap: 'var(--space-3)', width: '100%' }}>
                  <button
                    type="button"
                    onClick={pendingRun ? handleCancelPending : closePayModal}
                    className="btn btn-secondary"
                    style={{ flex: 1 }}
                  >
                    {pendingRun ? 'Cancel Pending' : 'Cancel'}
                  </button>
                  <form action={() => handleMarkAsPaid(payingEmpId)} style={{ flex: 1, margin: 0 }}>
                    <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                      {pendingRun ? 'Confirm Manually' : 'Mark As Paid'}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </ModalOverlay>
        )
      })()}

    </div>
  )
}
