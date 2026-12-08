import { z } from 'zod'

const nonEmptyTrimmed = z.string().trim().min(1)

const finiteNonNegative = z.coerce
  .number()
  .finite()
  .min(0)
  .default(0)

const positiveNumber = (fallback: number) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? fallback : v),
    z.coerce.number().finite().positive()
  )

export const projectInputSchema = z.object({
  name: nonEmptyTrimmed.max(120, 'Project name is too long'),
  rate: finiteNonNegative,
  exchange_rate: positiveNumber(25000),
  pricing_type: z.enum(['hourly', 'fixed']).default('hourly'),
  fixed_price: finiteNonNegative,
  description: z.string().trim().max(1000).default(''),
  status: z.enum(['active', 'completed', 'on_hold']).default('active'),
})

export const memberInputSchema = z.object({
  full_name: nonEmptyTrimmed.max(120, 'Full name is too long'),
  email: z.string().trim().email('Valid email is required'),
  hourly_rate: finiteNonNegative,
  exchange_rate: positiveNumber(25000),
  pricing_type: z.enum(['hourly', 'fixed']).default('hourly'),
  fixed_salary: finiteNonNegative,
  employment_type: z.enum(['full_time', 'part_time', 'contractor']).default('full_time'),
  bank_name: z.string().trim().max(80).optional().transform((v) => v || null),
  bank_number: z.string().trim().max(64).optional().transform((v) => v || null),
  status: z.enum(['active', 'inactive']).default('active'),
  projects: z.array(z.string().uuid()).default([]),
})

export const updateMemberSchema = memberInputSchema.extend({
  email: z.string().trim().email('Valid email is required').optional().or(z.literal('')),
})

export const updateOwnProfileSchema = z.object({
  full_name: nonEmptyTrimmed.max(120, 'Full name is required'),
  bank_name: z.string().trim().max(80).optional().transform((v) => v || null),
  bank_number: z.string().trim().max(64).optional().transform((v) => v || null),
})

export const invoiceItemSchema = z.object({
  name: nonEmptyTrimmed.max(200),
  quantity: z.number().finite().min(0),
  rate: z.number().finite().min(0),
  amount: z.number().finite().min(0),
})

export const saveInvoiceSchema = z.object({
  invoiceNumber: z.number().int().positive(),
  senderName: nonEmptyTrimmed.max(120),
  billTo: nonEmptyTrimmed.max(200),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid invoice date'),
  dateRangeStr: z.string().max(100).default(''),
  items: z.array(invoiceItemSchema).min(1, 'Invoice must have at least one item'),
  subtotal: z.number().finite().min(0),
  taxRate: z.number().finite().min(0).max(100),
  total: z.number().finite().min(0),
  notes: z.string().max(2000).default(''),
})

/** Parse a FormData object using a Zod schema, throwing the first readable error. */
export function parseFormData<T extends z.ZodTypeAny>(
  schema: T,
  formData: FormData,
  arrayFields: string[] = []
): z.infer<T> {
  const raw: Record<string, unknown> = {}
  for (const key of new Set([...formData.keys(), ...arrayFields])) {
    if (arrayFields.includes(key)) {
      raw[key] = formData.getAll(key).map(String).filter(Boolean)
    } else {
      const val = formData.get(key)
      raw[key] = val === null ? undefined : String(val)
    }
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid input')
  }
  return parsed.data
}
