'use server'

import { revalidatePath } from 'next/cache'
import { getAuthUser } from '@/utils/getAuthUser'
import { createAdminClient } from '@/utils/supabase/admin'
import { getParserForApp } from '@/utils/bankNotifications/parsers/registry'
import { buildTransactionDedupeKey } from '@/utils/bankNotifications/service'
import type { BankNotificationRow, BankTransactionRow } from './types'

async function requireAdmin() {
  const profile = await getAuthUser()
  if (!profile || profile.role !== 'admin') {
    throw new Error('Unauthorized')
  }
  return profile
}

export async function getTransactionsDashboardData(): Promise<{
  transactions: BankTransactionRow[]
  notifications: BankNotificationRow[]
}> {
  await requireAdmin()
  const admin = createAdminClient()

  const [txRes, notifRes] = await Promise.all([
    admin
      .from('bank_transactions')
      .select('*')
      .order('transaction_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(500),
    admin
      .from('bank_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300),
  ])

  if (txRes.error) {
    console.error('Failed to load bank_transactions:', txRes.error.message)
  }
  if (notifRes.error) {
    console.error('Failed to load bank_notifications:', notifRes.error.message)
  }

  return {
    transactions: (txRes.data ?? []).map((row) => ({
      ...row,
      amount: Number(row.amount),
      balance: row.balance !== null ? Number(row.balance) : null,
    })) as BankTransactionRow[],
    notifications: (notifRes.data ?? []) as BankNotificationRow[],
  }
}

async function reparseSingleNotificationRow(
  admin: ReturnType<typeof createAdminClient>,
  notif: BankNotificationRow
): Promise<{
  status: 'processed' | 'duplicate' | 'ignored' | 'failed'
  transactionId: string | null
  reason?: string
}> {
  const parser = getParserForApp(notif.app)
  if (!parser) {
    const reason = `Unsupported application: ${notif.app}`
    await admin
      .from('bank_notifications')
      .update({ processing_status: 'failed', parse_error: reason })
      .eq('id', notif.id)
    return { status: 'failed', transactionId: null, reason }
  }

  const parseResult = parser.parse(notif.notification)

  if (parseResult.kind === 'ignored') {
    await admin
      .from('bank_notifications')
      .update({
        processing_status: 'ignored',
        parse_error: parseResult.reason,
      })
      .eq('id', notif.id)
    return { status: 'ignored', transactionId: null, reason: parseResult.reason }
  }

  if (parseResult.kind === 'unrecognized') {
    await admin
      .from('bank_notifications')
      .update({
        processing_status: 'failed',
        parse_error: parseResult.reason,
      })
      .eq('id', notif.id)
    return { status: 'failed', transactionId: null, reason: parseResult.reason }
  }

  const tx = parseResult.transaction
  const dedupeKey = buildTransactionDedupeKey(parser.bankId, tx)

  const { data: existingTx } = await admin
    .from('bank_transactions')
    .select('id')
    .eq('dedupe_key', dedupeKey)
    .maybeSingle()

  if (existingTx) {
    await admin
      .from('bank_notifications')
      .update({
        processing_status: 'duplicate',
        parse_error: null,
        transaction_id: existingTx.id,
      })
      .eq('id', notif.id)
    return { status: 'duplicate', transactionId: existingTx.id }
  }

  const { data: insertedTx, error: insertError } = await admin
    .from('bank_transactions')
    .insert({
      bank_app: parser.bankId,
      direction: tx.direction,
      amount: tx.amount,
      currency: tx.currency,
      account_number: tx.accountNumber,
      balance: tx.balance,
      description: tx.description,
      reference: tx.reference,
      transaction_at: tx.transactionAt ?? notif.received_at,
      dedupe_key: dedupeKey,
    })
    .select('id')
    .single()

  if (insertError || !insertedTx) {
    await admin
      .from('bank_notifications')
      .update({
        processing_status: 'failed',
        parse_error: 'Failed to insert transaction during reparse',
      })
      .eq('id', notif.id)
    return {
      status: 'failed',
      transactionId: null,
      reason: 'Failed to insert transaction',
    }
  }

  await admin
    .from('bank_notifications')
    .update({
      processing_status: 'processed',
      parse_error: null,
      transaction_id: insertedTx.id,
    })
    .eq('id', notif.id)

  return { status: 'processed', transactionId: insertedTx.id }
}

export async function reparseNotification(notificationId: string) {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: notif, error } = await admin
    .from('bank_notifications')
    .select('*')
    .eq('id', notificationId)
    .single()

  if (error || !notif) {
    return { ok: false as const, error: 'Notification not found' }
  }

  const result = await reparseSingleNotificationRow(
    admin,
    notif as BankNotificationRow
  )
  revalidatePath('/transactions')
  return { ok: true as const, ...result }
}

export async function reparseAllFailedNotifications() {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: failedRows, error } = await admin
    .from('bank_notifications')
    .select('*')
    .eq('processing_status', 'failed')
    .order('created_at', { ascending: true })
    .limit(50)

  if (error || !failedRows) {
    return {
      ok: false,
      total: 0,
      processed: 0,
      duplicate: 0,
      ignored: 0,
      stillFailed: 0,
    }
  }

  let processed = 0
  let duplicate = 0
  let ignored = 0
  let stillFailed = 0

  for (const row of failedRows as BankNotificationRow[]) {
    const res = await reparseSingleNotificationRow(admin, row)
    if (res.status === 'processed') processed += 1
    else if (res.status === 'duplicate') duplicate += 1
    else if (res.status === 'ignored') ignored += 1
    else stillFailed += 1
  }

  revalidatePath('/transactions')
  return {
    ok: true,
    total: failedRows.length,
    processed,
    duplicate,
    ignored,
    stillFailed,
  }
}
