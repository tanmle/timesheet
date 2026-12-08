import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'

export type UserProfile = {
  id: string
  email?: string
  full_name?: string
  role: string
  projects?: string[]
  hourly_rate?: number
  exchange_rate?: number
  pricing_type?: string
  fixed_salary?: number
  employment_type?: string
}

const getCachedProfile = unstable_cache(
  async (userId: string) => {
    const admin = createAdminClient()
    const { data } = await admin
      .from('profiles')
      .select('full_name, role, status, projects, hourly_rate, exchange_rate, pricing_type, fixed_salary, employment_type')
      .eq('id', userId)
      .single()
    return data
  },
  ['user-profile-by-id'],
  { revalidate: 60, tags: ['profiles'] }
)

/**
 * Cached auth + profile fetch.
 * Verifies the JWT via `getClaims()` (local verification when asymmetric, avoiding a
 * redundant GoTrue round-trip) and caches the profile row across navigations.
 */
export const getAuthUser = cache(async (): Promise<UserProfile | null> => {
  const supabase = await createClient()

  const { data: claimsData, error } = await supabase.auth.getClaims()
  const claims = claimsData?.claims
  if (error || !claims?.sub) return null

  const profile = await getCachedProfile(claims.sub)
  if (profile?.status === 'inactive') return null

  return {
    id: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : undefined,
    full_name: profile?.full_name ?? undefined,
    role: profile?.role || 'user',
    projects: profile?.projects ?? undefined,
    hourly_rate: profile?.hourly_rate ?? undefined,
    exchange_rate: profile?.exchange_rate ?? undefined,
    pricing_type: profile?.pricing_type ?? undefined,
    fixed_salary: profile?.fixed_salary ?? undefined,
    employment_type: profile?.employment_type ?? undefined,
  }
})
