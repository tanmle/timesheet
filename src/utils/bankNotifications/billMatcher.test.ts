import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  extractBillPaymentCode,
  generateBillPaymentCode,
  tryAutoMarkBillPaid,
} from './billMatcher'

function createMockBillSupabase(options: {
  unpaidBill?: {
    id: string
    title: string
    amount: number
    status: string
  } | null
  updateError?: boolean
}) {
  const updates: Record<string, unknown>[] = []

  const client = {
    from(table: string) {
      if (table === 'payment_bills') {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      async maybeSingle() {
                        return { data: options.unpaidBill ?? null, error: null }
                      },
                    }
                  },
                }
              },
            }
          },
          update(payload: Record<string, unknown>) {
            return {
              eq() {
                return {
                  async eq() {
                    if (options.updateError) {
                      return { error: { message: 'update failed' } }
                    }
                    updates.push(payload)
                    return { error: null }
                  },
                }
              },
            }
          },
        }
      }

      throw new Error(`Unexpected table: ${table}`)
    },
  }

  return {
    client: client as unknown as SupabaseClient,
    updates,
  }
}

describe('billMatcher', () => {
  it('generates valid MDBILL codes and extracts them case-insensitively', () => {
    const code = generateBillPaymentCode()
    expect(code).toMatch(/^MDBILL[A-F0-9]{6}$/)
    expect(
      extractBillPaymentCode(`Tien nha T12 ${code.toLowerCase()}.FT999`)
    ).toBe(code)
    expect(extractBillPaymentCode('An trua')).toBeNull()
  })

  it('auto-marks unpaid bill as paid when outgoing tx matches code and amount', async () => {
    const mock = createMockBillSupabase({
      unpaidBill: {
        id: 'bill-1',
        title: 'Tien nha T12',
        amount: 6500000,
        status: 'unpaid',
      },
    })

    const res = await tryAutoMarkBillPaid(mock.client, {
      transactionId: 'tx-200',
      direction: 'out',
      amount: 6500000,
      description: 'Tien nha T12 MDBILL8A2C1F',
    })

    expect(res).toEqual({
      matched: true,
      billId: 'bill-1',
      paymentCode: 'MDBILL8A2C1F',
    })
    expect(mock.updates).toHaveLength(1)
    expect(mock.updates[0]).toMatchObject({
      status: 'paid',
      bank_transaction_id: 'tx-200',
    })
  })

  it('ignores incoming transfers and amount mismatches', async () => {
    const spy = vi.fn()
    const incoming = await tryAutoMarkBillPaid(
      { from: spy } as unknown as SupabaseClient,
      {
        transactionId: 'tx-201',
        direction: 'in',
        amount: 6500000,
        description: 'Tien nha MDBILL8A2C1F',
      }
    )
    expect(incoming).toEqual({ matched: false, reason: 'not_outgoing' })
    expect(spy).not.toHaveBeenCalled()

    const mock = createMockBillSupabase({
      unpaidBill: {
        id: 'bill-2',
        title: 'Tien dien',
        amount: 1500000,
        status: 'unpaid',
      },
    })
    const mismatch = await tryAutoMarkBillPaid(mock.client, {
      transactionId: 'tx-202',
      direction: 'out',
      amount: 1400000,
      description: 'Tien dien MDBILL8A2C1F',
    })
    expect(mismatch).toEqual({
      matched: false,
      billId: 'bill-2',
      paymentCode: 'MDBILL8A2C1F',
      reason: 'amount_mismatch',
    })
    expect(mock.updates).toHaveLength(0)
  })
})
