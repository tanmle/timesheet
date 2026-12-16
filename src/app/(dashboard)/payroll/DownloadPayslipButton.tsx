'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { GlassButton } from '@/components/liquid-glass'
import { getPayrollPayslipData } from './actions'
import { generatePayslipPdf } from '@/utils/generatePayslipPdf'

export default function DownloadPayslipButton({ runId }: { runId: string }) {
  const [loading, setLoading] = useState(false)

  const handleDownload = async () => {
    setLoading(true)
    const toastId = toast.loading('Generating payslip PDF...')

    try {
      const { run, entries } = await getPayrollPayslipData(runId)
      type PayslipEntry = {
        date: string
        duration_minutes: number | null
        task_description: string | null
        projects: { name?: string | null } | null
        profiles: {
          full_name?: string | null
          hourly_rate?: number | null
          exchange_rate?: number | null
          pricing_type?: string | null
          fixed_salary?: number | null
          bank_name?: string | null
          bank_number?: string | null
        } | null
      }
      const typedEntries = entries as unknown as PayslipEntry[]
      const firstProfile = typedEntries[0]?.profiles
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
        entries: typedEntries.map((e) => ({
          date: e.date,
          projectName: e.projects?.name || '-',
          taskDescription: e.task_description || '',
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
    <GlassButton
      size="md"
      material="clear"
      onClick={handleDownload}
      disabled={loading}
      aria-label="Download Payslip PDF"
      iconPosition="start"
      icon={
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      }
    >
      {loading ? 'Generating…' : 'Payslip'}
    </GlassButton>
  )
}
