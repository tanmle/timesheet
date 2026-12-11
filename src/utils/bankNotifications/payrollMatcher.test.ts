import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  extractPayrollPaymentCode,
  generatePayrollPaymentCode,
  tryAutoMarkPayrollPaid,
} from './payrollMatcher'

function createMockMatcherSupabase(options: {
  pendingRun?: {
    id: string
    user_id: string
    month_name: string
    total_amount: number
    status: string
  } | null
  confirmResult?: boolean
  rpcError?: boolean
}) {
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = []
  const insertedNotifications: Record<string, unknown>[] = []

  const client = {
    from(table: string) {
      if (table === 'payroll') {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      async maybeSingle() {
                        return { data: options.pendingRun ?? null, error: null }
                      },
                    }
                  },
                }
              },
            }
          },
        }
      }

      if (table === 'notifications') {
        return {
          async insert(payload: Record<string, unknown>) {
            insertedNotifications.push(payload)
            return { error: null }
          },
        }
      }

      throw new Error(`Unexpected table: ${table}`)
    },
    async rpc(fn: string, args: Record<string, unknown>) {
      rpcCalls.push({ fn, args })
      if (options.rpcError) {
        return { data: null, error: { message: 'rpc failed' } }
      }
      return { data: options.confirmResult ?? true, error: null }
    },
  }

  return {
    client: client as unknown as SupabaseClient,
    rpcCalls,
    insertedNotifications,
  }
}

describe('payrollMatcher', () => {
  it('generates valid MDPAY codes and extracts them case-insensitively', () => {
    const code = generatePayrollPaymentCode()
    expect(code).toMatch(/^MDPAY[A-F0-9]{6}$/)
    expect(
      extractPayrollPaymentCode(
        `MBVCB.12345.Thanh toan luong T12/2026 ${code.toLowerCase()}.FT123`
      )
    ).toBe(code)
    expect(extractPayrollPaymentCode('Chuyen tien an trua')).toBeNull()
  })

  it('auto-marks pending payroll as paid when outgoing tx matches code and amount', async () => {
    const mock = createMockMatcherSupabase({
      pendingRun: {
        id: 'run-1',
        user_id: 'emp-1',
        month_name: 'Alice - Dec 2026',
        total_amount: 12500000,
        status: 'pending_payment',
      },
    })

    const res = await tryAutoMarkPayrollPaid(mock.client, {
      transactionId: 'tx-100',
      direction: 'out',
      amount: 12500000,
      description: 'Thanh toan luong T12/2026 MDPAY7F3A9C',
    })

    expect(res).toEqual({
      matched: true,
      payrollId: 'run-1',
      paymentCode: 'MDPAY7F3A9C',
    })
    expect(mock.rpcCalls).toEqual([
      {
        fn: 'confirm_payroll_payment',
        args: {
          p_run_id: 'run-1',
          p_transaction_id: 'tx-100',
          p_actor_id: null,
        },
      },
    ])
    expect(mock.insertedNotifications).toHaveLength(1)
  })

  it('does not match incoming transfers even if description contains code', async () => {
    const spy = vi.fn()
    const client = { from: spy } as unknown as SupabaseClient

    const res = await tryAutoMarkPayrollPaid(client, {
      transactionId: 'tx-101',
      direction: 'in',
      amount: 12500000,
      description: 'Thanh toan luong MDPAY7F3A9C',
    })

    expect(res).toEqual({ matched: false, reason: 'not_outgoing' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('refuses to auto-mark paid when amount does not match', async () => {
    const mock = createMockMatcherSupabase({
      pendingRun: {
        id: 'run-2',
        user_id: 'emp-1',
        month_name: 'Alice - Dec 2026',
        total_amount: 12500000,
        status: 'pending_payment',
      },
    })

    const res = await tryAutoMarkPayrollPaid(mock.client, {
      transactionId: 'tx-102',
      direction: 'out',
      amount: 12000000,
      description: 'Thanh toan luong MDPAY7F3A9C',
    })

    expect(res).toEqual({
      matched: false,
      payrollId: 'run-2',
      paymentCode: 'MDPAY7F3A9C',
      reason: 'amount_mismatch',
    })
    expect(mock.rpcCalls).toHaveLength(0)
  })
})
