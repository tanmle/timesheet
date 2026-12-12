'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAuth } from '@/utils/auth'
import { createAdminClient } from '@/utils/supabase/admin'
import {
  convertAffiliateText,
  type ConvertedAffiliateItem,
} from '@/utils/affiliate/service'
import type {
  AffiliateConfigRecord,
  AffiliatePlatform,
} from '@/utils/affiliate/converter'

export interface PublicAffiliateConfig {
  platform: AffiliatePlatform
  mode: 'direct' | 'template' | 'shopee_api'
  affiliate_id: string | null
  custom_template: string | null
  default_sub_id: string | null
  sub_id_presets: string[]
  api_app_id: string | null
  has_api_secret: boolean
}

const saveConfigSchema = z.object({
  platform: z.enum(['shopee', 'lazada']),
  mode: z.enum(['direct', 'template', 'shopee_api']),
  affiliate_id: z.string().trim().max(80).optional().nullable(),
  custom_template: z.string().trim().max(500).optional().nullable(),
  default_sub_id: z.string().trim().max(64).optional().nullable(),
  sub_id_presets: z.array(z.string().trim().min(1).max(32)).max(15).optional(),
  api_app_id: z.string().trim().max(80).optional().nullable(),
  api_secret: z.string().trim().max(160).optional().nullable(),
})

export async function getAffiliateDashboardData(): Promise<{
  configs: PublicAffiliateConfig[]
  links: ConvertedAffiliateItem[]
}> {
  await requireAuth('admin')
  const admin = createAdminClient()

  const [cfgRes, linksRes] = await Promise.all([
    admin.from('affiliate_configs').select('*').order('platform'),
    admin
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

export async function convertLinksAction(input: {
  text: string
  subId?: string | null
}) {
  // Publicly usable: converts Shopee/Lazada links using server-side admin config
  // without exposing affiliate IDs, templates, or API secrets to callers.
  const text = input.text.trim()
  if (!text) {
    return { ok: false as const, error: 'Please paste a URL or text first' }
  }
  if (text.length > 8000) {
    return { ok: false as const, error: 'Input is too long (max 8000 chars)' }
  }

  const admin = createAdminClient()
  const result = await convertAffiliateText(admin, {
    text,
    subId: input.subId,
  })

  if (result.items.length === 0) {
    return {
      ok: false as const,
      error:
        result.warnings[0] ||
        'No supported Shopee or Lazada links found in text',
    }
  }

  revalidatePath('/aff')
  return {
    ok: true as const,
    convertedText: result.convertedText,
    items: result.items,
    warnings: result.warnings,
  }
}

export async function saveAffiliateConfigAction(
  input: z.input<typeof saveConfigSchema>
) {
  await requireAuth('admin')
  const parsed = saveConfigSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || 'Invalid settings',
    }
  }

  const admin = createAdminClient()
  const data = parsed.data
  const updatePayload: Record<string, unknown> = {
    platform: data.platform,
    mode: data.mode,
    affiliate_id: data.affiliate_id || null,
    custom_template: data.custom_template || null,
    default_sub_id: data.default_sub_id || 'myday',
    api_app_id: data.api_app_id || null,
    updated_at: new Date().toISOString(),
  }

  if (data.sub_id_presets) {
    updatePayload.sub_id_presets = data.sub_id_presets
  }
  if (data.api_secret && data.api_secret.length > 0) {
    updatePayload.api_secret = data.api_secret
  }

  const { error } = await admin
    .from('affiliate_configs')
    .upsert(updatePayload, { onConflict: 'platform' })

  if (error) {
    return { ok: false as const, error: error.message }
  }

  revalidatePath('/aff')
  return { ok: true as const }
}

export async function deleteAffiliateLinkAction(id: string) {
  await requireAuth('admin')
  const admin = createAdminClient()
  const { error } = await admin.from('affiliate_links').delete().eq('id', id)
  if (error) return { ok: false as const, error: error.message }
  revalidatePath('/aff')
  return { ok: true as const }
}
