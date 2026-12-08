'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { TotpAlgorithm } from '@/utils/totp'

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
}

type VaultContextValue = {
  vaultKey: CryptoKey | null
  entries: UnlockedTotpEntry[]
  isUnlocked: boolean
  unlockVault: (key: CryptoKey, decryptedEntries: UnlockedTotpEntry[]) => void
  setEntries: React.Dispatch<React.SetStateAction<UnlockedTotpEntry[]>>
  lockVault: () => void
  touchActivity: () => void
}

const VaultContext = createContext<VaultContextValue | null>(null)
const AUTO_LOCK_MS = 15 * 60 * 1000 // 15 minutes

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null)
  const [entries, setEntries] = useState<UnlockedTotpEntry[]>([])
  const [lastActivity, setLastActivity] = useState<number>(0)

  const lockVault = useCallback(() => {
    setVaultKey(null)
    setEntries([])
    setLastActivity(0)
  }, [])

  const unlockVault = useCallback((key: CryptoKey, decryptedEntries: UnlockedTotpEntry[]) => {
    setVaultKey(key)
    setEntries(decryptedEntries)
    setLastActivity(Date.now())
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
        entries,
        isUnlocked: vaultKey !== null,
        unlockVault,
        setEntries,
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
