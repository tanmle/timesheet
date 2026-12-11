import crypto from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

const BILL_CODE_REGEX = /\b(MDBILL[A-Z0-9]{6,12})\b/i

export function generateBillPaymentCode(): string {
  return `MDBILL${crypto.randomBytes(3).toString('hex').toUpperCase()}`
}

export function extractBillPaymentCode(
  description: string | null | undefined
): string | null {
  if (!description) return null
  const match = description.match(BILL_CODE_REGEX)
  return match ? match[1].toUpperCase() : null
}

export interface BillAutoMatchResult {
  matched: boolean
  billId?: string
  paymentCode?: string
  reason?: string
}

export async function tryAutoMarkBillPaid(
  supabase: SupabaseClient,
  params: {
    transactionId: string
    direction: 'in' | 'out'
    amount: number
    description: string | null
  }
): Promise<BillAutoMatchResult> {
  if (params.direction !== 'out') {
    return { matched: false, reason: 'not_outgoing' }
  }

  const paymentCode = extractBillPaymentCode(params.description)
  if (!paymentCode) {
    return { matched: false, reason: 'no_bill_code' }
  }

  const { data: unpaidBill, error: lookupError } = await supabase
    .from('payment_bills')
    .select('id, title, amount, status')
    .eq('status', 'unpaid')
    .eq('payment_code', paymentCode)
    .maybeSingle()

  if (lookupError || !unpaidBill) {
    return { matched: false, paymentCode, reason: 'no_unpaid_bill' }
  }

  const expectedAmount = Math.round(Number(unpaidBill.amount))
  const actualAmount = Math.round(params.amount)
  if (Math.abs(expectedAmount - actualAmount) > 1) {
    return {
      matched: false,
      billId: unpaidBill.id,
      paymentCode,
      reason: 'amount_mismatch',
    }
  }

  const { error: updateError } = await supabase
    .from('payment_bills')
    .update({
      status: 'paid',
      bank_transaction_id: params.transactionId,
      paid_at: new Date().toISOString(),
    })
    .eq('id', unpaidBill.id)
    .eq('status', 'unpaid')

  if (updateError) {
    console.error('Failed to auto-mark bill paid:', updateError.message)
    return {
      matched: false,
      billId: unpaidBill.id,
      paymentCode,
      reason: 'update_error',
    }
  }

  return {
    matched: true,
    billId: unpaidBill.id,
    paymentCode,
  }
}
