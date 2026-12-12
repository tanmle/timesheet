import type { SupabaseClient } from '@supabase/supabase-js'
import {
  buildAffiliateUrl,
  cleanEcommerceUrl,
  detectAffiliatePlatform,
  extractUrlsFromText,
  resolveAndExtractUrl,
  type AffiliateConfigRecord,
  type AffiliatePlatform,
} from './converter'

export interface ConvertedAffiliateItem {
  id: string
  platform: AffiliatePlatform
  original_url: string
  clean_url: string
  affiliate_url: string
  sub_id: string | null
  product_title: string | null
  product_image: string | null
  warning?: string
  created_at: string
}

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
