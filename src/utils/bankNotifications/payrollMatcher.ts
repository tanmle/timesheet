import type { SupabaseClient } from '@supabase/supabase-js'
import {
  amountsMatchVnd,
  extractSettlementCode,
  generateSettlementCode,
  runSettlementMatcher,
  type SettlementAdapter,
} from './settlementMatcher'

const PAYMENT_CODE_REGEX = /\b(MDPAY[A-Z0-9]{6,12})\b/i

export function generatePayrollPaymentCode(): string {
  return generateSettlementCode('MDPAY')
}

export function extractPayrollPaymentCode(
  description: string | null | undefined
): string | null {
  return extractSettlementCode(description, PAYMENT_CODE_REGEX)
}

export interface AutoMatchResult {
  matched: boolean
  payrollId?: string
  paymentCode?: string
  reason?: string
}

export const payrollSettlementAdapter: SettlementAdapter = {
  codePattern: PAYMENT_CODE_REGEX,

  async settle(supabase, { transactionId, amount, paymentCode }) {
    const { data: pendingRun, error: lookupError } = await supabase
      .from('payroll')
      .select('id, user_id, month_name, total_amount, status')
      .eq('status', 'pending_payment')
      .eq('payment_code', paymentCode)
      .maybeSingle()

    if (lookupError || !pendingRun) {
      return { matched: false, paymentCode, reason: 'no_pending_run' }
    }

    const actualAmount = Math.round(amount)
    if (!amountsMatchVnd(Number(pendingRun.total_amount), actualAmount)) {
      return {
        matched: false,
        targetId: pendingRun.id,
        paymentCode,
        reason: 'amount_mismatch',
      }
    }

    const { data: confirmed, error: rpcError } = await supabase.rpc(
      'confirm_payroll_payment',
      {
        p_run_id: pendingRun.id,
        p_transaction_id: transactionId,
        p_actor_id: null,
      }
    )

    if (rpcError) {
      console.error('confirm_payroll_payment failed:', rpcError.message)
      return {
        matched: false,
        targetId: pendingRun.id,
        paymentCode,
        reason: 'rpc_error',
      }
    }

    if (confirmed && pendingRun.user_id) {
      await supabase.from('notifications').insert({
        user_id: pendingRun.user_id,
        title: 'Payroll Paid! 💰',
        message: `Your payroll (${pendingRun.month_name}) has been automatically confirmed: ${actualAmount.toLocaleString('vi-VN')}đ.`,
        type: 'payment',
      })
    }

    return {
      matched: Boolean(confirmed),
      targetId: pendingRun.id,
      paymentCode,
    }
  },
}

export async function tryAutoMarkPayrollPaid(
  supabase: SupabaseClient,
  params: {
    transactionId: string
    direction: 'in' | 'out'
    amount: number
    description: string | null
  }
): Promise<AutoMatchResult> {
  const res = await runSettlementMatcher(
    supabase,
    params,
    payrollSettlementAdapter
  )
  return {
    matched: res.matched,
    payrollId: res.targetId,
    paymentCode: res.paymentCode,
    reason: res.reason,
  }
}
