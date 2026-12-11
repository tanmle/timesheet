'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAuth } from '@/utils/auth'
import { createAdminClient } from '@/utils/supabase/admin'
import { generateBillPaymentCode } from '@/utils/bankNotifications/billMatcher'
import type { BankPayeeRow, PayeeCategory, PaymentBillRow } from './types'

const payeeSchema = z.object({
  id: z.string().uuid().optional(),
  alias: z.string().trim().min(1, 'Alias is required').max(80),
  account_name: z.string().trim().max(120).optional().nullable(),
  bank_code: z.string().trim().min(1, 'Bank is required').max(20),
  bank_name: z.string().trim().min(1, 'Bank name is required').max(120),
  account_number: z.string().trim().min(1, 'Account number is required').max(40),
  category: z.enum(['rent', 'utilities', 'vendor', 'personal', 'other']),
  default_note: z.string().trim().max(120).optional().nullable(),
  is_favorite: z.boolean().optional(),
})

const createBillSchema = z.object({
  payee_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1, 'Bill title is required').max(120),
  amount: z.number().finite().positive('Amount must be positive'),
  bank_code: z.string().trim().min(1, 'Bank is required').max(20),
  bank_name: z.string().trim().min(1, 'Bank name is required').max(120),
  account_number: z.string().trim().min(1, 'Account number is required').max(40),
  account_name: z.string().trim().max(120).optional().nullable(),
  transfer_note: z.string().trim().max(120).optional().default(''),
  due_date: z.string().trim().optional().nullable(),
  is_recurring: z.boolean().optional().default(false),
  save_payee: z.boolean().optional().default(false),
  payee_alias: z.string().trim().max(80).optional(),
  payee_category: z
    .enum(['rent', 'utilities', 'vendor', 'personal', 'other'])
    .optional()
    .default('other'),
})

export async function getBillsDashboardData(): Promise<{
  bills: PaymentBillRow[]
  payees: BankPayeeRow[]
}> {
  await requireAuth('admin')
  const admin = createAdminClient()

  const [billsRes, payeesRes] = await Promise.all([
    admin
      .from('payment_bills')
      .select('*')
      .order('status', { ascending: false })
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(300),
    admin
      .from('bank_payees')
      .select('*')
      .order('is_favorite', { ascending: false })
      .order('alias', { ascending: true }),
  ])

  if (billsRes.error) {
    console.error('Failed to load payment_bills:', billsRes.error.message)
  }
  if (payeesRes.error) {
    console.error('Failed to load bank_payees:', payeesRes.error.message)
  }

  return {
    bills: (billsRes.data ?? []).map((b) => ({
      ...b,
      amount: Number(b.amount),
    })) as PaymentBillRow[],
    payees: (payeesRes.data ?? []) as BankPayeeRow[],
  }
}

export async function savePayee(input: {
  id?: string
  alias: string
  account_name?: string | null
  bank_code: string
  bank_name: string
  account_number: string
  category: PayeeCategory
  default_note?: string | null
  is_favorite?: boolean
}) {
  await requireAuth('admin')
  const parsed = payeeSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || 'Invalid payee data' }
  }

  const admin = createAdminClient()
  const payload = {
    alias: parsed.data.alias,
    account_name: parsed.data.account_name || null,
    bank_code: parsed.data.bank_code.toUpperCase(),
    bank_name: parsed.data.bank_name,
    account_number: parsed.data.account_number.replace(/\s+/g, ''),
    category: parsed.data.category,
    default_note: parsed.data.default_note || null,
    is_favorite: Boolean(parsed.data.is_favorite),
  }

  if (parsed.data.id) {
    const { data, error } = await admin
      .from('bank_payees')
      .update(payload)
      .eq('id', parsed.data.id)
      .select('*')
      .single()
    if (error) return { ok: false as const, error: error.message }
    revalidatePath('/bills')
    return { ok: true as const, payee: data as BankPayeeRow }
  }

  const { data, error } = await admin
    .from('bank_payees')
    .insert(payload)
    .select('*')
    .single()
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/bills')
  return { ok: true as const, payee: data as BankPayeeRow }
}

export async function togglePayeeFavorite(id: string, isFavorite: boolean) {
  await requireAuth('admin')
  const admin = createAdminClient()
  const { error } = await admin
    .from('bank_payees')
    .update({ is_favorite: isFavorite })
    .eq('id', id)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/bills')
  return { ok: true as const }
}

