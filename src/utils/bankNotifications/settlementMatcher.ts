import crypto from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface OutgoingTransactionContext {
  transactionId: string
  direction: 'in' | 'out'
  amount: number
  description: string | null
}

export interface SettlementMatchResult {
  matched: boolean
  targetId?: string
  paymentCode?: string
  reason?: string
}

export interface SettlementAdapter {
  readonly codePattern: RegExp
  settle(
    supabase: SupabaseClient,
    params: {
      transactionId: string
      amount: number
      paymentCode: string
    }
  ): Promise<SettlementMatchResult>
}

export function generateSettlementCode(prefix: string): string {
  return `${prefix}${crypto.randomBytes(3).toString('hex').toUpperCase()}`
}

export function extractSettlementCode(
  description: string | null | undefined,
  pattern: RegExp
): string | null {
  if (!description) return null
  const match = description.match(pattern)
  return match ? match[1].toUpperCase() : null
}

export function amountsMatchVnd(expected: number, actual: number): boolean {
  return Math.abs(Math.round(expected) - Math.round(actual)) <= 1
}

export async function runSettlementMatcher(
  supabase: SupabaseClient,
  tx: OutgoingTransactionContext,
  adapter: SettlementAdapter
): Promise<SettlementMatchResult> {
  if (tx.direction !== 'out') {
    return { matched: false, reason: 'not_outgoing' }
  }

  const paymentCode = extractSettlementCode(tx.description, adapter.codePattern)
  if (!paymentCode) {
    return { matched: false, reason: 'no_payment_code' }
  }

  return adapter.settle(supabase, {
    transactionId: tx.transactionId,
    amount: tx.amount,
    paymentCode,
  })
}
