import { getAuthUser } from '@/utils/getAuthUser'
import { redirect } from 'next/navigation'
import { getFullVaultData } from './actions'
import CredentialsClient from './CredentialsClient'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Credentials Vault - MyDay',
  description: 'Zero-knowledge password & 2FA credentials manager',
}

export default async function CredentialsPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const data = await getFullVaultData()

  return <CredentialsClient initialData={data} />
}
