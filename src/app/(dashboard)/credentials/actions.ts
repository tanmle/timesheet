'use server'

import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import type {
  EncryptedTotpRecord,
  TotpProjectRecord,
  VaultMetaRecord,
} from '../2fa/actions'

export type EncryptedCredentialRecord = {
  id: string
  title: string
  url: string
  category: string
  ciphertext: string
  iv: string
  totp_entry_id: string | null
  is_pinned: boolean
  created_at: string
}

export type VaultShareRecord = {
  id: string
  owner_id: string
  recipient_id: string
  item_type: 'credential' | 'totp'
  credential_id: string | null
  totp_entry_id: string | null
  title: string
  url: string
  issuer: string
  sender_public_key: string
  ciphertext: string
  iv: string
  expires_at: string | null
  created_at: string
  owner_name?: string
  recipient_name?: string
}

export type ShareableMember = {
  id: string
  full_name: string
  email: string | null
  public_key: string | null
}

export type VaultAuditRecord = {
  id: string
  actor_name: string
  action: string
  target_title: string
  created_at: string
}

const credentialSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  url: z.string().trim().max(500).default(''),
  category: z.string().trim().min(1).max(60).default('General'),
  ciphertext: z.string().min(8),
  iv: z.string().min(8),
  totpEntryId: z.string().uuid().nullable().optional(),
})

const createShareSchema = z.object({
  recipientId: z.string().uuid(),
  itemType: z.enum(['credential', 'totp']),
  credentialId: z.string().uuid().nullable().optional(),
  totpEntryId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1).max(120),
  url: z.string().trim().max(500).default(''),
  issuer: z.string().trim().max(120).default(''),
  senderPublicKey: z.string().min(16),
  ciphertext: z.string().min(8),
  iv: z.string().min(8),
  expiresAt: z.string().datetime().nullable().optional(),
})

export async function getFullVaultData(): Promise<{
  currentUserId: string
  meta: VaultMetaRecord | null
  totpEntries: EncryptedTotpRecord[]
  credentialEntries: EncryptedCredentialRecord[]
  projects: TotpProjectRecord[]
  receivedShares: VaultShareRecord[]
  sentShares: VaultShareRecord[]
  auditLogs: VaultAuditRecord[]
  members: ShareableMember[]
}> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const admin = createAdminClient()

  const [
    metaRes,
    totpRes,
    credRes,
    projRes,
    receivedRes,
    sentRes,
    auditRes,
    profilesRes,
    pubKeysRes,
    metaPubKeysRes,
  ] = await Promise.all([
    supabase.from('totp_vault_meta').select('*').eq('user_id', user.id).maybeSingle(),
    supabase
      .from('totp_entries')
      .select('id, title, issuer, account_label, category, ciphertext, iv, digits, period, algorithm, is_pinned, created_at')
      .eq('user_id', user.id)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('credential_entries')
      .select('id, title, url, category, ciphertext, iv, totp_entry_id, is_pinned, created_at')
      .eq('user_id', user.id)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('totp_projects')
      .select('id, name, created_at')
      .eq('user_id', user.id)
      .order('name', { ascending: true }),
    supabase
      .from('vault_shares')
      .select('*')
      .eq('recipient_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('vault_shares')
      .select('*')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('vault_audit')
      .select('id, actor_id, action, target_title, created_at')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false })
      .limit(30),
    admin.from('profiles').select('id, full_name, email, status').order('full_name'),
    admin.from('vault_public_keys').select('user_id, public_key'),
    admin.from('totp_vault_meta').select('user_id, public_key').not('public_key', 'is', null),
  ])

  const nameMap = new Map<string, string>()
  for (const p of profilesRes.data || []) {
    nameMap.set(p.id, p.full_name || p.email || 'Member')
  }

  const pubKeyMap = new Map<string, string>()
  if (!metaPubKeysRes.error) {
    for (const k of metaPubKeysRes.data || []) {
      if (k.public_key) pubKeyMap.set(k.user_id, k.public_key)
    }
  }
  if (!pubKeysRes.error) {
    for (const k of pubKeysRes.data || []) {
      pubKeyMap.set(k.user_id, k.public_key)
    }
  }

  const members: ShareableMember[] = (profilesRes.data || [])
    .filter((p) => p.id !== user.id && p.status !== 'inactive')
    .map((p) => ({
      id: p.id,
      full_name: p.full_name,
      email: p.email,
      public_key: pubKeyMap.get(p.id) || null,
    }))

  const receivedShares: VaultShareRecord[] = (receivedRes.error ? [] : receivedRes.data || []).map(
    (s: VaultShareRecord) => ({ ...s, owner_name: nameMap.get(s.owner_id) || 'Teammate' })
  )
  const sentShares: VaultShareRecord[] = (sentRes.error ? [] : sentRes.data || []).map(
    (s: VaultShareRecord) => ({ ...s, recipient_name: nameMap.get(s.recipient_id) || 'Teammate' })
  )
  const auditLogs: VaultAuditRecord[] = (auditRes.error ? [] : auditRes.data || []).map((a) => ({
    id: a.id,
    actor_name: nameMap.get(a.actor_id) || 'Teammate',
    action: a.action,
    target_title: a.target_title,
    created_at: a.created_at,
  }))

  return {
    currentUserId: user.id,
    meta: (metaRes.data as VaultMetaRecord | null) ?? null,
    totpEntries: (totpRes.data as EncryptedTotpRecord[]) || [],
    credentialEntries: (credRes.error ? [] : (credRes.data as EncryptedCredentialRecord[])) || [],
    projects: (projRes.error ? [] : (projRes.data as TotpProjectRecord[])) || [],
    receivedShares,
    sentShares,
    auditLogs,
    members,
  }
}

