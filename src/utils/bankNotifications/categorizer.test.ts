import { describe, expect, it } from 'vitest'
import { categorizeTransaction } from './categorizer'

describe('categorizeTransaction', () => {
  it('detects payroll and bill codes with highest priority', () => {
    expect(
      categorizeTransaction({
        direction: 'out',
        description: 'Thanh toan luong T12/2026 MDPAY7F3A9C',
      })
    ).toEqual({ category: 'payroll', source: 'payroll' })

    expect(
      categorizeTransaction({
        direction: 'out',
        description: 'Tien nha T12 MDBILL8A2C1F',
      })
    ).toEqual({ category: 'bills', source: 'bill' })
  })

  it('auto-detects Shopee, ShopeeFood, Grab, GrabFood, and Vietnamese merchants', () => {
    expect(
      categorizeTransaction({
        direction: 'out',
        description: 'SHOPEEPAY-SHOPEE VN thanh toan don hang',
      })
    ).toEqual({ category: 'shopping', source: 'auto' })

    expect(
      categorizeTransaction({
        direction: 'out',
        description: 'ShopeeFood dat do an trua',
      })
    ).toEqual({ category: 'food', source: 'auto' })

    expect(
      categorizeTransaction({
        direction: 'out',
        description: 'GRAB*A-123456 chuyen di',
      })
    ).toEqual({ category: 'transport', source: 'auto' })

    expect(
      categorizeTransaction({
        direction: 'out',
        description: 'Thanh toán tiền điện EVN HCMC',
      })
    ).toEqual({ category: 'bills', source: 'auto' })
  })

  it('applies custom DB rules over built-in rules', () => {
    const res = categorizeTransaction({
      direction: 'out',
      description: 'Chuyen khoan CONG CAPHE Quan 1',
      rules: [
        {
          keyword: 'cong caphe',
          match_direction: 'out',
          category: 'food',
          priority: 25,
        },
      ],
    })
    expect(res).toEqual({ category: 'food', source: 'rule' })
  })

  it('defaults incoming transfers to income and unknown outgoing to uncategorized', () => {
    expect(
      categorizeTransaction({
        direction: 'in',
        description: 'NGUYEN VAN A chuyen tien',
      })
    ).toEqual({ category: 'income', source: 'auto' })

    expect(
      categorizeTransaction({
        direction: 'out',
        description: 'Chuyen khoan ca nhan',
      })
    ).toEqual({ category: 'uncategorized', source: 'auto' })
  })
})
