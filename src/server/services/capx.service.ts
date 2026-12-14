import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  constantTimeTokenMatch,
  extractBearerToken,
  resolveConfiguredSecret,
} from '@/server/auth/apiAuth'

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

export function generateShortCode(length = 7): string {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i++) {
    out += BASE62[bytes[i] % BASE62.length]
  }
  return out
}

export function resolvePublicOrigin(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  const url = new URL(req.url)
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    return url.origin
  }
  return 'https://www.myday.io.vn'
}

export function buildScreenshotUrls(shortCode: string, origin: string) {
  const cleanOrigin = origin.replace(/\/+$/, '')
  return {
    short_code: shortCode,
    share_url: `${cleanOrigin}/c/${shortCode}`,
    raw_url: `${cleanOrigin}/c/${shortCode}/raw`,
  }
}

export type CapxAuthResult =
  | { ok: true; userId: string | null }
  | { ok: false; response: NextResponse }

/**
 * Authenticates CapX desktop client using either `CAPX_API_SECRET`
 * or a valid Supabase user JWT access token.
 */
export async function verifyCapxAuth(
  req: Request,
  supabaseAdmin: SupabaseClient
): Promise<CapxAuthResult> {
  const token = extractBearerToken(req.headers.get('authorization'))
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Missing Bearer token' }, { status: 401 }),
    }
  }

  const secret = resolveConfiguredSecret(['CAPX_API_SECRET'])
  if (secret && constantTimeTokenMatch(token, secret)) {
    return { ok: true, userId: null }
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (!error && data.user) {
    return { ok: true, userId: data.user.id }
  }

  return {
    ok: false,
    response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
  }
}

/**
 * Authenticates either CapX desktop (`Authorization: Bearer ...`)
 * or a logged-in web dashboard user via Supabase session cookies.
 */
export async function resolveCapxActor(
  req: Request,
  supabaseAdmin: SupabaseClient
): Promise<CapxAuthResult> {
  if (req.headers.get('authorization')) {
    return verifyCapxAuth(req, supabaseAdmin)
  }

  const { createClient } = await import('@/utils/supabase/server')
  const sessionClient = await createClient()
  const {
    data: { user },
    error,
  } = await sessionClient.auth.getUser()

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }
  return { ok: true, userId: user.id }
}
