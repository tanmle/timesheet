'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { TotpAlgorithm } from '@/utils/totp'
import { clearTodayVaultKeys } from '@/utils/vaultCrypto'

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
    }
  ) => void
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
      }
    ) => {
      setVaultKey(key)
      setEntries(decryptedEntries)
      if (extra?.credentials !== undefined) setCredentials(extra.credentials)
      if (extra?.sharedEntries !== undefined) setSharedEntries(extra.sharedEntries)
      if (extra?.sharedCredentials !== undefined) setSharedCredentials(extra.sharedCredentials)
      if (extra?.identityPublicKey !== undefined) setIdentityPublicKey(extra.identityPublicKey)
      if (extra?.identityPrivateKey !== undefined) setIdentityPrivateKey(extra.identityPrivateKey)
      setLastActivity(Date.now())
    },
    []
  )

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

  return (
    <VaultContext.Provider
      value={{
        vaultKey,
        identityPublicKey,
        identityPrivateKey,
        entries,
        credentials,
        sharedEntries,
        sharedCredentials,
        isUnlocked: vaultKey !== null,
        unlockVault,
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
