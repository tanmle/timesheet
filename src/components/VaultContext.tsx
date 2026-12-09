'use client'

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { TotpAlgorithm } from '@/utils/totp'
import { clearTodayVaultKeys } from '@/utils/vaultCrypto'
import { createClient } from '@/utils/supabase/client'
import { getFullVaultData } from '@/app/(dashboard)/credentials/actions'
import { getVaultKeyVersion } from '@/app/(dashboard)/2fa/actions'
import { decryptVaultBundle } from '@/utils/vaultDecrypt'

export type UnlockedTotpEntry = {
  id: string
  title: string
  issuer: string
  accountLabel: string
  category: string
  secret: string
  digits: 6 | 8
  period: 15 | 30 | 60
  algorithm: TotpAlgorithm
  isPinned: boolean
  decryptError?: boolean
  /** Present when received via vault_shares; raw secret reveal is suppressed for recipients. */
  sharedBy?: string
  shareOwnerId?: string
  shareExpiresAt?: string | null
}

export type UnlockedCredentialEntry = {
  id: string
  title: string
  url: string
  category: string
  username: string
  password: string
  notes: string
  totpEntryId: string | null
  isPinned: boolean
  decryptError?: boolean
  /** Embedded 2FA when received via vault_shares. */
  sharedTotp?: {
    secret: string
    digits: 6 | 8
    period: 15 | 30 | 60
    algorithm: TotpAlgorithm
  }
  sharedBy?: string
  shareOwnerId?: string
  shareExpiresAt?: string | null
}

type VaultContextValue = {
  vaultKey: CryptoKey | null
  userId: string | null
  keyVersion: number | null
  mustChangePassphrase: boolean
  identityPublicKey: string | null
  identityPrivateKey: string | null
  entries: UnlockedTotpEntry[]
  credentials: UnlockedCredentialEntry[]
  sharedEntries: UnlockedTotpEntry[]
  sharedCredentials: UnlockedCredentialEntry[]
  isUnlocked: boolean
  unlockVault: (
    key: CryptoKey,
    decryptedEntries: UnlockedTotpEntry[],
    extra?: {
      credentials?: UnlockedCredentialEntry[]
      sharedEntries?: UnlockedTotpEntry[]
      sharedCredentials?: UnlockedCredentialEntry[]
      identityPublicKey?: string | null
      identityPrivateKey?: string | null
      userId?: string | null
      keyVersion?: number | null
      mustChangePassphrase?: boolean
    }
  ) => void
  updateVaultKey: (key: CryptoKey, keyVersion: number) => void
  setMustChangePassphrase: (v: boolean) => void
  setIdentityKeys: (pub: string, priv: string) => void
  setEntries: React.Dispatch<React.SetStateAction<UnlockedTotpEntry[]>>
  setCredentials: React.Dispatch<React.SetStateAction<UnlockedCredentialEntry[]>>
  lockVault: () => void
  touchActivity: () => void
}

