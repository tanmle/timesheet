export type TransactionDirection = 'in' | 'out'

export type ProcessingStatus =
  | 'pending'
  | 'processed'
  | 'ignored'
  | 'failed'
  | 'duplicate'

export interface ParsedTransaction {
  direction: TransactionDirection
  amount: number
  currency: string
  accountNumber: string | null
  balance: number | null
  description: string | null
  reference: string | null
  transactionAt: string | null
}

export type ParseResult =
  | { kind: 'transaction'; transaction: ParsedTransaction }
  | { kind: 'ignored'; reason: string }
  | { kind: 'unrecognized'; reason: string }

export interface BankParser {
  readonly bankId: string
  readonly displayName: string
  readonly supportedApps: readonly string[]
  parse(notification: string): ParseResult
}

export interface BankNotificationInput {
  app: string
  notification: string
  receivedAt: string | null
}

export interface ProcessNotificationResult {
  notificationId: string
  status: ProcessingStatus
  transactionId: string | null
  duplicate: boolean
  matchedPayrollId?: string | null
  matchedBillId?: string | null
  reason?: string
}
