export type TransactionCategory =
  | 'food'
  | 'shopping'
  | 'transport'
  | 'bills'
  | 'subscriptions'
  | 'health'
  | 'payroll'
  | 'transfer'
  | 'income'
  | 'other'
  | 'uncategorized'

export type CategorySource = 'auto' | 'rule' | 'manual' | 'bill' | 'payroll'

export interface CategoryMeta {
  id: TransactionCategory
  label: string
  icon: string
  color: string
}

export const TRANSACTION_CATEGORIES: readonly CategoryMeta[] = [
  { id: 'food', label: 'Food & Dining', icon: '🍜', color: '#f59e0b' },
  { id: 'shopping', label: 'Shopping', icon: '🛍️', color: '#ec4899' },
  { id: 'transport', label: 'Transport', icon: '🚗', color: '#38bdf8' },
  { id: 'bills', label: 'Bills & Utilities', icon: '🧾', color: '#a78bfa' },
  { id: 'subscriptions', label: 'Subscriptions', icon: '⚡', color: '#818cf8' },
  { id: 'health', label: 'Health', icon: '💊', color: '#34d399' },
  { id: 'payroll', label: 'Payroll', icon: '💼', color: '#6366f1' },
  { id: 'transfer', label: 'Transfer', icon: '🔁', color: '#94a3b8' },
  { id: 'income', label: 'Income', icon: '💰', color: '#22c55e' },
  { id: 'other', label: 'Other', icon: '📦', color: '#64748b' },
  { id: 'uncategorized', label: 'Uncategorized', icon: '❓', color: '#475569' },
] as const

export const CATEGORY_META_MAP: Record<TransactionCategory, CategoryMeta> =
  Object.fromEntries(
    TRANSACTION_CATEGORIES.map((c) => [c.id, c])
  ) as Record<TransactionCategory, CategoryMeta>

export interface CategoryRule {
  id?: string
  keyword: string
  match_direction: 'any' | 'in' | 'out'
  category: TransactionCategory | string
  priority?: number
}

const BUILTIN_RULES: readonly CategoryRule[] = [
  // Food & Dining (longer/more specific keywords first)
  { keyword: 'shopeefood', match_direction: 'out', category: 'food', priority: 30 },
  { keyword: 'grabfood', match_direction: 'out', category: 'food', priority: 30 },
  { keyword: 'baemin', match_direction: 'out', category: 'food', priority: 30 },
  { keyword: 'highlands', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'phuc long', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'starbucks', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'cong caphe', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'circle k', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'gs25', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: '7-eleven', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'winmart', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'bach hoa xanh', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'lotteria', match_direction: 'out', category: 'food', priority: 20 },
  { keyword: 'kfc', match_direction: 'out', category: 'food', priority: 20 },

  // Shopping
  { keyword: 'tiktok shop', match_direction: 'out', category: 'shopping', priority: 20 },
  { keyword: 'shopee', match_direction: 'out', category: 'shopping', priority: 15 },
  { keyword: 'lazada', match_direction: 'out', category: 'shopping', priority: 15 },
  { keyword: 'tiki', match_direction: 'out', category: 'shopping', priority: 15 },
  { keyword: 'uniqlo', match_direction: 'out', category: 'shopping', priority: 20 },

  // Transport
  { keyword: 'xanh sm', match_direction: 'out', category: 'transport', priority: 20 },
  { keyword: 'grab', match_direction: 'out', category: 'transport', priority: 15 },
  { keyword: 'be ', match_direction: 'out', category: 'transport', priority: 15 },
  { keyword: 'petrolimex', match_direction: 'out', category: 'transport', priority: 20 },
  { keyword: 'vetc', match_direction: 'out', category: 'transport', priority: 20 },
  { keyword: 'epass', match_direction: 'out', category: 'transport', priority: 20 },

  // Bills & Utilities
  { keyword: 'evn', match_direction: 'out', category: 'bills', priority: 20 },
  { keyword: 'dien luc', match_direction: 'out', category: 'bills', priority: 20 },
  { keyword: 'tien nha', match_direction: 'out', category: 'bills', priority: 20 },
  { keyword: 'fpt', match_direction: 'out', category: 'bills', priority: 15 },
  { keyword: 'vnpt', match_direction: 'out', category: 'bills', priority: 15 },
  { keyword: 'viettel', match_direction: 'out', category: 'bills', priority: 15 },

  // Subscriptions / Tech
  { keyword: 'netflix', match_direction: 'out', category: 'subscriptions', priority: 20 },
  { keyword: 'spotify', match_direction: 'out', category: 'subscriptions', priority: 20 },
  { keyword: 'apple', match_direction: 'out', category: 'subscriptions', priority: 15 },
  { keyword: 'openai', match_direction: 'out', category: 'subscriptions', priority: 20 },
  { keyword: 'github', match_direction: 'out', category: 'subscriptions', priority: 20 },
  { keyword: 'vercel', match_direction: 'out', category: 'subscriptions', priority: 20 },

  // Health
  { keyword: 'long chau', match_direction: 'out', category: 'health', priority: 20 },
  { keyword: 'pharmacity', match_direction: 'out', category: 'health', priority: 20 },
  { keyword: 'an khang', match_direction: 'out', category: 'health', priority: 20 },
]

export function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function matchRules(
  normalizedDesc: string,
  direction: 'in' | 'out',
  rules: readonly CategoryRule[]
): TransactionCategory | null {
  const sorted = [...rules].sort((a, b) => {
    const prioDiff = (b.priority ?? 10) - (a.priority ?? 10)
    if (prioDiff !== 0) return prioDiff
    return b.keyword.length - a.keyword.length
  })

  for (const rule of sorted) {
    if (rule.match_direction !== 'any' && rule.match_direction !== direction) {
      continue
    }
    const kw = normalizeForMatch(rule.keyword)
    if (!kw) continue
    if (normalizedDesc.includes(kw)) {
      return rule.category as TransactionCategory
    }
  }
  return null
}

export function categorizeTransaction(params: {
  direction: 'in' | 'out'
  description: string | null | undefined
  rules?: readonly CategoryRule[]
}): { category: TransactionCategory; source: CategorySource } {
  const desc = params.description ?? ''

  if (/\bMDPAY[A-Z0-9]{6,12}\b/i.test(desc)) {
    return { category: 'payroll', source: 'payroll' }
  }

  if (/\bMDBILL[A-Z0-9]{6,12}\b/i.test(desc)) {
    return { category: 'bills', source: 'bill' }
  }

  const normalizedDesc = normalizeForMatch(desc)

  if (normalizedDesc && params.rules && params.rules.length > 0) {
    const matched = matchRules(normalizedDesc, params.direction, params.rules)
    if (matched) {
      return { category: matched, source: 'rule' }
    }
  }

  if (normalizedDesc) {
    const builtinMatch = matchRules(
      normalizedDesc,
      params.direction,
      BUILTIN_RULES
    )
    if (builtinMatch) {
      return { category: builtinMatch, source: 'auto' }
    }
  }

  if (params.direction === 'in') {
    return { category: 'income', source: 'auto' }
  }

  return { category: 'uncategorized', source: 'auto' }
}

export function getCategoryMeta(category: string | null | undefined): CategoryMeta {
  if (category && category in CATEGORY_META_MAP) {
    return CATEGORY_META_MAP[category as TransactionCategory]
  }
  return CATEGORY_META_MAP.uncategorized
}
