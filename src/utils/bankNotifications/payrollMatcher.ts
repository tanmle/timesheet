import crypto from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

const PAYMENT_CODE_REGEX = /\b(MDPAY[A-Z0-9]{6,12})\b/i

export function generatePayrollPaymentCode(): string {
  return `MDPAY${crypto.randomBytes(3).toString('hex').toUpperCase()}`
}

export function extractPayrollPaymentCode(
  description: string | null | undefined
): string | null {
  if (!description) return null
  const match = description.match(PAYMENT_CODE_REGEX)
  return match ? match[1].toUpperCase() : null
}

export interface AutoMatchResult {
  matched: boolean
  payrollId?: string
  paymentCode?: string
  reason?: string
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
  if (params.direction !== 'out') {
    return { matched: false, reason: 'not_outgoing' }
  }

  const paymentCode = extractPayrollPaymentCode(params.description)
  if (!paymentCode) {
    return { matched: false, reason: 'no_payment_code' }
  }

  const { data: pendingRun, error: lookupError } = await supabase
    .from('payroll')
    .select('id, user_id, month_name, total_amount, status')
    .eq('status', 'pending_payment')
    .eq('payment_code', paymentCode)
    .maybeSingle()

  if (lookupError || !pendingRun) {
    return { matched: false, paymentCode, reason: 'no_pending_run' }
  }

  const expectedAmount = Math.round(Number(pendingRun.total_amount))
  const actualAmount = Math.round(params.amount)
  if (Math.abs(expectedAmount - actualAmount) > 1) {
    return {
      matched: false,
      payrollId: pendingRun.id,
      paymentCode,
      reason: 'amount_mismatch',
    }
  }

  const { data: confirmed, error: rpcError } = await supabase.rpc(
    'confirm_payroll_payment',
    {
      p_run_id: pendingRun.id,
      p_transaction_id: params.transactionId,
      p_actor_id: null,
    }
  )

  if (rpcError) {
    console.error('confirm_payroll_payment failed:', rpcError.message)
    return {
      matched: false,
      payrollId: pendingRun.id,
      paymentCode,
      reason: 'rpc_error',
    }
  }

  if (confirmed && pendingRun.user_id) {
    // Best-effort employee notification; ignore errors
    await supabase.from('notifications').insert({
      user_id: pendingRun.user_id,
      title: 'Payroll Paid! 💰',
      message: `Your payroll (${pendingRun.month_name}) has been automatically confirmed: ${actualAmount.toLocaleString('vi-VN')}đ.`,
      type: 'payment',
    })
  }

  return {
    matched: Boolean(confirmed),
    payrollId: pendingRun.id,
    paymentCode,
  }
}
