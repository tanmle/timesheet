export type PayeeCategory =
  | 'rent'
  | 'utilities'
  | 'vendor'
  | 'personal'
  | 'other'

export interface BankPayeeRow {
  id: string
  alias: string
  account_name: string | null
  bank_code: string
  bank_name: string
  account_number: string
  category: PayeeCategory
  default_note: string | null
  is_favorite: boolean
  created_at: string
}

export interface PaymentBillRow {
  id: string
  payee_id: string | null
  title: string
  amount: number
  bank_code: string
  bank_name: string
  account_number: string
  account_name: string | null
  transfer_note: string
  due_date: string | null
  is_recurring: boolean
  status: 'unpaid' | 'paid' | 'cancelled'
  payment_code: string
  bank_transaction_id: string | null
  paid_at: string | null
  created_at: string
}
