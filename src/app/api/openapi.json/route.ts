import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { getAuthUser } from '@/utils/getAuthUser'
import { getOpenApiSpec } from '@/utils/openapiSpec'

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest()
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest()
  return crypto.timingSafeEqual(a, b)
}

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization') ?? ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  const token = match ? match[1].trim() : null
  const secret =
    process.env.INVOICE_API_SECRET || process.env.BANK_NOTIFICATION_SECRET

  const tokenAuthorized = Boolean(
    token && secret && constantTimeMatch(token, secret)
  )

  if (!tokenAuthorized) {
    const profile = await getAuthUser().catch(() => null)
    if (!profile || profile.role !== 'admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  return NextResponse.json(getOpenApiSpec())
}
