'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { notifyAdmins } from '@/utils/notifications'
import { sendTelegramMessage } from '@/utils/telegram'
import {
  type ActionResult,
  describeDbError,
  parseDatesInput,
  parseDurationMinutes,
} from '@/utils/timesheet'

/**
 * Save hours for one project on one or more dates (overwrite semantics).
 * Runs as a single database transaction via `save_time_entries`, which refuses
 * to touch dates that are already paid.
 */
export async function addTimeEntry(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not logged in' }

  const projectId = formData.get('project_id')
  const dates = parseDatesInput(formData.get('dates'))
  const durationMin = parseDurationMinutes(formData.get('duration'))
  const task = formData.get('task')

  if (typeof projectId !== 'string' || !projectId) return { ok: false, error: 'Please choose a project' }
  if (!dates) return { ok: false, error: 'Please select valid dates' }
  if (!durationMin) return { ok: false, error: 'Duration must be between 1 minute and 24 hours' }

  const { error } = await supabase.rpc('save_time_entries', {
    p_project_id: projectId,
    p_dates: dates,
    p_duration_minutes: durationMin,
    p_task: typeof task === 'string' && task.trim() ? task.trim() : 'General Work',
  })

  if (error) {
    console.error('save_time_entries failed:', error)
    return { ok: false, error: describeDbError(error) }
  }

  revalidatePath('/', 'layout')
  return { ok: true }
}

/** Clear the user's UNPAID hours for one project on the given dates. */
export async function deleteTimeEntries(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()

  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return { ok: false, error: 'Not authenticated' }

  const projectId = formData.get('project_id')
  const dates = parseDatesInput(formData.get('dates'))
  if (typeof projectId !== 'string' || !projectId || !dates) return { ok: false, error: 'Missing fields' }

  const { data: paid, error: paidError } = await supabase
    .from('time_entries')
    .select('date')
    .eq('user_id', user.id)
    .eq('project_id', projectId)
    .in('date', dates)
    .eq('is_paid', true)

  if (paidError) {
    console.error(paidError)
    return { ok: false, error: 'Failed to delete entries' }
  }
  if (paid && paid.length > 0) {
    const list = [...new Set(paid.map(p => p.date))].sort().join(', ')
    return { ok: false, error: `Cannot clear hours that are already paid: ${list}` }
  }

  // RLS also restricts this to the user's own unpaid rows.
  const { error } = await supabase
    .from('time_entries')
    .delete()
    .eq('user_id', user.id)
    .eq('project_id', projectId)
    .in('date', dates)
    .eq('is_paid', false)

  if (error) {
    console.error(error)
    return { ok: false, error: 'Failed to delete entries' }
  }

  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function requestPayment(month: string, year: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  // Get profile name for better notification
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', user.id)
    .single()

  const name = profile?.full_name || user.email

  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
  const monthIndex = monthNames.indexOf(month)

  await notifyAdmins({
    title: 'Payment Requested 💰',
    message: `${name} has requested payment for ${month} ${year}.`,
    type: 'request',
    link: `/payroll/run?user_id=${user.id}&month=${monthIndex}&year=${year}`
  })

  // Send Telegram Notification to Admin
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const telegramMsg = `<b>💰 Payment Request</b>\n\n<b>User:</b> ${name}\n<b>Period:</b> ${month} ${year}\n\n<a href="${appUrl}/payroll/run?user_id=${user.id}&month=${monthIndex}&year=${year}">▶ Process Payout</a>`
  
  await sendTelegramMessage(telegramMsg)

  revalidatePath('/', 'layout')
  return { success: true }
}
