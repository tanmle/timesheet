export type VietQRBank = {
  code: string
  name: string
}

export const VIETQR_BANKS: readonly VietQRBank[] = [
  { code: 'VCB', name: 'Vietcombank' },
  { code: 'TCB', name: 'Techcombank' },
  { code: 'MB', name: 'MB Bank' },
  { code: 'TPB', name: 'TPBank' },
  { code: 'ACB', name: 'ACB' },
  { code: 'BIDV', name: 'BIDV' },
  { code: 'ICB', name: 'VietinBank' },
  { code: 'VPB', name: 'VPBank' },
  { code: 'VIB', name: 'VIB' },
  { code: 'SHB', name: 'SHB' },
  { code: 'MSB', name: 'MSB' },
  { code: 'OCB', name: 'OCB' },
  { code: 'HDB', name: 'HDBank' },
  { code: 'STB', name: 'Sacombank' },
  { code: 'EIB', name: 'Eximbank' },
  { code: 'NAB', name: 'Nam A Bank' },
  { code: 'LPB', name: 'LPBank' },
  { code: 'VBA', name: 'Agribank' },
  { code: 'CAKE', name: 'CAKE by VPBank' },
  { code: 'TIMO', name: 'Timo by BVBank' },
] as const

export function getVietQRUrl({
  bankName,
  bankNumber,
  amount,
  addInfo,
  accountName,
}: {
  bankName: string
  bankNumber: string
  amount: number
  addInfo: string
  accountName?: string
}): string {
  const cleanBank = bankName.trim()
  const cleanAccount = bankNumber.replace(/\s+/g, '')
  const params = new URLSearchParams({
    amount: String(Math.max(0, Math.round(amount))),
    addInfo: addInfo.trim(),
  })
  if (accountName?.trim()) {
    params.set('accountName', accountName.trim())
  }
  return `https://img.vietqr.io/image/${encodeURIComponent(cleanBank)}-${encodeURIComponent(cleanAccount)}-compact2.png?${params.toString()}`
}
