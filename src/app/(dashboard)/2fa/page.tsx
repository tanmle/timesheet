import { getAuthUser } from '@/utils/getAuthUser'
import { redirect } from 'next/navigation'
import { getVaultData } from './actions'
import TwoFactorClient from './TwoFactorClient'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: '2FA Vault - MyDay',
  description: 'Zero-knowledge TOTP authenticator vault',
}

export default async function TwoFactorPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const { meta, entries, projects } = await getVaultData()

  return (
    <TwoFactorClient
      initialMeta={meta}
      initialEncryptedEntries={entries}
      initialProjects={projects}
    />
  )
}
