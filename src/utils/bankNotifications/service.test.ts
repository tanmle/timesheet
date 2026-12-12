import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  BankNotificationDbError,
  processBankNotification,
  UnsupportedBankAppError,
} from '@/server/services/bankNotification.service'

interface NotificationRow {
  id: string
  app: string
  notification: string
  received_at: string | null
  processing_status: string
  fingerprint: string
  parse_error: string | null
  transaction_id: string | null
}

interface TransactionRow {
  id: string
  bank_app: string
  direction: string
  amount: number
  currency: string
  account_number: string | null
  balance: number | null
  description: string | null
  reference: string | null
  transaction_at: string | null
  dedupe_key: string
}

function createMockSupabase(options?: {
  failNotificationInsert?: boolean
  failTransactionInsert?: boolean
}) {
  const notifications: NotificationRow[] = []
  const transactions: TransactionRow[] = []
  let seq = 1

  const client = {
    from(table: string) {
      if (table === 'bank_notifications') {
        return {
          insert(payload: Omit<NotificationRow, 'id' | 'parse_error' | 'transaction_id'>) {
            return {
              select() {
                return {
                  async single() {
                    if (options?.failNotificationInsert) {
                      return { data: null, error: { message: 'db write error' } }
                    }
                    const row: NotificationRow = {
                      id: `notif-${seq++}`,
                      parse_error: null,
                      transaction_id: null,
                      ...payload,
                    }
                    notifications.push(row)
                    return { data: { id: row.id }, error: null }
                  },
                }
              },
            }
          },
          update(patch: Partial<NotificationRow>) {
            return {
              async eq(col: string, val: string) {
                if (col === 'id') {
                  const target = notifications.find((n) => n.id === val)
                  if (target) Object.assign(target, patch)
                }
                return { error: null }
              },
            }
          },
        }
      }

      if (table === 'bank_transactions') {
        return {
          select() {
            return {
              eq(col: string, val: string) {
                return {
                  async maybeSingle() {
                    const found =
                      col === 'dedupe_key'
                        ? transactions.find((t) => t.dedupe_key === val)
                        : undefined
                    return {
                      data: found ? { id: found.id } : null,
                      error: null,
                    }
                  },
                }
              },
            }
          },
          insert(payload: Omit<TransactionRow, 'id'>) {
            return {
              select() {
                return {
                  async single() {
                    if (options?.failTransactionInsert) {
                      return {
                        data: null,
                        error: { message: 'tx insert failed' },
                      }
                    }
                    if (
                      transactions.some(
                        (t) => t.dedupe_key === payload.dedupe_key
                      )
                    ) {
                      return {
                        data: null,
                        error: { code: '23505', message: 'duplicate key' },
                      }
                    }
                    const row: TransactionRow = {
                      id: `tx-${seq++}`,
                      ...payload,
                    }
                    transactions.push(row)
                    return { data: { id: row.id }, error: null }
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
    notifications,
    transactions,
  }
}

describe('processBankNotification', () => {
  it('persists raw notification and creates transaction for valid incoming notification', async () => {
    const db = createMockSupabase()
    const result = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification:
        'Số dư TK VCB xxxxx1234 +50,000 VND lúc 07-10-2024 15:16:25. Ref: 065896.071024.151624.NGUYEN VAN A chuyen tien. FT24281893900554.',
      receivedAt: null,
    })

    expect(result.status).toBe('processed')
    expect(result.duplicate).toBe(false)
    expect(result.transactionId).toBeTruthy()
    expect(db.notifications).toHaveLength(1)
    expect(db.notifications[0].processing_status).toBe('processed')
    expect(db.transactions).toHaveLength(1)
    expect(db.transactions[0].amount).toBe(50000)
    expect(db.transactions[0].direction).toBe('in')
  })

  it('prevents duplicate transactions on repeated notifications with same reference', async () => {
    const db = createMockSupabase()
    const msg =
      'Số dư TK VCB xxxxx1234 +50,000 VND lúc 07-10-2024 15:16:25. Ref: 065896.071024.151624.NGUYEN VAN A chuyen tien. FT24281893900554.'

    const first = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification: msg,
      receivedAt: null,
    })
    const second = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification: msg,
      receivedAt: '2026-12-11T05:30:00.000Z',
    })

    expect(first.status).toBe('processed')
    expect(second.status).toBe('duplicate')
    expect(second.duplicate).toBe(true)
    expect(second.transactionId).toBe(first.transactionId)
    expect(db.transactions).toHaveLength(1)
    expect(db.notifications).toHaveLength(2)
  })

  it('prevents duplicate transactions using deterministic fingerprint when reference is absent', async () => {
    const db = createMockSupabase()
    const msg = 'Số dư TK VCB 0011001234567 -120,000 VND lúc 08:15 10-12-2026.'

    const first = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification: msg,
      receivedAt: null,
    })
    const second = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification: msg,
      receivedAt: null,
    })

    expect(first.status).toBe('processed')
    expect(second.status).toBe('duplicate')
    expect(db.transactions).toHaveLength(1)
  })

  it('preserves raw notification and creates no transaction for ignored or unrecognized formats', async () => {
    const db = createMockSupabase()

    const otpRes = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification: 'VCB SmartOTP: Mã OTP của bạn là 123456.',
      receivedAt: null,
    })
    const unknownRes = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification: 'Thông báo bảo trì hệ thống từ 00:00 đến 02:00.',
      receivedAt: null,
    })

    expect(otpRes.status).toBe('ignored')
    expect(unknownRes.status).toBe('ignored')
    expect(db.transactions).toHaveLength(0)

    const reallyUnknown = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification: 'Random unrecognized message text',
      receivedAt: null,
    })
    expect(reallyUnknown.status).toBe('failed')
    expect(db.transactions).toHaveLength(0)
    expect(db.notifications).toHaveLength(3)
  })

  it('preserves raw notification and marks failed when transaction insertion fails', async () => {
    const db = createMockSupabase({ failTransactionInsert: true })

    await expect(
      processBankNotification(db.client, {
        app: 'Vietcombank',
        notification:
          'Số dư TK VCB 0011001234567 -120,000 VND lúc 08:15 10-12-2026.',
        receivedAt: null,
      })
    ).rejects.toBeInstanceOf(BankNotificationDbError)

    expect(db.notifications).toHaveLength(1)
    expect(db.notifications[0].processing_status).toBe('failed')
    expect(db.transactions).toHaveLength(0)
  })

  it('throws BankNotificationDbError when raw notification insertion fails', async () => {
    const db = createMockSupabase({ failNotificationInsert: true })

    await expect(
      processBankNotification(db.client, {
        app: 'Vietcombank',
        notification:
          'Số dư TK VCB 0011001234567 -120,000 VND lúc 08:15 10-12-2026.',
        receivedAt: null,
      })
    ).rejects.toBeInstanceOf(BankNotificationDbError)
  })

  it('throws UnsupportedBankAppError for unsupported apps', async () => {
    const db = createMockSupabase()

    await expect(
      processBankNotification(db.client, {
        app: 'UnknownBank',
        notification: 'test',
        receivedAt: null,
      })
    ).rejects.toBeInstanceOf(UnsupportedBankAppError)
  })

  it.each(['VCB Digibank', 'Vietcombank', 'VCB', 'VCB\u00A0Digibank'])(
    'normalizes %s to vietcombank internally while preserving raw app name',
    async (alias) => {
      const db = createMockSupabase()
      const result = await processBankNotification(db.client, {
        app: alias,
        notification:
          'Số dư TK VCB xxxxx1234 +50,000 VND lúc 07-10-2024 15:16:25. Ref: FT24281893900554.',
        receivedAt: null,
      })

      expect(result.status).toBe('processed')
      expect(db.notifications[0].app).toBe(alias)
      expect(db.transactions[0].bank_app).toBe('vietcombank')
    }
  )

  it('deduplicates across Vietcombank app aliases', async () => {
    const db = createMockSupabase()
    const msg =
      'Số dư TK VCB xxxxx1234 +50,000 VND lúc 07-10-2024 15:16:25. Ref: FT24281893900554.'

    const first = await processBankNotification(db.client, {
      app: 'VCB Digibank',
      notification: msg,
      receivedAt: null,
    })
    const second = await processBankNotification(db.client, {
      app: 'Vietcombank',
      notification: msg,
      receivedAt: null,
    })

    expect(first.status).toBe('processed')
    expect(second.status).toBe('duplicate')
    expect(second.transactionId).toBe(first.transactionId)
    expect(db.transactions).toHaveLength(1)
  })
})
