'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAuth } from '@/utils/auth'
import { createAdminClient } from '@/utils/supabase/admin'
import {
  convertAffiliateText,
  getAffiliateAdminData,
  removeAffiliateLink,
  upsertAffiliateConfig,
  type PublicAffiliateConfig,
} from '@/server/services/affiliate.service'

export type { PublicAffiliateConfig }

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

export async function getAffiliateDashboardData() {
  await requireAuth('admin')
  return getAffiliateAdminData(createAdminClient())
}

export async function convertLinksAction(input: {
  text: string
  subId?: string | null
}) {
  const text = input.text.trim()
  if (!text) {
    return { ok: false as const, error: 'Please paste a URL or text first' }
  }
  if (text.length > 8000) {
    return { ok: false as const, error: 'Input is too long (max 8000 chars)' }
  }

  const result = await convertAffiliateText(createAdminClient(), {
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

  try {
    await upsertAffiliateConfig(createAdminClient(), parsed.data)
    revalidatePath('/aff')
    return { ok: true as const }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to save settings',
    }
  }
}

export async function deleteAffiliateLinkAction(id: string) {
  await requireAuth('admin')
  try {
    await removeAffiliateLink(createAdminClient(), id)
    revalidatePath('/aff')
    return { ok: true as const }
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to delete link',
    }
  }
}
