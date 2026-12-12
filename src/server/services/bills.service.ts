import type { SupabaseClient } from '@supabase/supabase-js'
import { generateBillPaymentCode } from '@/utils/bankNotifications/billMatcher'
import type {
  BankPayeeRow,
  PayeeCategory,
  PaymentBillRow,
} from '@/app/(dashboard)/bills/types'

export async function listBillsAndPayees(supabase: SupabaseClient): Promise<{
  bills: PaymentBillRow[]
  payees: BankPayeeRow[]
}> {
  const [billsRes, payeesRes] = await Promise.all([
    supabase
      .from('payment_bills')
      .select('*')
      .order('status', { ascending: false })
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('bank_payees')
      .select('*')
      .order('is_favorite', { ascending: false })
      .order('alias', { ascending: true }),
  ])

  return {
    bills: (billsRes.data ?? []).map((b) => ({
      ...b,
      amount: Number(b.amount),
    })) as PaymentBillRow[],
    payees: (payeesRes.data ?? []) as BankPayeeRow[],
  }
}

export async function upsertPayeeRecord(
  supabase: SupabaseClient,
  input: {
    id?: string
    alias: string
    account_name?: string | null
    bank_code: string
    bank_name: string
    account_number: string
    category: PayeeCategory
    default_note?: string | null
    is_favorite?: boolean
  }
): Promise<BankPayeeRow> {
  const payload = {
    alias: input.alias,
    account_name: input.account_name || null,
    bank_code: input.bank_code.toUpperCase(),
    bank_name: input.bank_name,
    account_number: input.account_number.replace(/\s+/g, ''),
    category: input.category,
    default_note: input.default_note || null,
    is_favorite: Boolean(input.is_favorite),
  }

  if (input.id) {
    const { data, error } = await supabase
      .from('bank_payees')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single()
    if (error || !data) throw new Error(error?.message || 'Failed to update payee')
    return data as BankPayeeRow
  }

  const { data, error } = await supabase
    .from('bank_payees')
    .insert(payload)
    .select('*')
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to save payee')
  return data as BankPayeeRow
}

export async function createBillRecord(
  supabase: SupabaseClient,
  input: {
    payee_id?: string | null
    title: string
    amount: number
    bank_code: string
    bank_name: string
    account_number: string
    account_name?: string | null
    transfer_note?: string
    due_date?: string | null
    is_recurring?: boolean
    save_payee?: boolean
    payee_alias?: string
    payee_category?: PayeeCategory
  }
): Promise<PaymentBillRow> {
  const cleanAccount = input.account_number.replace(/\s+/g, '')
  let payeeId = input.payee_id ?? null

  if (!payeeId && input.save_payee) {
    const { data: createdPayee, error: payeeErr } = await supabase
      .from('bank_payees')
      .insert({
        alias: input.payee_alias?.trim() || input.title,
        account_name: input.account_name || null,
        bank_code: input.bank_code.toUpperCase(),
        bank_name: input.bank_name,
        account_number: cleanAccount,
        category: input.payee_category ?? 'other',
        default_note: input.transfer_note || input.title,
        is_favorite: false,
      })
      .select('id')
      .single()
    if (!payeeErr && createdPayee) payeeId = createdPayee.id
  }

  const paymentCode = generateBillPaymentCode()
  const baseNote = (input.transfer_note || input.title)
    .replace(/\s*MDBILL[A-Z0-9]+$/i, '')
    .trim()

  const { data: bill, error: billErr } = await supabase
    .from('payment_bills')
    .insert({
      payee_id: payeeId,
      title: input.title,
      amount: Math.round(input.amount),
      bank_code: input.bank_code.toUpperCase(),
      bank_name: input.bank_name,
      account_number: cleanAccount,
      account_name: input.account_name || null,
      transfer_note: `${baseNote} ${paymentCode}`.trim(),
      due_date: input.due_date || null,
      is_recurring: Boolean(input.is_recurring),
      status: 'unpaid',
      payment_code: paymentCode,
    })
    .select('*')
    .single()

  if (billErr || !bill) {
    throw new Error(billErr?.message || 'Failed to create bill')
  }
  return { ...bill, amount: Number(bill.amount) } as PaymentBillRow
}

export async function cloneBillForNextMonth(
  supabase: SupabaseClient,
  billId: string
): Promise<PaymentBillRow> {
  const { data: src, error: srcErr } = await supabase
    .from('payment_bills')
    .select('*')
    .eq('id', billId)
    .single()

  if (srcErr || !src) throw new Error('Source bill not found')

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

  const { data: created, error: createErr } = await supabase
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
    throw new Error(createErr?.message || 'Failed to clone bill')
  }
  return { ...created, amount: Number(created.amount) } as PaymentBillRow
}

export async function setPayeeFavorite(
  supabase: SupabaseClient,
  id: string,
  isFavorite: boolean
): Promise<void> {
  const { error } = await supabase
    .from('bank_payees')
    .update({ is_favorite: isFavorite })
    .eq('id', id)
  if (error) throw new Error(error.message)
}

export async function deletePayeeRecord(
  supabase: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await supabase.from('bank_payees').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

export async function markBillPaid(
  supabase: SupabaseClient,
  billId: string
): Promise<void> {
  const { error } = await supabase
    .from('payment_bills')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', billId)
    .eq('status', 'unpaid')
  if (error) throw new Error(error.message)
}

export async function cancelUnpaidBill(
  supabase: SupabaseClient,
  billId: string
): Promise<void> {
  const { error } = await supabase
    .from('payment_bills')
    .update({ status: 'cancelled' })
    .eq('id', billId)
    .eq('status', 'unpaid')
  if (error) throw new Error(error.message)
}
