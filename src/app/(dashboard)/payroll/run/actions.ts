'use server'

import { createAdminClient } from '@/utils/supabase/admin'
import { revalidatePath } from 'next/cache'
import { createNotification } from '@/utils/notifications'
import { requireAuth } from '@/utils/auth'
import { calculateEmployeeSelectedTotals, formatPeriodFromDates, roundVND } from '@/utils/payroll'
import { generatePayrollPaymentCode } from '@/utils/bankNotifications/payrollMatcher'
import { type ActionResult, describeDbError } from '@/utils/timesheet'

export async function toggleEntryPaidStatus(entryId: string, currentlyPaid: boolean) {
  await requireAuth('admin')
  const supabase = createAdminClient()

  const { error } = await supabase
    .from('time_entries')
    .update({ is_paid: !currentlyPaid })
    .eq('id', entryId)

  if (error) {
    // e.g. trying to un-pay an entry that belongs to a payroll run
    throw new Error(describeDbError(error))
  }

  // Notify the user about the payment status update
  if (!currentlyPaid) { // Only notify if we just marked it as PAID
    const { data: entry } = await supabase
      .from('time_entries')
      .select('user_id, date')
      .eq('id', entryId)
      .single()

    if (entry) {
      await createNotification({
        userId: entry.user_id,
        title: 'Entry Paid ✅',
        message: `Your entry for ${new Date(entry.date).toLocaleDateString()} has been marked as paid.`,
        type: 'success'
      })
    }
  }

  revalidatePath('/payroll/run')
  revalidatePath('/payroll')
}


/**
 * Pay out the selected unpaid entries for one employee.
 *
 * The amount is recomputed here from the database, never taken from the client.
 * `expectedAmountVND` is the amount the admin saw (and paid via QR); if the
 * server-side figure differs, the payout is refused so the recorded amount
 * always matches what was actually transferred.
 */
export async function processEmployeePayroll(
  empId: string,
  expectedAmountVND: number,
  entryIds: string[]
): Promise<ActionResult> {
  const { user: actor } = await requireAuth('admin')
  const supabase = createAdminClient()

  const uniqueIds = [...new Set(entryIds)]
  if (uniqueIds.length === 0) return { ok: false, error: 'No entries selected for payroll' }

  const [{ data: entries, error: entriesError }, { data: profile, error: profileError }] = await Promise.all([
    supabase
      .from('time_entries')
      .select('id, user_id, date, duration_minutes, is_paid, projects(exchange_rate)')
      .in('id', uniqueIds),
    supabase
      .from('profiles')
      .select('full_name, pricing_type, hourly_rate, fixed_salary, exchange_rate')
      .eq('id', empId)
      .single(),
  ])

  if (entriesError || profileError || !entries || !profile) {
    console.error('Payroll load error:', entriesError || profileError)
    return { ok: false, error: 'Failed to load payroll data' }
  }

  if (entries.length !== uniqueIds.length || entries.some(e => e.user_id !== empId || e.is_paid)) {
    return { ok: false, error: 'Some selected entries were already paid or changed. Refresh and try again.' }
  }

  const normalized = entries.map(e => ({
    date: e.date as string,
    duration_minutes: e.duration_minutes as number,
    // PostgREST types embedded many-to-one relations loosely; normalise to an object.
    projects: (Array.isArray(e.projects) ? e.projects[0] : e.projects) as { exchange_rate?: number | null } | null,
  }))

  const { totalVND, totalHours } = calculateEmployeeSelectedTotals(normalized, profile)

  if (Math.abs(totalVND - roundVND(expectedAmountVND)) > 1) {
    return {
      ok: false,
      error: `Amount changed since the page loaded (now ${totalVND.toLocaleString('vi-VN')}đ). Refresh and try again.`,
    }
  }

  const periodLabel = formatPeriodFromDates(normalized.map(e => e.date))
  const fullMonthName = `${profile.full_name} - ${periodLabel}`

  const { error: rpcError } = await supabase.rpc('process_employee_payroll', {
    p_user_id: empId,
    p_month_name: fullMonthName,
    p_total_hours: Math.round(totalHours * 100) / 100,
    p_total_amount: totalVND,
    p_entry_ids: uniqueIds,
    p_actor_id: actor.id,
  })

  if (rpcError) {
    console.error('process_employee_payroll failed:', rpcError)
    return { ok: false, error: describeDbError(rpcError) }
  }

  await createNotification({
    userId: empId,
    title: 'Payroll Paid! 💰',
    message: `Your payroll for ${periodLabel} has been processed: ${totalVND.toLocaleString('vi-VN')}đ.`,
    type: 'payment',
  })

  revalidatePath('/payroll/run')
  revalidatePath('/payroll')
  revalidatePath('/projects')
  return { ok: true }
}

