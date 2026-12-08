'use server'

import { createAdminClient } from '@/utils/supabase/admin'
import { revalidatePath, revalidateTag } from 'next/cache'
import { requireAuth } from '@/utils/auth'
import { memberInputSchema, parseFormData, updateMemberSchema } from '@/utils/validation'
import crypto from 'crypto'

function generateSecurePassword(): string {
  return crypto.randomBytes(32).toString('base64url')
}

export async function createMember(formData: FormData) {
  await requireAuth('admin')
  const admin = createAdminClient()

  const input = parseFormData(memberInputSchema, formData, ['projects'])

  // Create Auth user with a secure random password (user will reset via invite email)
  const randomPassword = generateSecurePassword()
  const { data: newUser, error: createError } = await admin.auth.admin.createUser({
    email: input.email,
    password: randomPassword,
    email_confirm: true,
    user_metadata: {
      full_name: input.full_name,
    },
  })

  if (createError) {
    console.error('Create user auth error:', createError)
    throw new Error(createError.message || 'Could not create auth user')
  }

  if (newUser?.user?.id) {
    const { error: profileError } = await admin.from('profiles').upsert({
      id: newUser.user.id,
      full_name: input.full_name,
      email: input.email,
      hourly_rate: input.hourly_rate,
      exchange_rate: input.exchange_rate,
      pricing_type: input.pricing_type,
      fixed_salary: input.fixed_salary,
      employment_type: input.employment_type,
      bank_name: input.bank_name,
      bank_number: input.bank_number,
      status: 'active',
      projects: input.projects,
    })

    if (profileError) {
       console.error('Update profile error:', profileError)
       throw new Error('Could not update user profile')
    }

    // Send password-setup email via Supabase SMTP; fall back to a copyable link if SMTP fails.
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '')
    const redirectTo = `${appUrl}/auth/callback?type=recovery`

    const { error: emailError } = await admin.auth.resetPasswordForEmail(input.email, {
      redirectTo,
    })

    let fallbackInviteLink: string | null = null
    if (emailError) {
      console.error('Invite email error (falling back to manual link):', emailError)
      const { data: linkData } = await admin.auth.admin.generateLink({
        type: 'recovery',
        email: input.email,
        options: { redirectTo },
      })
      fallbackInviteLink = linkData?.properties?.action_link || null
    }

    revalidateTag('profiles', 'max')
    revalidatePath('/team', 'layout')
    return { inviteLink: fallbackInviteLink, emailSent: !emailError }
  }

  revalidateTag('profiles', 'max')
  revalidatePath('/team', 'layout')
  return { inviteLink: null, emailSent: false }
}

/** Generate a fresh password-reset / invite link for an existing member (no SMTP required). */
export async function generateMemberInviteLink(email: string): Promise<{ inviteLink: string }> {
  await requireAuth('admin')
  const admin = createAdminClient()

  const trimmed = email.trim()
  if (!trimmed) throw new Error('Member has no email address')

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '')
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'recovery',
    email: trimmed,
    options: {
      redirectTo: `${appUrl}/auth/callback?type=recovery`,
    },
  })

  if (error || !data?.properties?.action_link) {
    throw new Error(error?.message || 'Could not generate reset link')
  }

  return { inviteLink: data.properties.action_link }
}

export async function updateMember(id: string, formData: FormData) {
  await requireAuth('admin')
  const admin = createAdminClient()

  const input = parseFormData(updateMemberSchema, formData, ['projects'])

  // Update profile
  const { error: updateError } = await admin.from('profiles').update({
    full_name: input.full_name,
    email: input.email || undefined,
    hourly_rate: input.hourly_rate,
    exchange_rate: input.exchange_rate,
    pricing_type: input.pricing_type,
    fixed_salary: input.fixed_salary,
    employment_type: input.employment_type,
    bank_name: input.bank_name,
    bank_number: input.bank_number,
    status: input.status,
    projects: input.projects,
  }).eq('id', id)

  if (updateError) {
     console.error('Update profile error:', updateError)
     throw new Error('Could not update user profile')
  }

  // Update auth details (email, full_name metadata) if changed
  if (input.email) {
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(id, {
      email: input.email,
      user_metadata: {
        full_name: input.full_name,
      },
    })
    
    if (authUpdateError) {
       console.error('Update auth error:', authUpdateError)
    }
  }

  revalidateTag('profiles', 'max')
  revalidatePath('/team', 'layout')
}

export async function deleteMember(formData: FormData) {
  await requireAuth('admin')
  const admin = createAdminClient()

  const id = formData.get('id') as string
  if (!id) throw new Error('Missing user id')

  // Only delete from auth.users. The cascade should handle profiles if set up, 
  // or we can explicitly delete from profiles first, then auth.users.
  await admin.from('profiles').delete().eq('id', id)
  
  const { error } = await admin.auth.admin.deleteUser(id)

  if (error) {
    console.error('Delete user auth error:', error)
    throw new Error('Could not delete user account')
  }

  revalidateTag('profiles', { expire: 0 })
  revalidatePath('/team', 'layout')
}

export async function toggleUserStatus(id: string, currentStatus: string) {
  await requireAuth('admin')
  const admin = createAdminClient()

  const newStatus = currentStatus === 'active' ? 'inactive' : 'active'
  const { error } = await admin.from('profiles').update({ status: newStatus }).eq('id', id)

  if (error) {
    throw new Error('Could not update user status')
  }

  // Also ban/unban in Supabase Auth so inactive users cannot obtain new tokens or log in.
  const { error: banError } = await admin.auth.admin.updateUserById(id, {
    ban_duration: newStatus === 'inactive' ? '876000h' : 'none',
  })
  if (banError) {
    console.error('Auth ban toggle error:', banError)
  }

  revalidateTag('profiles', { expire: 0 })
  revalidatePath('/team', 'layout')
}

