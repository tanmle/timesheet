'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { getPayrollPayslipData } from './actions'
import { generatePayslipPdf } from '@/utils/generatePayslipPdf'

export default function DownloadPayslipButton({ runId }: { runId: string }) {
  const [loading, setLoading] = useState(false)

  const handleDownload = async () => {
    setLoading(true)
    const toastId = toast.loading('Generating payslip PDF...')

    try {
      const { run, entries } = await getPayrollPayslipData(runId)
      const firstProfile = (entries[0] as any)?.profiles
      const employeeName =
        firstProfile?.full_name || run.month_name.split(' - ')[0] || 'Employee'

      // Prefer the rates snapshotted on the run (what was actually paid);
      // fall back to the current profile only for runs created before snapshots existed.
      const hasSnapshot = run.pricing_type != null
      const doc = await generatePayslipPdf({
        payrollId: run.id,
        periodLabel: run.month_name,
        paidAt: run.created_at,
        status: run.status || 'paid',
        employeeName,
        pricingType: hasSnapshot ? run.pricing_type : firstProfile?.pricing_type,
        hourlyRate: hasSnapshot ? run.hourly_rate : firstProfile?.hourly_rate,
        fixedSalary: hasSnapshot ? run.fixed_salary : firstProfile?.fixed_salary,
        exchangeRate: hasSnapshot ? run.exchange_rate : firstProfile?.exchange_rate,
        bankName: firstProfile?.bank_name,
        bankNumber: firstProfile?.bank_number,
        totalHours: Number(run.total_hours) || 0,
        totalAmountVND: Number(run.total_amount) || 0,
        entries: entries.map((e: any) => ({
          date: e.date,
          projectName: e.projects?.name || '-',
          taskDescription: e.task_description,
          hours: (e.duration_minutes || 0) / 60,
        })),
      })

      const safeName = run.month_name.replace(/[^a-zA-Z0-9_-]+/g, '_')
      doc.save(`Payslip_${safeName}.pdf`)
      toast.success('Payslip downloaded', { id: toastId })
    } catch (error) {
      console.error('Download payslip error:', error)
      toast.error('Failed to generate payslip PDF', { id: toastId })
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={loading}
      title="Download Payslip PDF"
      className="btn btn-ghost"
      style={{ padding: '6px 10px', fontSize: '0.75rem' }}
    >
      {loading ? '...' : 'Payslip'}
    </button>
  )
}
