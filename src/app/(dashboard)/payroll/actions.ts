'use server'

import { createAdminClient } from '@/utils/supabase/admin'
import { revalidatePath } from 'next/cache'
import { requireAuth } from '@/utils/auth'

export async function deletePayrollRun(runId: string) {
  const { user } = await requireAuth('admin')
  const supabase = createAdminClient()

  // Atomically un-pays the run's entries, snapshots the run into
  // payroll_audit, and deletes it.
  const { error } = await supabase.rpc('delete_payroll_run', {
    p_run_id: runId,
    p_actor_id: user.id,
  })

  if (error) {
    console.error('delete_payroll_run failed:', error)
    throw new Error('Failed to delete payroll run')
  }

  revalidatePath('/payroll')
  revalidatePath('/payroll/run')
  revalidatePath('/projects')
}

export async function getPayrollPayslipData(runId: string) {
  await requireAuth('admin')
  const supabase = createAdminClient()

  const [{ data: run, error: runError }, { data: entries, error: entriesError }] = await Promise.all([
    supabase.from('payroll').select('*').eq('id', runId).single(),
    supabase
      .from('time_entries')
      .select('date, duration_minutes, task_description, projects(name), profiles(full_name, hourly_rate, exchange_rate, pricing_type, fixed_salary, bank_name, bank_number)')
      .eq('payroll_id', runId)
      .order('date', { ascending: true }),
  ])

  if (runError || !run) {
    throw new Error('Payroll run not found')
  }
  if (entriesError) {
    throw new Error('Failed to load payroll entries')
  }

  return { run, entries: entries || [] }
}
