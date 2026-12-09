import type { EncryptedTotpRecord, VaultMetaRecord } from '@/app/(dashboard)/2fa/actions'
import type { EncryptedCredentialRecord, VaultShareRecord } from '@/app/(dashboard)/credentials/actions'
import type { UnlockedCredentialEntry, UnlockedTotpEntry } from '@/components/VaultContext'
import {
  decryptVaultText,
  deriveEcdhSharedKey,
  encryptVaultText,
  generateIdentityKeyPair,
  VAULT_VERIFIER_PLAINTEXT,
} from '@/utils/vaultCrypto'

export async function decryptVaultBundle(
  key: CryptoKey,
  targetMeta: VaultMetaRecord,
  totpEntries: EncryptedTotpRecord[],
  credentialEntries: EncryptedCredentialRecord[],
  receivedShares: VaultShareRecord[],
  onMissingIdentity?: (keys: {
    publicKey: string
    encryptedPrivateKey: string
    privateKeyIv: string
  }) => Promise<void>
): Promise<{
  decryptedTotps: UnlockedTotpEntry[]
  decryptedCreds: UnlockedCredentialEntry[]
  sharedTotps: UnlockedTotpEntry[]
  sharedCreds: UnlockedCredentialEntry[]
  identityPublicKey: string | null
  identityPrivateKey: string | null
}> {
  const plain = await decryptVaultText(key, targetMeta.verifier_ciphertext, targetMeta.verifier_iv)
  if (plain !== VAULT_VERIFIER_PLAINTEXT) {
    throw new Error('Invalid passphrase')
  }

  let pubKey = targetMeta.public_key || null
  let privKey: string | null = null
  if (pubKey && targetMeta.encrypted_private_key && targetMeta.private_key_iv) {
    privKey = await decryptVaultText(key, targetMeta.encrypted_private_key, targetMeta.private_key_iv)
  } else if (onMissingIdentity) {
    const pair = await generateIdentityKeyPair()
    const encPriv = await encryptVaultText(key, pair.privateKeyPkcs8B64)
    await onMissingIdentity({
      publicKey: pair.publicKeySpkiB64,
      encryptedPrivateKey: encPriv.ciphertext,
      privateKeyIv: encPriv.iv,
    })
    pubKey = pair.publicKeySpkiB64
    privKey = pair.privateKeyPkcs8B64
  }

  const [decryptedTotps, decryptedCreds] = await Promise.all([
    Promise.all(
      totpEntries.map(async (row): Promise<UnlockedTotpEntry> => {
        try {
          return {
            id: row.id,
            title: row.title || '',
            issuer: row.issuer,
            accountLabel: row.account_label,
            category: row.category,
            secret: await decryptVaultText(key, row.ciphertext, row.iv),
            digits: row.digits,
            period: row.period,
            algorithm: row.algorithm,
            isPinned: row.is_pinned,
          }
        } catch {
          return {
            id: row.id,
            title: row.title || '',
            issuer: row.issuer,
            accountLabel: row.account_label,
            category: row.category,
            secret: '',
            digits: row.digits,
            period: row.period,
            algorithm: row.algorithm,
            isPinned: row.is_pinned,
            decryptError: true,
          }
        }
      })
    ),
    Promise.all(
      credentialEntries.map(async (row): Promise<UnlockedCredentialEntry> => {
        try {
          const raw = JSON.parse(await decryptVaultText(key, row.ciphertext, row.iv)) as {
            username?: string
            password?: string
            notes?: string
          }
          return {
            id: row.id,
            title: row.title,
            url: row.url,
            category: row.category,
            username: raw.username || '',
            password: raw.password || '',
            notes: raw.notes || '',
            totpEntryId: row.totp_entry_id,
            isPinned: row.is_pinned,
          }
        } catch {
          return {
            id: row.id,
            title: row.title,
            url: row.url,
            category: row.category,
            username: '',
            password: '',
            notes: '',
            totpEntryId: row.totp_entry_id,
            isPinned: row.is_pinned,
            decryptError: true,
          }
        }
      })
    ),
  ])

  const sharedCreds: UnlockedCredentialEntry[] = []
  const sharedTotps: UnlockedTotpEntry[] = []
  if (privKey) {
    for (const share of receivedShares) {
      try {
        const sk = await deriveEcdhSharedKey(privKey, share.sender_public_key)
        const json = JSON.parse(await decryptVaultText(sk, share.ciphertext, share.iv))
        if (share.item_type === 'credential') {
          sharedCreds.push({
            id: `share-${share.id}`,
            title: share.title,
            url: share.url,
            category: 'Shared',
            username: json.username || '',
            password: json.password || '',
            notes: json.notes || '',
            totpEntryId: null,
            isPinned: false,
            sharedTotp: json.totp,
            sharedBy: share.owner_name || 'Teammate',
            shareOwnerId: share.owner_id,
            shareExpiresAt: share.expires_at,
          })
        } else {
          sharedTotps.push({
            id: `share-${share.id}`,
            title: share.title,
            issuer: share.issuer || share.title,
            accountLabel: `Shared by ${share.owner_name || 'Teammate'}`,
            category: 'Shared',
            secret: json.secret,
            digits: json.digits || 6,
            period: json.period || 30,
            algorithm: json.algorithm || 'SHA1',
            isPinned: false,
            sharedBy: share.owner_name || 'Teammate',
            shareOwnerId: share.owner_id,
            shareExpiresAt: share.expires_at,
          })
        }
      } catch {
        // Skip undecryptable share
      }
    }
  }

  return {
    decryptedTotps,
    decryptedCreds,
    sharedTotps,
    sharedCreds,
    identityPublicKey: pubKey,
    identityPrivateKey: privKey,
  }
}
