import crypto from 'node:crypto'

export type AffiliatePlatform = 'shopee' | 'lazada'
export type AffiliateMode = 'direct' | 'template' | 'shopee_api'

export interface AffiliateConfigRecord {
  platform: AffiliatePlatform
  mode: AffiliateMode
  affiliate_id: string | null
  custom_template: string | null
  default_sub_id: string | null
  sub_id_presets: string[]
  api_app_id: string | null
  api_secret: string | null
  use_short_link?: boolean
}

const SHOPEE_HOSTS = new Set([
  'shopee.vn',
  'www.shopee.vn',
  'vn.shp.ee',
  's.shopee.vn',
  'shp.ee',
  'shope.ee',
])

const LAZADA_HOSTS = new Set([
  'lazada.vn',
  'www.lazada.vn',
  's.lazada.vn',
  'c.lazada.vn',
  'lzd.co',
  'www.lzd.co',
])

const TRACKING_QUERY_PARAMS = new Set([
  'sp_atk',
  'xptdk',
  'scm',
  'scm_id',
  'scm-url',
  'pvid',
  'clicktrackinfo',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'af_siteid',
  'pid',
  'c',
  'is_retargeting',
  'gclid',
  'fbclid',
  'uls_trackid',
  'mmp_pid',
  'dsource',
  'exlaz',
  'laz_share_info',
  'laz_token',
  'traffic_source',
  'aff_sub',
  'aff_sub2',
  'aff_sub3',
  'aff_sub4',
  'sub_id',
  'sub_id1',
  'sub_id2',
])

export function detectAffiliatePlatform(
  rawUrl: string
): AffiliatePlatform | null {
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    const host = u.hostname.toLowerCase()
    if (SHOPEE_HOSTS.has(host) || host.endsWith('.shopee.vn')) {
      return 'shopee'
    }
    if (LAZADA_HOSTS.has(host) || host.endsWith('.lazada.vn')) {
      return 'lazada'
    }
    return null
  } catch {
    return null
  }
}

export function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'`]+/gi) ?? []
  return matches.map((m) => m.replace(/[),.;!?]+$/, ''))
}

export function cleanEcommerceUrl(
  rawUrl: string,
  platform: AffiliatePlatform
): string {
  const u = new URL(rawUrl)
  u.hash = ''

  const keysToDelete: string[] = []
  u.searchParams.forEach((_, key) => {
    const lower = key.toLowerCase()
    if (
      TRACKING_QUERY_PARAMS.has(lower) ||
      lower.startsWith('utm_') ||
      lower.startsWith('aff_')
    ) {
      keysToDelete.push(key)
    }
  })

  for (const k of keysToDelete) {
    u.searchParams.delete(k)
  }

  // Shopee product URLs: /Product-Name-i.123.456?extra=... -> canonical short /product/123/456
  if (platform === 'shopee') {
    const productMatch = u.pathname.match(/-i\.(\d+)\.(\d+)$/i)
    if (productMatch) {
      u.pathname = `/product/${productMatch[1]}/${productMatch[2]}`
      u.search = ''
    } else if (/^\/product\/\d+\/\d+$/i.test(u.pathname)) {
      u.search = ''
    }
  }

  return u.toString()
}

export async function resolveAndExtractUrl(rawUrl: string): Promise<{
  resolvedUrl: string
  title: string | null
  image: string | null
}> {
  const platform = detectAffiliatePlatform(rawUrl)
  if (!platform) {
    return { resolvedUrl: rawUrl, title: null, image: null }
  }

  let currentUrl = rawUrl
  for (let hop = 0; hop < 6; hop += 1) {
    if (!detectAffiliatePlatform(currentUrl)) break
    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'user-agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        },
        signal: AbortSignal.timeout(3500),
      })

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location')
        if (!location) break
        const nextUrl = new URL(location, currentUrl).toString()
        if (!detectAffiliatePlatform(nextUrl)) break
        currentUrl = nextUrl
        continue
      }

      // Final 200 page — best-effort OG metadata extraction
      const contentType = res.headers.get('content-type') ?? ''
      if (res.ok && contentType.includes('text/html')) {
        const html = (await res.text()).slice(0, 60_000)
        const titleMatch = html.match(
          /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
        )
        const imageMatch = html.match(
          /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
        )
        return {
          resolvedUrl: currentUrl,
          title: titleMatch?.[1]?.trim() || null,
          image: imageMatch?.[1]?.trim() || null,
        }
      }
      break
    } catch {
      break
    }
  }

  return { resolvedUrl: currentUrl, title: null, image: null }
}

