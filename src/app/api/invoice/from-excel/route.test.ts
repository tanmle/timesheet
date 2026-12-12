import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockGenerate = vi.fn()

vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({})),
}))

vi.mock('@/server/services/invoice.service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/server/services/invoice.service')>()
  return {
    ...actual,
    generateInvoiceFromWorklog: (...args: unknown[]) => mockGenerate(...args),
  }
})

import { POST } from './route'
import { EmptyWorklogError } from '@/server/services/invoice.service'

function makeMultipartRequest(
  fields: Record<string, string | File>,
  token: string | null = 'test-invoice-secret'
) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    fd.append(k, v)
  }
  const headers = new Headers()
  if (token !== null) {
    headers.set('authorization', `Bearer ${token}`)
  }
  return new Request('https://www.myday.io.vn/api/invoice/from-excel', {
    method: 'POST',
    headers,
    body: fd,
  })
}

describe('POST /api/invoice/from-excel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.INVOICE_API_SECRET = 'test-invoice-secret'
  })

  it('returns 401 when unauthorized', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'worklog.xlsx')
    const res = await POST(makeMultipartRequest({ file }, 'wrong-token'))
    expect(res.status).toBe(401)
  })

  it('returns 400 when file is missing or invalid extension', async () => {
    const missing = await POST(makeMultipartRequest({ save: 'false' }))
    expect(missing.status).toBe(400)

    const badExt = new File([new Uint8Array([1, 2, 3])], 'notes.txt')
    const invalid = await POST(makeMultipartRequest({ file: badExt }))
    expect(invalid.status).toBe(400)
  })

  it('returns 400 when invoice_number or date override is invalid', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'worklog.xlsx')

    const badNum = await POST(
      makeMultipartRequest({ file, invoice_number: 'abc' })
    )
    expect(badNum.status).toBe(400)

    const badDate = await POST(
      makeMultipartRequest({ file, date: 'not-a-date' })
    )
    expect(badDate.status).toBe(400)
  })

  it('returns 400 when Excel worklog is empty', async () => {
    mockGenerate.mockRejectedValueOnce(new EmptyWorklogError())
    const file = new File([new Uint8Array([1, 2, 3])], 'worklog.xlsx')

    const res = await POST(makeMultipartRequest({ file }))
    expect(res.status).toBe(400)
  })

  it('returns application/pdf and forwards optional invoice_number, date, and save=false', async () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer // %PDF
    mockGenerate.mockResolvedValueOnce({
      pdfBuffer: pdfBytes,
      pdfFilename: 'Khoa_Invoice_01.12.2026_15.12.2026.pdf',
      invoiceNumber: 42,
      subtotal: 1200,
      total: 1200,
      totalActualHours: 60,
      maxBillableHours: 70,
      saved: false,
      dbError: null,
    })

    const file = new File(
      [new Uint8Array([1, 2, 3])],
      'worklog_01.12.2026_15.12.2026.xlsx'
    )
    const res = await POST(
      makeMultipartRequest({
        file,
        save: 'false',
        invoice_number: '42',
        date: '2026-12-15',
      })
    )

    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('content-disposition')).toContain(
      'Khoa_Invoice_01.12.2026_15.12.2026.pdf'
    )
    expect(res.headers.get('x-invoice-number')).toBe('42')
    expect(res.headers.get('x-invoice-total')).toBe('1200.00')
    expect(res.headers.get('x-invoice-saved')).toBe('false')

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        filename: 'worklog_01.12.2026_15.12.2026.xlsx',
        save: false,
        overrides: expect.objectContaining({
          invoiceNumber: 42,
          invoiceDate: expect.any(Date),
        }),
      })
    )
  })
})
