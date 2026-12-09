import { getAuthUser } from '@/utils/getAuthUser'
import { redirect } from 'next/navigation'
import { getFullVaultData } from '../credentials/actions'
import TwoFactorClient from './TwoFactorClient'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: '2FA Vault - MyDay',
  description: 'Zero-knowledge TOTP authenticator vault',
}

export default async function TwoFactorPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const full = await getFullVaultData()

  return (
    <TwoFactorClient
      currentUserId={full.currentUserId}
      initialMeta={full.meta}
      initialEncryptedEntries={full.totpEntries}
      initialCredentialEntries={full.credentialEntries}
      initialProjects={full.projects}
      initialReceivedShares={full.receivedShares}
      initialSentShares={full.sentShares}
      shareableMembers={full.members}
    />
  )
}
