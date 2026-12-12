import { NextResponse } from 'next/server'
import { getAuthUser } from '@/utils/getAuthUser'
import { verifyBearerSecret } from '@/server/auth/apiAuth'
import { getOpenApiSpec } from '@/utils/openapiSpec'

export async function GET(req: Request) {
  const bearer = verifyBearerSecret(req, [
    'INVOICE_API_SECRET',
    'BANK_NOTIFICATION_SECRET',
  ])

  if (!bearer.ok) {
    const profile = await getAuthUser().catch(() => null)
    if (!profile || profile.role !== 'admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  return NextResponse.json(getOpenApiSpec())
}
