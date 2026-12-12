'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAuth } from '@/utils/auth'
import { createAdminClient } from '@/utils/supabase/admin'
import {
  cancelUnpaidBill,
  cloneBillForNextMonth,
  createBillRecord,
  deletePayeeRecord,
  listBillsAndPayees,
  markBillPaid,
  setPayeeFavorite,
  upsertPayeeRecord,
} from '@/server/services/bills.service'
import type { PayeeCategory } from './types'

const payeeSchema = z.object({
  id: z.string().uuid().optional(),
  alias: z.string().trim().min(1, 'Alias is required').max(80),
  account_name: z.string().trim().max(120).optional().nullable(),
  bank_code: z.string().trim().min(1, 'Bank is required').max(20),
  bank_name: z.string().trim().min(1, 'Bank name is required').max(120),
  account_number: z.string().trim().min(1, 'Account number is required').max(40),
  category: z.enum(['rent', 'utilities', 'vendor', 'personal', 'other']),
  default_note: z.string().trim().max(120).optional().nullable(),
  is_favorite: z.boolean().optional(),
})

const createBillSchema = z.object({
  payee_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1, 'Bill title is required').max(120),
  amount: z.number().finite().positive('Amount must be positive'),
  bank_code: z.string().trim().min(1, 'Bank is required').max(20),
  bank_name: z.string().trim().min(1, 'Bank name is required').max(120),
  account_number: z.string().trim().min(1, 'Account number is required').max(40),
  account_name: z.string().trim().max(120).optional().nullable(),
  transfer_note: z.string().trim().max(120).optional().default(''),
  due_date: z.string().trim().optional().nullable(),
  is_recurring: z.boolean().optional().default(false),
  save_payee: z.boolean().optional().default(false),
  payee_alias: z.string().trim().max(80).optional(),
  payee_category: z
    .enum(['rent', 'utilities', 'vendor', 'personal', 'other'])
    .optional()
    .default('other'),
})

export async function getBillsDashboardData() {
  await requireAuth('admin')
  return listBillsAndPayees(createAdminClient())
}

export async function savePayee(input: {
  id?: string
  alias: string
  account_name?: string | null
  bank_code: string
  bank_name: string
  account_number: string
  category: PayeeCategory
  default_note?: string | null
  is_favorite?: boolean
}) {
  await requireAuth('admin')
  const parsed = payeeSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || 'Invalid payee data',
    }
  }

  try {
    const payee = await upsertPayeeRecord(createAdminClient(), parsed.data)
    revalidatePath('/bills')
    return { ok: true as const, payee }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to save payee',
    }
  }
}

export async function togglePayeeFavorite(id: string, isFavorite: boolean) {
  await requireAuth('admin')
  try {
    await setPayeeFavorite(createAdminClient(), id, isFavorite)
    revalidatePath('/bills')
    return { ok: true as const }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to update payee',
    }
  }
}

export async function deletePayee(id: string) {
  await requireAuth('admin')
  try {
    await deletePayeeRecord(createAdminClient(), id)
    revalidatePath('/bills')
    return { ok: true as const }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to delete payee',
    }
  }
}

export async function createBill(input: z.input<typeof createBillSchema>) {
  await requireAuth('admin')
  const parsed = createBillSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || 'Invalid bill data',
    }
  }

  try {
    const bill = await createBillRecord(createAdminClient(), parsed.data)
    revalidatePath('/bills')
    return { ok: true as const, bill }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to create bill',
    }
  }
}

export async function markBillPaidManually(billId: string) {
  await requireAuth('admin')
  try {
    await markBillPaid(createAdminClient(), billId)
    revalidatePath('/bills')
    return { ok: true as const }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to mark bill paid',
    }
  }
}

export async function cancelBill(billId: string) {
  await requireAuth('admin')
  try {
    await cancelUnpaidBill(createAdminClient(), billId)
    revalidatePath('/bills')
    return { ok: true as const }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to cancel bill',
    }
  }
}

export async function duplicateBillNextMonth(billId: string) {
  await requireAuth('admin')
  try {
    const bill = await cloneBillForNextMonth(createAdminClient(), billId)
    revalidatePath('/bills')
    return { ok: true as const, bill }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to clone bill',
    }
  }
}
