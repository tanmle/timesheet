import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockProcessBankNotification = vi.fn()

vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({})),
}))

vi.mock('@/server/services/bankNotification.service', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@/server/services/bankNotification.service')
    >()
  return {
    ...actual,
    processBankNotification: (...args: unknown[]) =>
      mockProcessBankNotification(...args),
  }
})

import { POST, resetRateLimitForTests } from './route'
import { BankNotificationDbError } from '@/server/services/bankNotification.service'

function makeRequest(
  body: string | object,
  options?: {
    token?: string | null
    contentType?: string
    ip?: string
  }
) {
  const headers = new Headers()
  if (options?.contentType !== undefined) {
    if (options.contentType) headers.set('content-type', options.contentType)
  } else {
    headers.set('content-type', 'application/json')
  }

  if (options?.token !== null) {
    headers.set(
      'authorization',
      `Bearer ${options?.token ?? 'test-secret-token'}`
    )
  }

  if (options?.ip) {
    headers.set('x-forwarded-for', options.ip)
  }

  return new Request('https://myday.io.vn/api/bank-notification', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('POST /api/bank-notification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetRateLimitForTests()
    process.env.BANK_NOTIFICATION_SECRET = 'test-secret-token'
  })

  it('returns 401 when Authorization header is missing or invalid', async () => {
    const missingAuth = await POST(
      makeRequest(
        { app: 'Vietcombank', notification: 'test' },
        { token: null }
      )
    )
    expect(missingAuth.status).toBe(401)

    const wrongAuth = await POST(
      makeRequest(
        { app: 'Vietcombank', notification: 'test' },
        { token: 'wrong-secret' }
      )
    )
    expect(wrongAuth.status).toBe(401)
  })

  it('returns 400 for malformed JSON', async () => {
    const res = await POST(makeRequest('{bad json'))
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toBe('Invalid JSON payload')
  })

  it('returns 400 when notification content is missing or empty', async () => {
    const res = await POST(
      makeRequest({ app: 'Vietcombank', notification: '   ' })
    )
    expect(res.status).toBe(400)
  })

  it('returns 400 for unsupported application', async () => {
    const res = await POST(
      makeRequest({ app: 'SomeOtherBank', notification: 'Amount +1000' })
    )
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toBe('Unsupported application')
  })

  it('accepts minimal two-field payload without received_at', async () => {
    mockProcessBankNotification.mockResolvedValueOnce({
      notificationId: 'notif-1',
      status: 'processed',
      transactionId: 'tx-1',
      duplicate: false,
    })

    const res = await POST(
      makeRequest({
        app: 'Vietcombank',
        notification:
          'Số dư TK VCB xxxxx1234 +50,000 VND lúc 07-10-2024 15:16:25. Ref: FT24281893900554.',
      })
    )

    expect(res.status).toBe(200)
    expect(mockProcessBankNotification).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        app: 'Vietcombank',
        receivedAt: null,
      })
    )
  })

  it('accepts three-field payload with received_at and handles repeated delivery idempotently', async () => {
    mockProcessBankNotification
      .mockResolvedValueOnce({
        notificationId: 'notif-1',
        status: 'processed',
        transactionId: 'tx-1',
        duplicate: false,
      })
      .mockResolvedValueOnce({
        notificationId: 'notif-2',
        status: 'duplicate',
        transactionId: 'tx-1',
        duplicate: true,
      })

    const payload = {
      app: 'Vietcombank',
      notification:
        'Số dư TK VCB 0011001234567 -120,000 VND lúc 08:15 10-12-2026.',
      received_at: '2026-12-11T12:30:00+07:00',
    }

    const first = await POST(makeRequest(payload))
    const second = await POST(makeRequest(payload))

    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({
      status: 'processed',
      notification_id: 'notif-1',
      transaction_id: 'tx-1',
      duplicate: false,
    })

    expect(second.status).toBe(200)
    expect(await second.json()).toEqual({
      status: 'duplicate',
      notification_id: 'notif-2',
      transaction_id: 'tx-1',
      duplicate: true,
    })
  })

  it.each(['VCB Digibank', 'Vietcombank', 'VCB'])(
    'accepts %s as a supported Vietcombank alias',
    async (appAlias) => {
      mockProcessBankNotification.mockResolvedValueOnce({
        notificationId: 'notif-alias',
        status: 'processed',
        transactionId: 'tx-alias',
        duplicate: false,
      })

      const res = await POST(
        makeRequest({
          app: appAlias,
          notification:
            'Số dư TK VCB xxxxx1234 +50,000 VND lúc 07-10-2024 15:16:25. Ref: FT24281893900554.',
        })
      )

      expect(res.status).toBe(200)
      expect(mockProcessBankNotification).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          app: appAlias,
        })
      )
    }
  )

  it('returns 500 when database persistence fails', async () => {
    mockProcessBankNotification.mockRejectedValueOnce(
      new BankNotificationDbError('Failed to persist parsed transaction')
    )

    const res = await POST(
      makeRequest({
        app: 'Vietcombank',
        notification:
          'Số dư TK VCB 0011001234567 -120,000 VND lúc 08:15 10-12-2026.',
      })
    )

    expect(res.status).toBe(500)
  })
})
