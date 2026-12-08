'use server'

import { createAdminClient } from '@/utils/supabase/admin'
import { revalidatePath } from 'next/cache'
import { requireAuth } from '@/utils/auth'
import { parseFormData, projectInputSchema } from '@/utils/validation'

export async function createProject(formData: FormData) {
  await requireAuth('admin')
  const admin = createAdminClient()

  const input = parseFormData(projectInputSchema, formData)

  const { error } = await admin.from('projects').insert({
    name: input.name,
    rate: input.rate,
    exchange_rate: input.exchange_rate,
    pricing_type: input.pricing_type,
    fixed_price: input.fixed_price,
    description: input.description,
    status: 'active',
  })

  if (error) {
    console.error('Create project error:', error)
    throw new Error('Could not create project')
  }

  revalidatePath('/', 'layout')
}

export async function updateProject(id: string, formData: FormData) {
  await requireAuth('admin')
  const admin = createAdminClient()

  const input = parseFormData(projectInputSchema, formData)

  const { error } = await admin.from('projects').update({
    name: input.name,
    rate: input.rate,
    exchange_rate: input.exchange_rate,
    pricing_type: input.pricing_type,
    fixed_price: input.fixed_price,
    description: input.description,
    status: input.status,
  }).eq('id', id)

  if (error) {
    console.error('Update project error:', error)
    throw new Error('Could not update project')
  }

  revalidatePath('/', 'layout')
}

export async function deleteProject(formData: FormData) {
  await requireAuth('admin')
  const admin = createAdminClient()

  const id = formData.get('id') as string
  if (!id) throw new Error('Missing project id')

  const { error } = await admin.from('projects').delete().eq('id', id)

  if (error) {
    console.error('Delete project error:', error)
    throw new Error('Could not delete project')
  }

  revalidatePath('/', 'layout')
}

export async function toggleProjectStatus(id: string, currentStatus: string) {
  await requireAuth('admin')
  const admin = createAdminClient()
  const newStatus = currentStatus === 'active' ? 'completed' : 'active'
  
  const { error } = await admin
    .from('projects')
    .update({ status: newStatus })
    .eq('id', id)

  if (error) {
    console.error('Toggle project status error:', error)
    throw new Error('Could not toggle status')
  }

  revalidatePath('/', 'layout')
}

