import { getAuthUser } from '@/utils/getAuthUser'
import { createAdminClient } from '@/utils/supabase/admin'
import { getAffiliateDashboardData } from './actions'
import AffiliateClient from './AffiliateClient'

export const dynamic = 'force-dynamic'

export default async function AffiliatePage() {
  const profile = await getAuthUser().catch(() => null)
  const isAdmin = profile?.role === 'admin'

  if (isAdmin) {
    const { configs, links } = await getAffiliateDashboardData()
    return (
      <AffiliateClient
        isAdmin={true}
        isLoggedIn={true}
        initialConfigs={configs}
        initialLinks={links}
      />
    )
  }

  // Public / non-admin visitor: only load non-sensitive presets & default sub_id
  const admin = createAdminClient()
  const { data: cfg } = await admin
    .from('affiliate_configs')
    .select('sub_id_presets, default_sub_id')
    .eq('platform', 'shopee')
    .maybeSingle()

  return (
    <AffiliateClient
      isAdmin={false}
      isLoggedIn={Boolean(profile)}
      initialConfigs={[]}
      initialLinks={[]}
      publicPresets={
        (cfg?.sub_id_presets as string[] | undefined) ?? [
          'facebook',
          'threads',
          'tiktok',
          'zalo',
          'tele',
        ]
      }
      publicDefaultSubId={(cfg?.default_sub_id as string | undefined) ?? 'myday'}
    />
  )
}
