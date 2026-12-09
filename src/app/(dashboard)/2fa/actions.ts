'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

export type VaultMetaRecord = {
  user_id: string
  salt: string
  verifier_ciphertext: string
  verifier_iv: string
  recovery_salt: string | null
  recovery_ciphertext: string | null
  recovery_iv: string | null
  public_key?: string | null
  encrypted_private_key?: string | null
  private_key_iv?: string | null
  key_version?: number
}

export type EncryptedTotpRecord = {
  id: string
  title: string
  issuer: string
  account_label: string
  category: string
  ciphertext: string
  iv: string
  digits: 6 | 8
  period: 15 | 30 | 60
  algorithm: 'SHA1' | 'SHA256' | 'SHA512'
  is_pinned: boolean
  created_at: string
}

export type TotpProjectRecord = {
  id: string
  name: string
  created_at: string
}

const initVaultSchema = z.object({
  salt: z.string().min(8),
  verifierCiphertext: z.string().min(8),
  verifierIv: z.string().min(8),
  recoverySalt: z.string().min(8),
  recoveryCiphertext: z.string().min(8),
  recoveryIv: z.string().min(8),
  publicKey: z.string().min(16).optional(),
  encryptedPrivateKey: z.string().min(16).optional(),
  privateKeyIv: z.string().min(8).optional(),
})

const addEntrySchema = z.object({
  title: z.string().trim().max(120).default(''),
  issuer: z.string().trim().min(1, 'Issuer is required').max(120),
  accountLabel: z.string().trim().max(160).default(''),
  category: z.string().trim().min(1).max(60).default('General'),
  ciphertext: z.string().min(8),
  iv: z.string().min(8),
  digits: z.union([z.literal(6), z.literal(8)]).default(6),
  period: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  algorithm: z.enum(['SHA1', 'SHA256', 'SHA512']).default('SHA1'),
})

const projectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(60, 'Project name is too long'),
})

export async function getVaultData(): Promise<{
  meta: VaultMetaRecord | null
  entries: EncryptedTotpRecord[]
  projects: TotpProjectRecord[]
}> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const [metaRes, entriesRes, projectsRes] = await Promise.all([
    supabase.from('totp_vault_meta').select('*').eq('user_id', user.id).maybeSingle(),
    supabase
      .from('totp_entries')
      .select('id, title, issuer, account_label, category, ciphertext, iv, digits, period, algorithm, is_pinned, created_at')
      .eq('user_id', user.id)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('totp_projects')
      .select('id, name, created_at')
      .eq('user_id', user.id)
      .order('name', { ascending: true }),
  ])

  if (metaRes.error) throw new Error(metaRes.error.message)
  if (entriesRes.error) throw new Error(entriesRes.error.message)
  // Gracefully return empty list if migration 20261208_totp_projects.sql isn't applied yet
  const projects = projectsRes.error ? [] : ((projectsRes.data as TotpProjectRecord[]) || [])

  return {
    meta: (metaRes.data as VaultMetaRecord | null) ?? null,
    entries: (entriesRes.data as EncryptedTotpRecord[]) || [],
    projects,
  }
}

export async function createTotpProject(name: string): Promise<TotpProjectRecord> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = projectSchema.parse({ name })

  const { data, error } = await supabase
    .from('totp_projects')
    .insert({ user_id: user.id, name: valid.name })
    .select('id, name, created_at')
    .single()

  if (error || !data) {
    if (error?.code === '23505') throw new Error('Project already exists')
    throw new Error('Failed to create project')
  }

  revalidatePath('/2fa')
  return data as TotpProjectRecord
}

export async function deleteTotpProject(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('totp_projects')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) throw new Error('Failed to delete project')
  revalidatePath('/2fa')
}

export async function initVault(input: z.infer<typeof initVaultSchema>) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = initVaultSchema.parse(input)

  const { error } = await supabase.from('totp_vault_meta').insert({
    user_id: user.id,
    salt: valid.salt,
    verifier_ciphertext: valid.verifierCiphertext,
    verifier_iv: valid.verifierIv,
    recovery_salt: valid.recoverySalt,
    recovery_ciphertext: valid.recoveryCiphertext,
    recovery_iv: valid.recoveryIv,
    ...(valid.publicKey
      ? {
          public_key: valid.publicKey,
          encrypted_private_key: valid.encryptedPrivateKey,
          private_key_iv: valid.privateKeyIv,
        }
      : {}),
  })

  if (error) throw new Error('Failed to initialize 2FA vault')
  if (valid.publicKey) {
    await supabase.from('vault_public_keys').upsert({
      user_id: user.id,
      public_key: valid.publicKey,
      updated_at: new Date().toISOString(),
    })
  }
  revalidatePath('/2fa')
  revalidatePath('/credentials')
}

