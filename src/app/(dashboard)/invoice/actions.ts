'use server'

import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { revalidatePath } from 'next/cache'
import { requireAuth } from '@/utils/auth'
import { saveInvoiceSchema } from '@/utils/validation'

export async function getNextInvoiceNumber(): Promise<number> {
  const supabase = await createClient()

  const { data } = await supabase
    .from('invoices')
    .select('invoice_number')
    .order('invoice_number', { ascending: false })
    .limit(1)

  if (data && data.length > 0) {
    return data[0].invoice_number + 1
  }
  return 1
}

export async function getInvoiceHistory() {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('invoices')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw new Error('Failed to fetch invoices')
  return data || []
}

export async function saveInvoice(invoice: {
  invoiceNumber: number
  senderName: string
  billTo: string
  invoiceDate: string
  dateRangeStr: string
  items: { name: string; quantity: number; rate: number; amount: number }[]
  subtotal: number
  taxRate: number
  total: number
  notes: string
}) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = saveInvoiceSchema.parse(invoice)

  const { error } = await supabase.from('invoices').insert({
    invoice_number: valid.invoiceNumber,
    sender_name: valid.senderName,
    bill_to: valid.billTo,
    invoice_date: valid.invoiceDate,
    date_range_str: valid.dateRangeStr,
    items: valid.items,
    subtotal: valid.subtotal,
    tax_rate: valid.taxRate,
    total: valid.total,
    notes: valid.notes,
    created_by: user.id,
  })

  if (error) {
    console.error('Save invoice error:', error)
    throw new Error('Failed to save invoice')
  }

  revalidatePath('/invoice')
}

export async function deleteInvoice(invoiceId: string) {
  const supabase = await createClient()

  const { error } = await supabase
    .from('invoices')
    .delete()
    .eq('id', invoiceId)

  if (error) throw new Error('Failed to delete invoice')

  revalidatePath('/invoice')
}

export async function toggleInvoicePaid(invoiceId: string, isPaid: boolean) {
  const supabase = await createClient()

  const { error } = await supabase
    .from('invoices')
    .update({ is_paid: isPaid })
    .eq('id', invoiceId)

  if (error) throw new Error('Failed to update invoice status')

  revalidatePath('/invoice')
}

export type TimesheetInvoiceProject = {
  name: string
  totalHours: number
}

/**
 * Aggregate logged timesheet hours per project for a date range (and optional member)
 * so an admin can generate an invoice directly without exporting/uploading Excel.
 */
export async function getTimesheetSummaryForInvoice(params: {
  startDate: string
  endDate: string
  userId?: string
}): Promise<TimesheetInvoiceProject[]> {
  await requireAuth('admin')
  const admin = createAdminClient()

  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(params.endDate)) {
    throw new Error('Invalid date range')
  }

  let query = admin
    .from('time_entries')
    .select('duration_minutes, projects(name)')
    .gte('date', params.startDate)
    .lte('date', params.endDate)

  if (params.userId) {
    query = query.eq('user_id', params.userId)
  }

  const { data, error } = await query
  if (error) {
    console.error('getTimesheetSummaryForInvoice error:', error)
    throw new Error('Failed to load timesheet entries')
  }

  const byProject = new Map<string, number>()
  for (const row of data || []) {
    const project = Array.isArray(row.projects) ? row.projects[0] : row.projects
    const name = (project as { name?: string } | null)?.name || 'General'
    byProject.set(name, (byProject.get(name) || 0) + (row.duration_minutes || 0) / 60)
  }

  return Array.from(byProject.entries())
    .map(([name, hours]) => ({
      name,
      totalHours: Math.round(hours * 100) / 100,
    }))
    .filter((p) => p.totalHours > 0)
    .sort((a, b) => b.totalHours - a.totalHours)
}
