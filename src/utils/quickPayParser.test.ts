import { describe, expect, it } from 'vitest'
import {
  parseQuickPayInput,
  parseVietnameseAmount,
} from './quickPayParser'

describe('parseVietnameseAmount', () => {
  it('parses shorthand k, tr, m, compound tr, and grouped VND amounts', () => {
    expect(parseVietnameseAmount('10k')).toBe(10_000)
    expect(parseVietnameseAmount('10.5k')).toBe(10_500)
    expect(parseVietnameseAmount('2tr')).toBe(2_000_000)
    expect(parseVietnameseAmount('2tr5')).toBe(2_500_000)
    expect(parseVietnameseAmount('1.5m')).toBe(1_500_000)
    expect(parseVietnameseAmount('500.000')).toBe(500_000)
    expect(parseVietnameseAmount('500000')).toBe(500_000)
  })

  it('rejects account numbers starting with 0 or >= 9 digits', () => {
    expect(parseVietnameseAmount('0041000150449')).toBeNull()
    expect(parseVietnameseAmount('1903456789012')).toBeNull()
  })
})

describe('parseQuickPayInput', () => {
  it('parses saved payee name + amount + optional note', () => {
    expect(parseQuickPayInput('Le Minh Tan 10k')).toEqual({
      amountVND: 10_000,
      bankCode: null,
      accountNumber: null,
      payeeQuery: 'Le Minh Tan',
      note: '',
    })

    expect(parseQuickPayInput('Chu nha 6.5tr tien nha T12')).toEqual({
      amountVND: 6_500_000,
      bankCode: null,
      accountNumber: null,
      payeeQuery: 'Chu nha',
      note: 'tien nha T12',
    })
  })

  it('parses new account number without bank code', () => {
    expect(
      parseQuickPayInput('0041000150449 200k thanh toan hoa don')
    ).toEqual({
      amountVND: 200_000,
      bankCode: null,
      accountNumber: '0041000150449',
      payeeQuery: '',
      note: 'thanh toan hoa don',
    })
  })

  it('parses bank code + account number + amount + note', () => {
    expect(
      parseQuickPayInput('vcb 0041000150449 2tr5 thanh toan')
    ).toEqual({
      amountVND: 2_500_000,
      bankCode: 'VCB',
      accountNumber: '0041000150449',
      payeeQuery: '',
      note: 'thanh toan',
    })
  })
})
