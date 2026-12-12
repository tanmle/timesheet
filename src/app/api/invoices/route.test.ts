import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockInvoices = [
  {
    id: 'inv-1',
    invoice_number: 42,
    sender_name: 'Khoa',
    bill_to: 'Client',
    invoice_date: '2026-12-15',
    total: 1200,
    is_paid: false,
  },
]

vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    from: () => {
      const chain = {
        select: () => chain,
        order: () => chain,
        limit: () => chain,
        eq: () => chain,
        then: (resolve: (val: { data: typeof mockInvoices; error: null }) => void) =>
          resolve({ data: mockInvoices, error: null }),
      }
      return chain
    },
  })),
}))

import { GET } from './route'

describe('GET /api/invoices', () => {
  beforeEach(() => {
    process.env.INVOICE_API_SECRET = 'test-invoice-secret'
  })

  it('returns 401 without valid Bearer token', async () => {
    const res = await GET(new Request('https://www.myday.io.vn/api/invoices'))
    expect(res.status).toBe(401)
  })

  it('returns 400 for invalid invoice_number param', async () => {
    const res = await GET(
      new Request('https://www.myday.io.vn/api/invoices?invoice_number=abc', {
        headers: { authorization: 'Bearer test-invoice-secret' },
      })
    )
    expect(res.status).toBe(400)
  })

  it('returns invoices list when authorized', async () => {
    const res = await GET(
      new Request('https://www.myday.io.vn/api/invoices?is_paid=false', {
        headers: { authorization: 'Bearer test-invoice-secret' },
      })
    )
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.count).toBe(1)
    expect(json.invoices[0].invoice_number).toBe(42)
  })
})
