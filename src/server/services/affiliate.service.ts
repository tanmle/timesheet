import crypto from 'node:crypto'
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

const SHORT_CODE_ALPHABET =
  '23456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'

function generateShortCode(length = 6): string {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i += 1) {
    out += SHORT_CODE_ALPHABET[bytes[i] % SHORT_CODE_ALPHABET.length]
  }
  return out
}

export function buildPublicShortUrl(
  shortCode: string | null | undefined
): string | null {
  if (!shortCode) return null
  const base = (
    process.env.NEXT_PUBLIC_APP_URL || 'https://myday.io.vn'
  ).replace(/\/+$/, '')
  return `${base}/s/${shortCode}`
}

export async function resolveShortLinkAndTrackClick(
  supabase: SupabaseClient,
  code: string,
  meta: { referer?: string | null; userAgent?: string | null }
): Promise<string | null> {
  const cleanCode = code.trim()
  if (!cleanCode) return null

  const { data: link, error } = await supabase
    .from('affiliate_links')
    .select('id, affiliate_url, sub_id, click_count')
    .eq('short_code', cleanCode)
    .maybeSingle()

  if (error || !link?.affiliate_url) return null

  // Best-effort analytics write — never block redirect on tracking failure
  await Promise.allSettled([
    supabase.from('affiliate_clicks').insert({
      link_id: link.id,
      sub_id: link.sub_id ?? null,
      referer: meta.referer ? meta.referer.slice(0, 500) : null,
      user_agent: meta.userAgent ? meta.userAgent.slice(0, 500) : null,
    }),
    supabase
      .from('affiliate_links')
      .update({ click_count: (Number(link.click_count) || 0) + 1 })
      .eq('id', link.id),
  ])

  return String(link.affiliate_url)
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

    const useShortLink = config?.use_short_link !== false
    const shortCode = useShortLink ? generateShortCode(6) : null

    const { data: inserted } = await supabase
      .from('affiliate_links')
      .insert({
        platform: resolvedPlatform,
        original_url: originalUrl,
        clean_url: cleanUrl,
        affiliate_url: affiliateUrl,
        sub_id: effectiveSubId,
        short_code: shortCode,
        product_title: resolved.title,
        product_image: resolved.image,
      })
      .select('*')
      .single()

    const savedShortCode =
      (inserted?.short_code as string | null | undefined) ?? shortCode
    const shortUrl = useShortLink ? buildPublicShortUrl(savedShortCode) : null
    const preferredUrl = shortUrl || affiliateUrl

    items.push({
      id: inserted?.id ?? crypto.randomUUID(),
      platform: resolvedPlatform,
      original_url: originalUrl,
      clean_url: cleanUrl,
      affiliate_url: affiliateUrl,
      sub_id: effectiveSubId,
      short_code: savedShortCode,
      short_url: shortUrl,
      click_count: Number(inserted?.click_count ?? 0),
      product_title: resolved.title,
      product_image: resolved.image,
      warning,
      created_at: inserted?.created_at ?? new Date().toISOString(),
    })

    convertedText = convertedText.split(originalUrl).join(preferredUrl)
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
    use_short_link: c.use_short_link !== false,
  }))

  return {
    configs,
    links: (linksRes.data ?? []).map((row) => ({
      ...(row as ConvertedAffiliateItem),
      short_url: buildPublicShortUrl(
        (row as { short_code?: string | null }).short_code
      ),
      click_count: Number((row as { click_count?: number }).click_count ?? 0),
    })),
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
    use_short_link?: boolean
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

  if (typeof input.use_short_link === 'boolean') {
    updatePayload.use_short_link = input.use_short_link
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