export function applyAffiliateTemplate(
  template: string,
  cleanUrl: string,
  subId: string
): string {
  return template
    .replace(/\{\{encoded_url\}\}/g, encodeURIComponent(cleanUrl))
    .replace(/\{\{url\}\}/g, cleanUrl)
    .replace(/\{\{sub_id\}\}/g, encodeURIComponent(subId))
}

async function generateShopeeApiShortLink(params: {
  cleanUrl: string
  subId: string
  appId: string
  secret: string
}): Promise<string | null> {
  try {
    const timestamp = Math.floor(Date.now() / 1000)
    const subIds = params.subId ? [params.subId] : []
    const payloadObj = {
      query: `mutation { generateShortLink(input: { originUrl: ${JSON.stringify(params.cleanUrl)}, subIds: ${JSON.stringify(subIds)} }) { shortLink } }`,
    }
    const payload = JSON.stringify(payloadObj)
    const factor = `${params.appId}${timestamp}${payload}${params.secret}`
    const signature = crypto
      .createHash('sha256')
      .update(factor, 'utf8')
      .digest('hex')

    const res = await fetch('https://open-api.affiliate.shopee.vn/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `SHA256 Credential=${params.appId}, Timestamp=${timestamp}, Signature=${signature}`,
      },
      body: payload,
      signal: AbortSignal.timeout(5000),
    })

    if (!res.ok) return null
    const json = await res.json()
    const shortLink = json?.data?.generateShortLink?.shortLink
    return typeof shortLink === 'string' && shortLink.length > 0
      ? shortLink
      : null
  } catch {
    return null
  }
}

export async function buildAffiliateUrl(params: {
  cleanUrl: string
  platform: AffiliatePlatform
  config: AffiliateConfigRecord | null | undefined
  subId?: string | null
}): Promise<{ affiliateUrl: string; warning?: string }> {
  const effectiveSubId =
    params.subId?.trim() || params.config?.default_sub_id?.trim() || 'myday'

  if (params.platform === 'shopee') {
    if (
      params.config?.mode === 'shopee_api' &&
      params.config.api_app_id &&
      params.config.api_secret
    ) {
      const apiLink = await generateShopeeApiShortLink({
        cleanUrl: params.cleanUrl,
        subId: effectiveSubId,
        appId: params.config.api_app_id,
        secret: params.config.api_secret,
      })
      if (apiLink) return { affiliateUrl: apiLink }
    }

    if (
      params.config?.mode === 'template' &&
      params.config.custom_template?.trim()
    ) {
      return {
        affiliateUrl: applyAffiliateTemplate(
          params.config.custom_template.trim(),
          params.cleanUrl,
          effectiveSubId
        ),
      }
    }

    if (params.config?.affiliate_id?.trim()) {
      const u = new URL('https://s.shopee.vn/an_redir')
      u.searchParams.set('origin_link', params.cleanUrl)
      u.searchParams.set('affiliate_id', params.config.affiliate_id.trim())
      if (effectiveSubId) {
        u.searchParams.set('sub_id', effectiveSubId)
      }
      return { affiliateUrl: u.toString() }
    }

    return {
      affiliateUrl: params.cleanUrl,
      warning: 'Shopee Affiliate ID/Template not configured yet',
    }
  }

  // Lazada
  if (params.config?.custom_template?.trim()) {
    return {
      affiliateUrl: applyAffiliateTemplate(
        params.config.custom_template.trim(),
        params.cleanUrl,
        effectiveSubId
      ),
    }
  }

  return {
    affiliateUrl: params.cleanUrl,
    warning: 'Lazada Affiliate Template not configured yet',
  }
}
