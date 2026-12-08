'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { parseFormData, updateOwnProfileSchema } from '@/utils/validation'

export async function updateOwnProfile(formData: FormData) {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new Error('Not authenticated')
  }

  const input = parseFormData(updateOwnProfileSchema, formData)

  // Only update user-editable fields; compensation, role, and project assignments remain admin-only.
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: input.full_name,
      bank_name: input.bank_name,
      bank_number: input.bank_number,
    })
    .eq('id', user.id)

  if (error) {
    console.error('Update own profile error:', error)
    throw new Error('Failed to update profile')
  }

  revalidateTag('profiles', 'max')
  revalidatePath('/', 'layout')
  return { success: true }
}
