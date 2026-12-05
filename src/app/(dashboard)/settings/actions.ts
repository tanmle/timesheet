'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'

export async function updateOwnProfile(formData: FormData) {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new Error('Not authenticated')
  }

  const fullName = (formData.get('full_name') as string | null)?.trim() || ''
  const bankName = (formData.get('bank_name') as string | null)?.trim() || null
  const bankNumber = (formData.get('bank_number') as string | null)?.trim() || null

  if (!fullName) {
    throw new Error('Full name is required')
  }

  // Only update user-editable fields; compensation, role, and project assignments remain admin-only.
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: fullName,
      bank_name: bankName,
      bank_number: bankNumber,
    })
    .eq('id', user.id)

  if (error) {
    console.error('Update own profile error:', error)
    throw new Error('Failed to update profile')
  }

  revalidatePath('/', 'layout')
  return { success: true }
}