export async function deletePayee(id: string) {
  await requireAuth('admin')
  const admin = createAdminClient()
  const { error } = await admin.from('bank_payees').delete().eq('id', id)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/bills')
  return { ok: true as const }
}

export async function createBill(input: z.input<typeof createBillSchema>) {
  await requireAuth('admin')
  const parsed = createBillSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || 'Invalid bill data',
    }
  }

  const admin = createAdminClient()
  const data = parsed.data
  const cleanAccount = data.account_number.replace(/\s+/g, '')
  let payeeId = data.payee_id ?? null

  if (!payeeId && data.save_payee) {
    const { data: createdPayee, error: payeeErr } = await admin
      .from('bank_payees')
      .insert({
        alias: data.payee_alias?.trim() || data.title,
        account_name: data.account_name || null,
        bank_code: data.bank_code.toUpperCase(),
        bank_name: data.bank_name,
        account_number: cleanAccount,
        category: data.payee_category,
        default_note: data.transfer_note || data.title,
        is_favorite: false,
      })
      .select('id')
      .single()
    if (!payeeErr && createdPayee) {
      payeeId = createdPayee.id
    }
  }

  const paymentCode = generateBillPaymentCode()
  const baseNote = (data.transfer_note || data.title)
    .replace(/\s*MDBILL[A-Z0-9]+$/i, '')
    .trim()
  const transferNoteWithCode = `${baseNote} ${paymentCode}`.trim()

  const { data: bill, error: billErr } = await admin
    .from('payment_bills')
    .insert({
      payee_id: payeeId,
      title: data.title,
      amount: Math.round(data.amount),
      bank_code: data.bank_code.toUpperCase(),
      bank_name: data.bank_name,
      account_number: cleanAccount,
      account_name: data.account_name || null,
      transfer_note: transferNoteWithCode,
      due_date: data.due_date || null,
      is_recurring: Boolean(data.is_recurring),
      status: 'unpaid',
      payment_code: paymentCode,
    })
    .select('*')
    .single()

  if (billErr || !bill) {
    return { ok: false as const, error: billErr?.message || 'Failed to create bill' }
  }

  revalidatePath('/bills')
  return {
    ok: true as const,
    bill: { ...bill, amount: Number(bill.amount) } as PaymentBillRow,
  }
}

export async function markBillPaidManually(billId: string) {
  await requireAuth('admin')
  const admin = createAdminClient()
  const { error } = await admin
    .from('payment_bills')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', billId)
    .eq('status', 'unpaid')

  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/bills')
  return { ok: true as const }
}

export async function cancelBill(billId: string) {
  await requireAuth('admin')
  const admin = createAdminClient()
  const { error } = await admin
    .from('payment_bills')
    .update({ status: 'cancelled' })
    .eq('id', billId)
    .eq('status', 'unpaid')

  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/bills')
  return { ok: true as const }
}

export async function duplicateBillNextMonth(billId: string) {
  await requireAuth('admin')
  const admin = createAdminClient()

  const { data: src, error: srcErr } = await admin
    .from('payment_bills')
    .select('*')
    .eq('id', billId)
    .single()

  if (srcErr || !src) {
    return { ok: false as const, error: 'Source bill not found' }
  }

  let nextDueDate: string | null = null
  if (src.due_date) {
    const d = new Date(`${src.due_date}T00:00:00Z`)
    if (!Number.isNaN(d.getTime())) {
      d.setUTCMonth(d.getUTCMonth() + 1)
      nextDueDate = d.toISOString().slice(0, 10)
    }
  }

  const paymentCode = generateBillPaymentCode()
  const baseNote = String(src.transfer_note || src.title)
    .replace(/\s*MDBILL[A-Z0-9]+$/i, '')
    .trim()

  const { data: created, error: createErr } = await admin
    .from('payment_bills')
    .insert({
      payee_id: src.payee_id,
      title: src.title,
      amount: Number(src.amount),
      bank_code: src.bank_code,
      bank_name: src.bank_name,
      account_number: src.account_number,
      account_name: src.account_name,
      transfer_note: `${baseNote} ${paymentCode}`.trim(),
      due_date: nextDueDate,
      is_recurring: src.is_recurring,
      status: 'unpaid',
      payment_code: paymentCode,
    })
    .select('*')
    .single()

  if (createErr || !created) {
    return { ok: false as const, error: createErr?.message || 'Failed to clone bill' }
  }

  revalidatePath('/bills')
  return {
    ok: true as const,
    bill: { ...created, amount: Number(created.amount) } as PaymentBillRow,
  }
}
