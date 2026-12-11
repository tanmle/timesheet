export interface BankTransactionRow {
  id: string
  bank_app: string
  direction: 'in' | 'out'
  amount: number
  currency: string
  account_number: string | null
  balance: number | null
  description: string | null
  reference: string | null
  transaction_at: string | null
  dedupe_key: string
  category?: string
  category_source?: string
  note?: string | null
  created_at: string
}

export interface CategoryRuleRow {
  id: string
  keyword: string
  match_direction: 'any' | 'in' | 'out'
  category: string
  priority: number
  created_at: string
}

export interface CategoryBudgetRow {
  category: string
  monthly_limit: number
  updated_at: string
}

export interface UnpaidInvoiceSummary {
  id: string
  invoice_number: number
  bill_to: string
  total: number
  invoice_date: string
}

export interface BankNotificationRow {
  id: string
  app: string
  notification: string
  received_at: string | null
  created_at: string
  processing_status: 'pending' | 'processed' | 'ignored' | 'failed' | 'duplicate'
  fingerprint: string
  parse_error: string | null
  transaction_id: string | null
}
