import { describe, expect, it } from 'vitest'
import {
  memberInputSchema,
  parseFormData,
  projectInputSchema,
  saveInvoiceSchema,
  updateOwnProfileSchema,
} from './validation'

describe('validation schemas', () => {
  it('validates project FormData with defaults', () => {
    const fd = new FormData()
    fd.set('name', '  FitRadio  ')
    fd.set('rate', '50')
    const res = parseFormData(projectInputSchema, fd)
    expect(res).toEqual({
      name: 'FitRadio',
      rate: 50,
      exchange_rate: 25000,
      pricing_type: 'hourly',
      fixed_price: 0,
      description: '',
      status: 'active',
    })
  })

  it('rejects negative project rate or missing name', () => {
    const fd = new FormData()
    fd.set('name', '')
    expect(() => parseFormData(projectInputSchema, fd)).toThrow()

    fd.set('name', 'Test')
    fd.set('rate', '-10')
    expect(() => parseFormData(projectInputSchema, fd)).toThrow()
  })

  it('validates member FormData including multi-value projects', () => {
    const fd = new FormData()
    fd.set('full_name', 'Jane Doe')
    fd.set('email', 'jane@example.com')
    fd.append('projects', '11111111-1111-4111-8111-111111111111')
    const res = parseFormData(memberInputSchema, fd, ['projects'])
    expect(res.full_name).toBe('Jane Doe')
    expect(res.projects).toHaveLength(1)
  })

  it('rejects invalid email in memberInputSchema', () => {
    const fd = new FormData()
    fd.set('full_name', 'Jane')
    fd.set('email', 'not-an-email')
    expect(() => parseFormData(memberInputSchema, fd, ['projects'])).toThrow()
  })

  it('validates updateOwnProfileSchema', () => {
    const fd = new FormData()
    fd.set('full_name', '  Alice  ')
    fd.set('bank_name', '')
    const res = parseFormData(updateOwnProfileSchema, fd)
    expect(res).toEqual({ full_name: 'Alice', bank_name: null, bank_number: null })
  })

  it('validates saveInvoiceSchema', () => {
    const res = saveInvoiceSchema.parse({
      invoiceNumber: 12,
      senderName: 'Acme Studio',
      billTo: 'Client LLC',
      invoiceDate: '2026-12-08',
      dateRangeStr: '2026-12-01_2026-12-07',
      items: [{ name: 'Dev', quantity: 10, rate: 50, amount: 500 }],
      subtotal: 500,
      taxRate: 0,
      total: 500,
      notes: '',
    })
    expect(res.invoiceNumber).toBe(12)
  })
})
