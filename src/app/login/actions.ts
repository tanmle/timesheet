'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'

export async function login(formData: FormData) {
  const supabase = await createClient()

  // type-casting here for simplicity
  const data = {
    email: formData.get('email') as string,
    password: formData.get('password') as string,
  }

  const { data: authData, error } = await supabase.auth.signInWithPassword(data)

  if (error || !authData.user) {
    redirect('/login?message=Could not authenticate user')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('status')
    .eq('id', authData.user.id)
    .single()

  if (profile?.status === 'inactive') {
    await supabase.auth.signOut()
    redirect('/login?message=Your account is inactive. Please contact an admin.')
  }

  revalidatePath('/', 'layout')
  redirect('/')
}

export async function signup(formData: FormData) {
  const supabase = await createClient()

  const data = {
    email: formData.get('email') as string,
    password: formData.get('password') as string,
    options: {
      data: {
        full_name: formData.get('full_name') as string || 'New User',
      }
    }
  }

  const { error } = await supabase.auth.signUp(data)

  if (error) {
    redirect('/login?message=Could not sign up user')
  }

  revalidatePath('/', 'layout')
  redirect('/')
}
