import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/utils/supabase/admin'
import { getParserForApp, getSupportedBankApps } from '@/utils/bankNotifications/parsers/registry'
import {
  BankNotificationDbError,
  processBankNotification,
  UnsupportedBankAppError,
} from '@/utils/bankNotifications/service'

const MAX_BODY_BYTES = 16 * 1024 // 16 KB
const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX_REQUESTS = 60

const rateLimitStore = new Map<string, number[]>()

const bankNotificationSchema = z.object({
  app: z
    .string()
    .trim()
    .min(1, 'app is required')
    .max(64, 'app must be at most 64 characters'),
  notification: z
    .string()
    .trim()
    .min(1, 'notification is required')
    .max(4096, 'notification must be at most 4096 characters'),
  received_at: z
    .string()
    .trim()
    .transform((val) => (val === '' ? undefined : val))
    .refine((val) => val === undefined || !Number.isNaN(Date.parse(val)), {
      message: 'received_at must be a valid ISO timestamp',
    })
    .optional(),
})

function constantTimeTokenMatch(provided: string, expected: string): boolean {
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest()
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest()
  return crypto.timingSafeEqual(providedDigest, expectedDigest)
}

function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0].trim() || 'unknown'
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

function isRateLimited(clientIp: string, now = Date.now()): boolean {
  const windowStart = now - RATE_LIMIT_WINDOW_MS
  const timestamps = (rateLimitStore.get(clientIp) ?? []).filter(
    (ts) => ts > windowStart
  )

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitStore.set(clientIp, timestamps)
    return true
  }

  timestamps.push(now)
  rateLimitStore.set(clientIp, timestamps)
  return false
}

export function resetRateLimitForTests(): void {
  rateLimitStore.clear()
}

export async function POST(req: Request) {
  const secret = process.env.BANK_NOTIFICATION_SECRET
  if (!secret) {
    return NextResponse.json(
      { error: 'Bank notification endpoint is not configured' },
      { status: 500 }
    )
  }

  const token = extractBearerToken(req.headers.get('authorization'))
  if (!token || !constantTimeTokenMatch(token, secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const clientIp = getClientIp(req)
  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': '60' } }
    )
  }

  const contentType = req.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().includes('application/json')) {
    return NextResponse.json(
      { error: 'Content-Type must be application/json' },
      { status: 415 }
    )
  }

  const declaredLength = Number(req.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: 'Payload too large' },
      { status: 413 }
    )
  }

  let rawText: string
  try {
    rawText = await req.text()
  } catch {
    console.warn('Bank notification rejected: unable to read request body')
    return NextResponse.json(
      { error: 'Unable to read request body' },
      { status: 400 }
    )
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
    console.warn('Bank notification rejected: payload too large')
    return NextResponse.json(
      { error: 'Payload too large' },
      { status: 413 }
    )
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch {
    console.warn('Bank notification rejected: invalid JSON', {
      bodyLength: rawText.length,
    })
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  const validation = bankNotificationSchema.safeParse(parsedJson)
  if (!validation.success) {
    const details = validation.error.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }))
    console.warn('Bank notification rejected: validation failed', { details })
    return NextResponse.json(
      {
        error: 'Invalid request payload',
        details,
      },
      { status: 400 }
    )
  }

  const { app, notification, received_at } = validation.data

  if (!getParserForApp(app)) {
    console.warn('Bank notification rejected: unsupported app', { app })
    return NextResponse.json(
      {
        error: 'Unsupported application',
        supported_apps: getSupportedBankApps(),
      },
      { status: 400 }
    )
  }

  const receivedAtIso = received_at
    ? new Date(received_at).toISOString()
    : null

  try {
    const supabase = createAdminClient()
    const result = await processBankNotification(supabase, {
      app,
      notification,
      receivedAt: receivedAtIso,
    })

    return NextResponse.json(
      {
        status: result.status,
        notification_id: result.notificationId,
        transaction_id: result.transactionId,
        duplicate: result.duplicate,
      },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof UnsupportedBankAppError) {
      return NextResponse.json(
        { error: 'Unsupported application' },
        { status: 400 }
      )
    }

    if (error instanceof BankNotificationDbError) {
      console.error('Bank notification persistence failure:', error.message)
      return NextResponse.json(
        { error: 'Failed to persist bank notification' },
        { status: 500 }
      )
    }

    console.error('Unexpected bank notification processing error')
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