export async function createPendingPayrollRun(
  empId: string,
  entryIds: string[],
  expectedAmountVND: number
) {
  const { user: actor } = await requireAuth('admin')
  const uniqueIds = Array.from(new Set(entryIds)).filter(Boolean)
  if (uniqueIds.length === 0) {
    return { ok: false as const, error: 'No entries selected' }
  }

  const supabase = createAdminClient()

  const [{ data: entries, error: entriesError }, { data: profile, error: profileError }] = await Promise.all([
    supabase
      .from('time_entries')
      .select('id, user_id, date, duration_minutes, is_paid, payroll_id, projects(exchange_rate)')
      .in('id', uniqueIds),
    supabase
      .from('profiles')
      .select('full_name, pricing_type, hourly_rate, fixed_salary, exchange_rate')
      .eq('id', empId)
      .single(),
  ])

  if (entriesError || profileError || !entries || !profile) {
    return { ok: false as const, error: 'Failed to load payroll data' }
  }

  if (
    entries.length !== uniqueIds.length ||
    entries.some(e => e.user_id !== empId || e.is_paid || e.payroll_id !== null)
  ) {
    return { ok: false as const, error: 'Some selected entries are already paid or pending. Refresh and try again.' }
  }

  const normalized = entries.map(e => ({
    date: e.date as string,
    duration_minutes: e.duration_minutes as number,
    projects: (Array.isArray(e.projects) ? e.projects[0] : e.projects) as { exchange_rate?: number | null } | null,
  }))

  const { totalVND, totalHours } = calculateEmployeeSelectedTotals(normalized, profile)

  if (Math.abs(totalVND - roundVND(expectedAmountVND)) > 1) {
    return {
      ok: false as const,
      error: `Amount changed since the page loaded (now ${totalVND.toLocaleString('vi-VN')}đ). Refresh and try again.`,
    }
  }

  const periodLabel = formatPeriodFromDates(normalized.map(e => e.date))
  const fullMonthName = `${profile.full_name} - ${periodLabel}`
  const paymentCode = generatePayrollPaymentCode()

  const { data: runId, error: rpcError } = await supabase.rpc('create_pending_payroll', {
    p_user_id: empId,
    p_month_name: fullMonthName,
    p_total_hours: Math.round(totalHours * 100) / 100,
    p_total_amount: totalVND,
    p_entry_ids: uniqueIds,
    p_actor_id: actor.id,
    p_payment_code: paymentCode,
  })

  if (rpcError || !runId) {
    console.error('create_pending_payroll failed:', rpcError)
    return { ok: false as const, error: describeDbError(rpcError) }
  }

  revalidatePath('/payroll/run')
  revalidatePath('/payroll')
  return {
    ok: true as const,
    runId: runId as string,
    paymentCode,
    periodLabel,
    amountVND: roundVND(totalVND),
  }
}

export async function confirmPendingPayrollRun(
  runId: string,
  empId: string,
  periodLabel: string,
  amountVND: number
) {
  const { user: actor } = await requireAuth('admin')

  const supabase = createAdminClient()
  const { error: rpcError } = await supabase.rpc('confirm_payroll_payment', {
    p_run_id: runId,
    p_transaction_id: null,
    p_actor_id: actor.id,
  })

  if (rpcError) {
    return { ok: false, error: describeDbError(rpcError) }
  }

  await createNotification({
    userId: empId,
    title: 'Payroll Paid! 💰',
    message: `Your payroll for ${periodLabel} has been processed: ${amountVND.toLocaleString('vi-VN')}đ.`,
    type: 'payment',
  })

  revalidatePath('/payroll/run')
  revalidatePath('/payroll')
  revalidatePath('/projects')
  return { ok: true }
}

export async function cancelPendingPayrollRun(runId: string) {
  const { user: actor } = await requireAuth('admin')

  const supabase = createAdminClient()
  const { error: rpcError } = await supabase.rpc('delete_payroll_run', {
    p_run_id: runId,
    p_actor_id: actor.id,
  })

  if (rpcError) {
    return { ok: false, error: describeDbError(rpcError) }
  }

  revalidatePath('/payroll/run')
  revalidatePath('/payroll')
  return { ok: true }
}
