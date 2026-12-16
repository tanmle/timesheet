import { redirect } from 'next/navigation'
import { getAuthUser } from '@/utils/getAuthUser'
import { getOpenApiSpec } from '@/utils/openapiSpec'
import ApiDocsClient from './ApiDocsClient'

export const dynamic = 'force-dynamic'

export default async function ApiDocsPage() {
  const profile = await getAuthUser()
  if (!profile) return null
  if (profile.role !== 'admin') {
    redirect('/')
  }

  const spec = getOpenApiSpec()

  return <ApiDocsClient spec={spec} />
}