const VaultContext = createContext<VaultContextValue | null>(null)
const AUTO_LOCK_MS = 15 * 60 * 1000 // 15 minutes

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [keyVersion, setKeyVersion] = useState<number | null>(null)
  const [mustChangePassphrase, setMustChangePassphrase] = useState(false)
  const [identityPublicKey, setIdentityPublicKey] = useState<string | null>(null)
  const [identityPrivateKey, setIdentityPrivateKey] = useState<string | null>(null)
  const [entries, setEntries] = useState<UnlockedTotpEntry[]>([])
  const [credentials, setCredentials] = useState<UnlockedCredentialEntry[]>([])
  const [sharedEntries, setSharedEntries] = useState<UnlockedTotpEntry[]>([])
  const [sharedCredentials, setSharedCredentials] = useState<UnlockedCredentialEntry[]>([])
  const [lastActivity, setLastActivity] = useState<number>(0)

  const lockVault = useCallback(() => {
    clearTodayVaultKeys()
    setVaultKey(null)
    setKeyVersion(null)
    setMustChangePassphrase(false)
    setIdentityPublicKey(null)
    setIdentityPrivateKey(null)
    setEntries([])
    setCredentials([])
    setSharedEntries([])
    setSharedCredentials([])
    setLastActivity(0)
  }, [])

  const unlockVault = useCallback(
    (
      key: CryptoKey,
      decryptedEntries: UnlockedTotpEntry[],
      extra?: {
        credentials?: UnlockedCredentialEntry[]
        sharedEntries?: UnlockedTotpEntry[]
        sharedCredentials?: UnlockedCredentialEntry[]
        identityPublicKey?: string | null
        identityPrivateKey?: string | null
        userId?: string | null
        keyVersion?: number | null
        mustChangePassphrase?: boolean
      }
    ) => {
      setVaultKey(key)
      setEntries(decryptedEntries)
      if (extra?.credentials !== undefined) setCredentials(extra.credentials)
      if (extra?.sharedEntries !== undefined) setSharedEntries(extra.sharedEntries)
      if (extra?.sharedCredentials !== undefined) setSharedCredentials(extra.sharedCredentials)
      if (extra?.identityPublicKey !== undefined) setIdentityPublicKey(extra.identityPublicKey)
      if (extra?.identityPrivateKey !== undefined) setIdentityPrivateKey(extra.identityPrivateKey)
      if (extra?.userId !== undefined) setUserId(extra.userId)
      if (extra?.keyVersion !== undefined) setKeyVersion(extra.keyVersion)
      if (extra?.mustChangePassphrase !== undefined) setMustChangePassphrase(extra.mustChangePassphrase)
      setLastActivity(Date.now())
    },
    []
  )

  const updateVaultKey = useCallback((key: CryptoKey, nextVersion: number) => {
    setVaultKey(key)
    setKeyVersion(nextVersion)
    setLastActivity(Date.now())
  }, [])

  const setIdentityKeys = useCallback((pub: string, priv: string) => {
    setIdentityPublicKey(pub)
    setIdentityPrivateKey(priv)
  }, [])

  const touchActivity = useCallback(() => {
    if (vaultKey) setLastActivity(Date.now())
  }, [vaultKey])

  useEffect(() => {
    if (!vaultKey || !lastActivity) return
    const timer = setTimeout(() => {
      lockVault()
    }, AUTO_LOCK_MS)
    return () => clearTimeout(timer)
  }, [vaultKey, lastActivity, lockVault])

  const keyVersionRef = useRef<number | null>(keyVersion)
  useEffect(() => {
    keyVersionRef.current = keyVersion
  }, [keyVersion])

  // Realtime sync + key_version lock across tabs/devices
  useEffect(() => {
    if (!vaultKey || !userId) return
    const supabase = createClient()
    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    let cancelled = false

    const resync = () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(async () => {
        if (cancelled) return
        try {
          const full = await getFullVaultData()
          if (cancelled) return
          if (!full.meta) {
            lockVault()
            return
          }
          const remoteVer = full.meta.key_version ?? 1
          if (keyVersionRef.current !== null && remoteVer !== keyVersionRef.current) {
            lockVault()
            toast.info('Passphrase changed on another device')
            return
          }
          const bundle = await decryptVaultBundle(
            vaultKey,
            full.meta,
            full.totpEntries,
            full.credentialEntries,
            full.receivedShares
          )
          if (cancelled) return
          setEntries(bundle.decryptedTotps)
          setCredentials(bundle.decryptedCreds)
          setSharedEntries(bundle.sharedTotps)
          setSharedCredentials(bundle.sharedCreds)
          if (bundle.identityPublicKey) setIdentityPublicKey(bundle.identityPublicKey)
          if (bundle.identityPrivateKey) setIdentityPrivateKey(bundle.identityPrivateKey)
          window.dispatchEvent(new CustomEvent('vault:synced', { detail: full }))
        } catch {
          // Ignore transient sync/decrypt errors
        }
      }, 300)
    }

    const channel = supabase
      .channel(`vault-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'totp_vault_meta', filter: `user_id=eq.${userId}` },
        (payload) => {
          const newVer = (payload.new as { key_version?: number } | null)?.key_version
          if (
            payload.eventType === 'UPDATE' &&
            newVer != null &&
            keyVersionRef.current !== null &&
            newVer !== keyVersionRef.current
          ) {
            lockVault()
            toast.info('Passphrase changed on another device')
            return
          }
          resync()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'totp_entries', filter: `user_id=eq.${userId}` },
        resync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'totp_projects', filter: `user_id=eq.${userId}` },
        resync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'credential_entries', filter: `user_id=eq.${userId}` },
        resync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vault_shares', filter: `recipient_id=eq.${userId}` },
        resync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vault_shares', filter: `owner_id=eq.${userId}` },
        resync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vault_audit', filter: `owner_id=eq.${userId}` },
        resync
      )
      .subscribe()

    const onFocus = async () => {
      try {
        const v = await getVaultKeyVersion()
        if (v !== null && keyVersionRef.current !== null && v !== keyVersionRef.current) {
          lockVault()
          toast.info('Passphrase changed on another device')
        }
      } catch {
        // Ignore network errors on focus
      }
    }
    window.addEventListener('focus', onFocus)

    return () => {
      cancelled = true
      if (debounceTimer) clearTimeout(debounceTimer)
      window.removeEventListener('focus', onFocus)
      supabase.removeChannel(channel)
    }
  }, [vaultKey, userId, lockVault])

  return (
    <VaultContext.Provider
      value={{
        vaultKey,
        userId,
        keyVersion,
        mustChangePassphrase,
        identityPublicKey,
        identityPrivateKey,
        entries,
        credentials,
        sharedEntries,
        sharedCredentials,
        isUnlocked: vaultKey !== null,
        unlockVault,
        updateVaultKey,
        setMustChangePassphrase,
        setIdentityKeys,
        setEntries,
        setCredentials,
        lockVault,
        touchActivity,
      }}
    >
      {children}
    </VaultContext.Provider>
  )
}

export function useVault() {
  const ctx = useContext(VaultContext)
  if (!ctx) {
    throw new Error('useVault must be used within VaultProvider')
  }
  return ctx
}