export async function addCredentialEntry(
  input: z.infer<typeof credentialSchema>
): Promise<EncryptedCredentialRecord> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = credentialSchema.parse(input)

  const { data, error } = await supabase
    .from('credential_entries')
    .insert({
      user_id: user.id,
      title: valid.title,
      url: valid.url,
      category: valid.category,
      ciphertext: valid.ciphertext,
      iv: valid.iv,
      totp_entry_id: valid.totpEntryId ?? null,
    })
    .select('id, title, url, category, ciphertext, iv, totp_entry_id, is_pinned, created_at')
    .single()

  if (error || !data) throw new Error('Failed to save credential')
  revalidatePath('/credentials')
  return data as EncryptedCredentialRecord
}

export async function updateCredentialEntry(
  id: string,
  input: z.infer<typeof credentialSchema>
): Promise<EncryptedCredentialRecord> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = credentialSchema.parse(input)

  const { data, error } = await supabase
    .from('credential_entries')
    .update({
      title: valid.title,
      url: valid.url,
      category: valid.category,
      ciphertext: valid.ciphertext,
      iv: valid.iv,
      totp_entry_id: valid.totpEntryId ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id, title, url, category, ciphertext, iv, totp_entry_id, is_pinned, created_at')
    .single()

  if (error || !data) throw new Error('Failed to update credential')
  revalidatePath('/credentials')
  return data as EncryptedCredentialRecord
}

export async function toggleCredentialPin(id: string, nextPinned: boolean) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('credential_entries')
    .update({ is_pinned: nextPinned, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) throw new Error('Failed to update pin')
  revalidatePath('/credentials')
}

export async function deleteCredentialEntry(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('credential_entries')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) throw new Error('Failed to delete credential')
  revalidatePath('/credentials')
}

export async function createVaultShare(
  input: z.infer<typeof createShareSchema>
): Promise<VaultShareRecord> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = createShareSchema.parse(input)

  const { data, error } = await supabase
    .from('vault_shares')
    .insert({
      owner_id: user.id,
      recipient_id: valid.recipientId,
      item_type: valid.itemType,
      credential_id: valid.credentialId ?? null,
      totp_entry_id: valid.totpEntryId ?? null,
      title: valid.title,
      url: valid.url,
      issuer: valid.issuer,
      sender_public_key: valid.senderPublicKey,
      ciphertext: valid.ciphertext,
      iv: valid.iv,
      expires_at: valid.expiresAt ?? null,
    })
    .select('*')
    .single()

  if (error || !data) throw new Error('Failed to share item')

  await supabase.from('vault_audit').insert({
    owner_id: user.id,
    actor_id: user.id,
    action: 'shared',
    target_title: valid.title,
  })

  revalidatePath('/credentials')
  revalidatePath('/2fa')
  return data as VaultShareRecord
}

export async function revokeVaultShare(shareId: string, targetTitle: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('vault_shares')
    .delete()
    .eq('id', shareId)
    .eq('owner_id', user.id)

  if (error) throw new Error('Failed to revoke share')

  await supabase.from('vault_audit').insert({
    owner_id: user.id,
    actor_id: user.id,
    action: 'revoked',
    target_title: targetTitle,
  })

  revalidatePath('/credentials')
  revalidatePath('/2fa')
}

export async function logVaultAudit(
  ownerId: string,
  action: 'copied_password' | 'copied_totp',
  targetTitle: string
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  await supabase.from('vault_audit').insert({
    owner_id: ownerId,
    actor_id: user.id,
    action,
    target_title: targetTitle,
  })
}
