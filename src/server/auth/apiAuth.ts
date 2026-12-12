import crypto from 'node:crypto'
import { NextResponse } from 'next/server'

export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

export function constantTimeTokenMatch(
  provided: string,
  expected: string
): boolean {
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest()
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest()
  return crypto.timingSafeEqual(a, b)
}

export function resolveConfiguredSecret(
  envKeys: readonly string[]
): string | null {
  for (const key of envKeys) {
    const val = process.env[key]?.trim()
    if (val) return val
  }
  return null
}

export type BearerAuthResult =
  | { ok: true }
  | { ok: false; response: NextResponse }

/**
 * Verifies Authorization: Bearer <token> against the first configured env var in `envKeys`.
 * Fails closed with 500 if none of the env vars are set, and 401 on missing/invalid token.
 */
export function verifyBearerSecret(
  req: Request,
  envKeys: readonly string[],
  unconfiguredMessage = 'Endpoint secret is not configured'
): BearerAuthResult {
  const secret = resolveConfiguredSecret(envKeys)
  if (!secret) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: unconfiguredMessage },
        { status: 500 }
      ),
    }
  }

  const token = extractBearerToken(req.headers.get('authorization'))
  if (!token || !constantTimeTokenMatch(token, secret)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }

  return { ok: true }
}
