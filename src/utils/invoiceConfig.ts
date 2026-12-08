export type InvoiceBankDefaults = {
  bankName: string
  address: string
  routingNumber: string
  accountNumber: string
}

export type InvoiceDefaults = {
  senderName: string
  billTo: string
  hourlyRate: number
  maxBillableHours: number
  bank: InvoiceBankDefaults
  projectMapping: Record<string, string>
}

function parseProjectMapping(raw?: string): Record<string, string> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).map(([k, v]) => [String(k), String(v)])
      )
    }
  } catch {
    // Ignore malformed JSON in env var
  }
  return {}
}

/**
 * Server-side invoice defaults loaded from environment variables.
 * Keeps personal/client/bank details out of source control.
 */
export function getInvoiceDefaultsFromEnv(): InvoiceDefaults {
  const rate = Number(process.env.INVOICE_HOURLY_RATE)
  const maxHours = Number(process.env.INVOICE_MAX_HOURS)

  return {
    senderName: process.env.INVOICE_SENDER_NAME || '',
    billTo: process.env.INVOICE_BILL_TO || '',
    hourlyRate: Number.isFinite(rate) && rate > 0 ? rate : 0,
    maxBillableHours: Number.isFinite(maxHours) && maxHours > 0 ? maxHours : 0,
    bank: {
      bankName: process.env.INVOICE_BANK_NAME || '',
      address: process.env.INVOICE_BANK_ADDRESS || '',
      routingNumber: process.env.INVOICE_BANK_ROUTING || '',
      accountNumber: process.env.INVOICE_BANK_ACCOUNT || '',
    },
    projectMapping: parseProjectMapping(process.env.INVOICE_PROJECT_MAPPING),
  }
}
