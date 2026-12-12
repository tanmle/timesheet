import type { SupabaseClient } from '@supabase/supabase-js'
import {
  amountsMatchVnd,
  extractSettlementCode,
  generateSettlementCode,
  runSettlementMatcher,
  type SettlementAdapter,
} from './settlementMatcher'

const BILL_CODE_REGEX = /\b(MDBILL[A-Z0-9]{6,12})\b/i

export function generateBillPaymentCode(): string {
  return generateSettlementCode('MDBILL')
}

export function extractBillPaymentCode(
  description: string | null | undefined
): string | null {
  return extractSettlementCode(description, BILL_CODE_REGEX)
}

export interface BillAutoMatchResult {
  matched: boolean
  billId?: string
  paymentCode?: string
  reason?: string
}

export const billSettlementAdapter: SettlementAdapter = {
  codePattern: BILL_CODE_REGEX,

  async settle(supabase, { transactionId, amount, paymentCode }) {
    const { data: unpaidBill, error: lookupError } = await supabase
      .from('payment_bills')
      .select('id, title, amount, status')
      .eq('status', 'unpaid')
      .eq('payment_code', paymentCode)
      .maybeSingle()

    if (lookupError || !unpaidBill) {
      return { matched: false, paymentCode, reason: 'no_unpaid_bill' }
    }

    if (!amountsMatchVnd(Number(unpaidBill.amount), amount)) {
      return {
        matched: false,
        targetId: unpaidBill.id,
        paymentCode,
        reason: 'amount_mismatch',
      }
    }

    const { error: updateError } = await supabase
      .from('payment_bills')
      .update({
        status: 'paid',
        bank_transaction_id: transactionId,
        paid_at: new Date().toISOString(),
      })
      .eq('id', unpaidBill.id)
      .eq('status', 'unpaid')

    if (updateError) {
      console.error('Failed to auto-mark bill paid:', updateError.message)
      return {
        matched: false,
        targetId: unpaidBill.id,
        paymentCode,
        reason: 'update_error',
      }
    }

    return {
      matched: true,
      targetId: unpaidBill.id,
      paymentCode,
    }
  },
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
  const res = await runSettlementMatcher(
    supabase,
    params,
    billSettlementAdapter
  )
  return {
    matched: res.matched,
    billId: res.targetId,
    paymentCode: res.paymentCode,
    reason: res.reason,
  }
}
