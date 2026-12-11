import { describe, expect, it } from 'vitest'
import { vietcombankParser } from './parsers/vietcombank'

describe('vietcombankParser', () => {
  it('parses a valid incoming VCB Digibank OTT notification with Ref and FT code', () => {
    const sample =
      'Số dư TK VCB xxxxx1234 +50,000 VND lúc 07-10-2024 15:16:25. Ref: 065896.071024.151624.NGUYEN VAN A chuyen tien. FT24281893900554.'

    const result = vietcombankParser.parse(sample)
    expect(result).toEqual({
      kind: 'transaction',
      transaction: {
        direction: 'in',
        amount: 50000,
        currency: 'VND',
        accountNumber: 'xxxxx1234',
        balance: null,
        description:
          '065896.071024.151624.NGUYEN VAN A chuyen tien. FT24281893900554',
        reference: 'FT24281893900554',
        transactionAt: '2024-10-07T08:16:25.000Z',
      },
    })
  })

  it('parses a valid outgoing VCB Digibank OTT notification without Ref', () => {
    const sample = 'Số dư TK VCB 0011001234567 -120,000 VND lúc 08:15 10-12-2026.'

    const result = vietcombankParser.parse(sample)
    expect(result).toEqual({
      kind: 'transaction',
      transaction: {
        direction: 'out',
        amount: 120000,
        currency: 'VND',
        accountNumber: '0011001234567',
        balance: null,
        description: null,
        reference: null,
        transactionAt: '2026-12-10T01:15:00.000Z',
      },
    })
  })

  it('parses an outgoing VCB SMS-style notification with dot separators, balance, and MBVCB ref', () => {
    const sample =
      'SD TK 0071000123456 -1.250.000VND luc 02-10-2026 19:42. So du: 8.430.500VND. Ref MBVCB.123456.THANH TOAN TIEN'

    const result = vietcombankParser.parse(sample)
    expect(result).toEqual({
      kind: 'transaction',
      transaction: {
        direction: 'out',
        amount: 1250000,
        currency: 'VND',
        accountNumber: '0071000123456',
        balance: 8430500,
        description: 'MBVCB.123456.THANH TOAN TIEN',
        reference: 'MBVCB.123456',
        transactionAt: '2026-10-02T12:42:00.000Z',
      },
    })
  })

  it('parses a shared balance alert notification', () => {
    const sample =
      'Tin chia sẻ nhận biến động số dư. Số dư TK VCB xxxxx9999 +1,500,000 VND lúc 10-12-2026 09:30:00. Ref: MBVCB.998877.TIEN NHA'

    const result = vietcombankParser.parse(sample)
    expect(result.kind).toBe('transaction')
    if (result.kind === 'transaction') {
      expect(result.transaction.direction).toBe('in')
      expect(result.transaction.amount).toBe(1500000)
      expect(result.transaction.reference).toBe('MBVCB.998877')
    }
  })

  it('ignores promotional notifications', () => {
    const promo =
      'VCB Digibank: Ưu đãi hoàn tiền 200,000 VND khi mở thẻ tín dụng và tích điểm đổi quà ngay hôm nay!'

    const result = vietcombankParser.parse(promo)
    expect(result).toEqual({
      kind: 'ignored',
      reason: 'Promotional notification',
    })
  })

  it('ignores OTP notifications', () => {
    const otp =
      'VCB SmartOTP: Mã xác thực giao dịch của Quý khách là 482910. Tuyệt đối không chia sẻ mã OTP cho bất kỳ ai.'

    const result = vietcombankParser.parse(otp)
    expect(result).toEqual({
      kind: 'ignored',
      reason: 'OTP notification',
    })
  })

  it('marks unrecognized notification formats as unrecognized without inventing a transaction', () => {
    const unknown = 'Quý khách có thông báo mới từ Vietcombank.'

    const result = vietcombankParser.parse(unknown)
    expect(result.kind).toBe('unrecognized')
  })

  it('parses real VCB notification where Số dư has no colon', () => {
    const sample =
      'Thông báo VCB\nSố dư TK VCB 0041000150449 -2,000 VND lúc 11-12-2026 14:53:38. Số dư 316,317,991 VND. Ref MBVCB.17476707630.6345BFTVGLRU8981.Vo MDBILLA67A71.CT tu 0041000150449 LE MINH TAN toi 02096390201 CAI THI THU TRANG tai TPBANK'

    const result = vietcombankParser.parse(sample)
    expect(result.kind).toBe('transaction')
    if (result.kind === 'transaction') {
      expect(result.transaction.direction).toBe('out')
      expect(result.transaction.amount).toBe(2000)
      expect(result.transaction.balance).toBe(316317991)
      expect(result.transaction.reference).toBe('MBVCB.17476707630')
    }
  })
})
