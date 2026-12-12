import type { SupabaseClient } from '@supabase/supabase-js'
import type { AffiliateConfigRecord, AffiliateMode, AffiliatePlatform } from '@/utils/affiliate/converter'
import {
  buildAffiliateUrl,
  cleanEcommerceUrl,
  detectAffiliatePlatform,
  extractUrlsFromText,
  resolveAndExtractUrl,
} from '@/utils/affiliate/converter'
import type {
  ConvertedAffiliateItem,
  PublicAffiliateConfig,
} from '@/utils/affiliate/types'

export type { ConvertedAffiliateItem, PublicAffiliateConfig }

export async function convertAffiliateText(
  supabase: SupabaseClient,
  params: {
    text: string
    subId?: string | null
    skipResolve?: boolean
  }
): Promise<{
  convertedText: string
  items: ConvertedAffiliateItem[]
  warnings: string[]
}> {
  const urls = extractUrlsFromText(params.text)
  const supportedUrls = urls.filter((u) => detectAffiliatePlatform(u) !== null)

  if (supportedUrls.length === 0) {
    return {
      convertedText: params.text,
      items: [],
      warnings: ['No Shopee or Lazada URLs found in input'],
    }
  }

  const { data: configsData } = await supabase
    .from('affiliate_configs')
    .select('*')

  const configMap = new Map<AffiliatePlatform, AffiliateConfigRecord>()
  for (const row of (configsData ?? []) as AffiliateConfigRecord[]) {
    configMap.set(row.platform, row)
  }

  let convertedText = params.text
  const items: ConvertedAffiliateItem[] = []
  const warnings: string[] = []

  // Deduplicate identical URLs within a single bulk paste
  const uniqueUrls = Array.from(new Set(supportedUrls))

  for (const originalUrl of uniqueUrls) {
    const platform = detectAffiliatePlatform(originalUrl)
    if (!platform) continue

    const resolved = params.skipResolve
      ? { resolvedUrl: originalUrl, title: null, image: null }
      : await resolveAndExtractUrl(originalUrl)

    const resolvedPlatform =
      detectAffiliatePlatform(resolved.resolvedUrl) ?? platform
    const cleanUrl = cleanEcommerceUrl(resolved.resolvedUrl, resolvedPlatform)
    const config = configMap.get(resolvedPlatform)
    const effectiveSubId =
      params.subId?.trim() || config?.default_sub_id?.trim() || 'myday'

    const { affiliateUrl, warning } = await buildAffiliateUrl({
      cleanUrl,
      platform: resolvedPlatform,
      config,
      subId: effectiveSubId,
    })

    if (warning && !warnings.includes(warning)) {
      warnings.push(warning)
    }

    const { data: inserted } = await supabase
      .from('affiliate_links')
      .insert({
        platform: resolvedPlatform,
        original_url: originalUrl,
        clean_url: cleanUrl,
        affiliate_url: affiliateUrl,
        sub_id: effectiveSubId,
        product_title: resolved.title,
        product_image: resolved.image,
      })
      .select('*')
      .single()

    items.push({
      id: inserted?.id ?? crypto.randomUUID(),
      platform: resolvedPlatform,
      original_url: originalUrl,
      clean_url: cleanUrl,
      affiliate_url: affiliateUrl,
      sub_id: effectiveSubId,
      product_title: resolved.title,
      product_image: resolved.image,
      warning,
      created_at: inserted?.created_at ?? new Date().toISOString(),
    })

    convertedText = convertedText.split(originalUrl).join(affiliateUrl)
  }

  return { convertedText, items, warnings }
}

export async function getAffiliateAdminData(supabase: SupabaseClient): Promise<{
  configs: PublicAffiliateConfig[]
  links: ConvertedAffiliateItem[]
}> {
  const [cfgRes, linksRes] = await Promise.all([
    supabase.from('affiliate_configs').select('*').order('platform'),
    supabase
      .from('affiliate_links')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
  ])

  const configs: PublicAffiliateConfig[] = (
    (cfgRes.data ?? []) as AffiliateConfigRecord[]
  ).map((c) => ({
    platform: c.platform,
    mode: c.mode,
    affiliate_id: c.affiliate_id,
    custom_template: c.custom_template,
    default_sub_id: c.default_sub_id,
    sub_id_presets: c.sub_id_presets ?? [
      'facebook',
      'threads',
      'tiktok',
      'zalo',
      'tele',
    ],
    api_app_id: c.api_app_id,
    has_api_secret: Boolean(c.api_secret),
  }))

  return {
    configs,
    links: (linksRes.data ?? []) as ConvertedAffiliateItem[],
  }
}

export async function getPublicAffiliateDefaults(supabase: SupabaseClient) {
  const { data: cfg } = await supabase
    .from('affiliate_configs')
    .select('sub_id_presets, default_sub_id')
    .eq('platform', 'shopee')
    .maybeSingle()

  return {
    presets: (cfg?.sub_id_presets as string[] | undefined) ?? [
      'facebook',
      'threads',
      'tiktok',
      'zalo',
      'tele',
    ],
    defaultSubId: (cfg?.default_sub_id as string | undefined) ?? 'myday',
  }
}

export async function upsertAffiliateConfig(
  supabase: SupabaseClient,
  input: {
    platform: AffiliatePlatform
    mode: AffiliateMode
    affiliate_id?: string | null
    custom_template?: string | null
    default_sub_id?: string | null
    sub_id_presets?: string[]
    api_app_id?: string | null
    api_secret?: string | null
  }
) {
  const updatePayload: Record<string, unknown> = {
    platform: input.platform,
    mode: input.mode,
    affiliate_id: input.affiliate_id || null,
    custom_template: input.custom_template || null,
    default_sub_id: input.default_sub_id || 'myday',
    api_app_id: input.api_app_id || null,
    updated_at: new Date().toISOString(),
  }

  if (input.sub_id_presets) updatePayload.sub_id_presets = input.sub_id_presets
  if (input.api_secret && input.api_secret.length > 0) {
    updatePayload.api_secret = input.api_secret
  }

  const { error } = await supabase
    .from('affiliate_configs')
    .upsert(updatePayload, { onConflict: 'platform' })
  if (error) throw new Error(error.message)
}

export async function removeAffiliateLink(
  supabase: SupabaseClient,
  id: string
) {
  const { error } = await supabase.from('affiliate_links').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
