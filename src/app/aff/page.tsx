import { getAuthUser } from '@/utils/getAuthUser'
import { createAdminClient } from '@/utils/supabase/admin'
import { getPublicAffiliateDefaults } from '@/server/services/affiliate.service'
import { getAffiliateDashboardData } from './actions'
import AffiliateClient from './AffiliateClient'

export const dynamic = 'force-dynamic'

export default async function AffiliatePage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>
}) {
  const params = await searchParams
  const initialUrl = typeof params.url === 'string' ? params.url.trim() : ''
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
        initialUrl={initialUrl}
      />
    )
  }

  const { presets, defaultSubId } = await getPublicAffiliateDefaults(
    createAdminClient()
  )

  return (
    <AffiliateClient
      isAdmin={false}
      isLoggedIn={Boolean(profile)}
      initialConfigs={[]}
      initialLinks={[]}
      publicPresets={presets}
      publicDefaultSubId={defaultSubId}
      initialUrl={initialUrl}
    />
  )
}
