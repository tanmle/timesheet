'use server'

import { createAdminClient } from '@/utils/supabase/admin'
import { revalidatePath } from 'next/cache'
import { createNotification } from '@/utils/notifications'
import { requireAuth } from '@/utils/auth'
import { formatPeriodFromDates } from '@/utils/payroll'

export async function toggleEntryPaidStatus(entryId: string, currentlyPaid: boolean) {
  await requireAuth('admin')
  const supabase = createAdminClient()

  const { error } = await supabase
    .from('time_entries')
    .update({ is_paid: !currentlyPaid })
    .eq('id', entryId)

  if (error) {
    throw new Error('Failed to update entry payment status')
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

export async function processEmployeePayroll(
  empId: string, 
  empName: string, 
  totalHours: number, 
  totalAmount: number, 
  entryIds: string[]
) {
  await requireAuth('admin')
  const supabase = createAdminClient()

  if (entryIds.length === 0) {
    throw new Error('No entries selected for payroll')
  }

  // 1. Derive period label from the entries' actual dates
  const { data: selectedEntries } = await supabase
    .from('time_entries')
    .select('date')
    .in('id', entryIds)

  const monthName = formatPeriodFromDates((selectedEntries || []).map(e => e.date))
  const fullMonthName = `${empName} - ${monthName}`

  // 2. Run atomically via Postgres RPC when available; fall back only if RPC is not yet deployed
  const { error: rpcError } = await supabase.rpc('process_employee_payroll', {
    p_month_name: fullMonthName,
    p_total_hours: totalHours,
    p_total_amount: totalAmount,
    p_entry_ids: entryIds,
  })

  if (rpcError) {
    const isMissingRpc =
      rpcError.code === 'PGRST202' ||
      rpcError.code === '42883' ||
      rpcError.message?.includes('process_employee_payroll')

    if (!isMissingRpc) {
      console.error('Atomic Payroll RPC Error:', rpcError)
      throw new Error('Failed to process payroll atomically')
    }

    const { data: run, error: runError } = await supabase
      .from('payroll')
      .insert({
        month_name: fullMonthName,
        total_amount: totalAmount,
        total_hours: totalHours,
        employee_count: 1,
        status: 'paid',
      })
      .select()
      .single()

    if (runError || !run) {
      console.error('Run Error:', runError)
      throw new Error('Failed to create payroll history record')
    }

    const { error: updateError } = await supabase
      .from('time_entries')
      .update({
        is_paid: true,
        payroll_id: run.id,
      })
      .in('id', entryIds)

    if (updateError) {
      // Best-effort rollback of orphan payroll row if fallback update fails
      await supabase.from('payroll').delete().eq('id', run.id)
      console.error('Update Error:', updateError)
      throw new Error('Failed to mark entries as paid')
    }
  }

  // Notify the employee
  await createNotification({
    userId: empId,
    title: 'Payroll Paid! 💰',
    message: `Your payroll for ${monthName} has been processed: ${totalAmount.toLocaleString()}đ.`,
    type: 'payment'
  })

  revalidatePath('/payroll/run')
  revalidatePath('/payroll')
  revalidatePath('/projects')
  return { success: true }
}