export async function saveVaultIdentityKeys(input: {
  publicKey: string
  encryptedPrivateKey: string
  privateKeyIv: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const [metaRes, pubRes] = await Promise.all([
    supabase
      .from('totp_vault_meta')
      .update({
        public_key: input.publicKey,
        encrypted_private_key: input.encryptedPrivateKey,
        private_key_iv: input.privateKeyIv,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id),
    supabase.from('vault_public_keys').upsert({
      user_id: user.id,
      public_key: input.publicKey,
      updated_at: new Date().toISOString(),
    }),
  ])

  if (metaRes.error || pubRes.error) {
    throw new Error('Failed to save identity keys')
  }
  revalidatePath('/2fa')
  revalidatePath('/credentials')
}

export async function addTotpEntry(input: z.infer<typeof addEntrySchema>): Promise<EncryptedTotpRecord> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = addEntrySchema.parse(input)

  const { data, error } = await supabase
    .from('totp_entries')
    .insert({
      user_id: user.id,
      title: valid.title,
      issuer: valid.issuer,
      account_label: valid.accountLabel,
      category: valid.category,
      ciphertext: valid.ciphertext,
      iv: valid.iv,
      digits: valid.digits,
      period: valid.period,
      algorithm: valid.algorithm,
    })
    .select('id, title, issuer, account_label, category, ciphertext, iv, digits, period, algorithm, is_pinned, created_at')
    .single()

  if (error || !data) throw new Error('Failed to save 2FA entry')
  revalidatePath('/2fa')
  return data as EncryptedTotpRecord
}

const updateEntrySchema = z.object({
  title: z.string().trim().max(120).default(''),
  issuer: z.string().trim().min(1, 'Issuer is required').max(120),
  accountLabel: z.string().trim().max(160).default(''),
  category: z.string().trim().min(1).max(60).default('General'),
  digits: z.union([z.literal(6), z.literal(8)]).default(6),
  period: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  algorithm: z.enum(['SHA1', 'SHA256', 'SHA512']).default('SHA1'),
  ciphertext: z.string().min(8).optional(),
  iv: z.string().min(8).optional(),
})

export async function updateTotpEntry(
  id: string,
  input: z.infer<typeof updateEntrySchema>
): Promise<EncryptedTotpRecord> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = updateEntrySchema.parse(input)

  const patch: Record<string, unknown> = {
    title: valid.title,
    issuer: valid.issuer,
    account_label: valid.accountLabel,
    category: valid.category,
    digits: valid.digits,
    period: valid.period,
    algorithm: valid.algorithm,
    updated_at: new Date().toISOString(),
  }
  if (valid.ciphertext && valid.iv) {
    patch.ciphertext = valid.ciphertext
    patch.iv = valid.iv
  }

  const { data, error } = await supabase
    .from('totp_entries')
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id, title, issuer, account_label, category, ciphertext, iv, digits, period, algorithm, is_pinned, created_at')
    .single()

  if (error || !data) throw new Error('Failed to update 2FA entry')
  revalidatePath('/2fa')
  return data as EncryptedTotpRecord
}

export async function toggleTotpPin(id: string, nextPinned: boolean) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('totp_entries')
    .update({ is_pinned: nextPinned, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) throw new Error('Failed to update pin status')
  revalidatePath('/2fa')
}

export async function deleteTotpEntry(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { error } = await supabase
    .from('totp_entries')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) throw new Error('Failed to delete 2FA entry')
  revalidatePath('/2fa')
}

const rekeySchema = z.object({
  expected_key_version: z.number().int().min(1),
  salt: z.string().min(8),
  verifier_ciphertext: z.string().min(8),
  verifier_iv: z.string().min(8),
  recovery_salt: z.string().min(8),
  recovery_ciphertext: z.string().min(8),
  recovery_iv: z.string().min(8),
  encrypted_private_key: z.string().min(16),
  private_key_iv: z.string().min(8),
  totp: z.array(z.object({ id: z.string().uuid(), ciphertext: z.string().min(8), iv: z.string().min(8) })),
  credentials: z.array(z.object({ id: z.string().uuid(), ciphertext: z.string().min(8), iv: z.string().min(8) })),
})

export async function rekeyVault(input: z.infer<typeof rekeySchema>): Promise<number> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const valid = rekeySchema.parse(input)
  const { data, error } = await supabase.rpc('vault_rekey', { p: valid })
  if (error) {
    throw new Error(error.message || 'Failed to rotate vault passphrase')
  }
  revalidatePath('/2fa')
  revalidatePath('/credentials')
  return (data as number) ?? valid.expected_key_version + 1
}

export async function getVaultKeyVersion(): Promise<number | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('totp_vault_meta')
    .select('key_version')
    .eq('user_id', user.id)
    .maybeSingle()
  return (data?.key_version as number | undefined) ?? null
}
