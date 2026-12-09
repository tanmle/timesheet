'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import styles from './page.module.css'
import ModalOverlay from '@/components/ModalOverlay'
import VaultShareModal, { type ShareTarget } from '@/components/VaultShareModal'
import VaultChangePassphraseModal from '@/components/VaultChangePassphraseModal'
import {
  useVault,
  type UnlockedTotpEntry,
} from '@/components/VaultContext'
import { decryptVaultBundle } from '@/utils/vaultDecrypt'
import {
  generateTotp,
  parseOtpAuthUri,
  base32ToBytes,
  type TotpAlgorithm,
  type TotpSnapshot,
} from '@/utils/totp'
import { decodeQrFromBlob } from '@/utils/decodeQrImage'
import { getIssuerLogoUrl } from '@/utils/issuerLogo'
import {
  decryptVaultText,
  deriveEcdhSharedKey,
  deriveVaultKey,
  encryptVaultText,
  generateIdentityKeyPair,
  generateRecoveryKey,
  loadTodayVaultKey,
  normalizeRecoveryKey,
  randomSaltBase64,
  saveTodayVaultKey,
  VAULT_VERIFIER_PLAINTEXT,
} from '@/utils/vaultCrypto'
import {
  addTotpEntry,
  createTotpProject,
  deleteTotpEntry,
  deleteTotpProject,
  initVault,
  saveVaultIdentityKeys,
  toggleTotpPin,
  updateTotpEntry,
  type EncryptedTotpRecord,
  type TotpProjectRecord,
  type VaultMetaRecord,
} from './actions'
import {
  logVaultAudit,
  type EncryptedCredentialRecord,
  type ShareableMember,
  type VaultShareRecord,
} from '../credentials/actions'

function issuerColor(issuer: string): string {
  const colors = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6']
  let hash = 0
  for (let i = 0; i < issuer.length; i++) hash = issuer.charCodeAt(i) + ((hash << 5) - hash)
  return colors[Math.abs(hash) % colors.length]
}

function formatCode(code: string): string {
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`
  return code
}

function IssuerAvatar({ issuer }: { issuer: string }) {
  const [failed, setFailed] = useState(false)
  const logoUrl = getIssuerLogoUrl(issuer)

  if (!logoUrl || failed) {
    return (
      <div className={styles.issuerBadge} style={{ background: issuerColor(issuer) }}>
        {issuer.slice(0, 2).toUpperCase()}
      </div>
    )
  }

  return (
    <div
      className={styles.issuerBadge}
      style={{ background: 'rgba(255,255,255,0.92)', padding: 5, overflow: 'hidden' }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoUrl}
        alt={issuer}
        width={26}
        height={26}
        onLoad={(e) => {
          // Google S2 returns a 16x16 default globe when no real favicon exists
          if (e.currentTarget.naturalWidth <= 16) setFailed(true)
        }}
        onError={() => setFailed(true)}
        style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: 6 }}
      />
    </div>
  )
}

export default function TwoFactorClient({
  currentUserId,
  initialMeta,
  initialEncryptedEntries,
  initialCredentialEntries = [],
  initialProjects,
  initialReceivedShares = [],
  initialSentShares = [],
  shareableMembers = [],
}: {
  currentUserId: string
  initialMeta: VaultMetaRecord | null
  initialEncryptedEntries: EncryptedTotpRecord[]
  initialCredentialEntries?: EncryptedCredentialRecord[]
  initialProjects: TotpProjectRecord[]
  initialReceivedShares?: VaultShareRecord[]
  initialSentShares?: VaultShareRecord[]
  shareableMembers?: ShareableMember[]
}) {
  const {
    vaultKey,
    mustChangePassphrase,
    entries,
    sharedEntries,
    isUnlocked,
    unlockVault,
    setEntries,
    lockVault,
    touchActivity,
  } = useVault()

  const [meta, setMeta] = useState<VaultMetaRecord | null>(initialMeta)
  const [projects, setProjects] = useState<TotpProjectRecord[]>(initialProjects)
  const [sentShares, setSentShares] = useState<VaultShareRecord[]>(initialSentShares)
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null)
  const [creatingProject, setCreatingProject] = useState(false)
  const [newProjectName, setNewProjectName] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [confirmPassphrase, setConfirmPassphrase] = useState('')
  const [rememberToday, setRememberToday] = useState(true)
  const [busy, setBusy] = useState(false)
  const [generatedRecovery, setGeneratedRecovery] = useState<string | null>(null)
  const [useRecoveryMode, setUseRecoveryMode] = useState(false)
  const [recoveryInput, setRecoveryInput] = useState('')
  const [showChangePassModal, setShowChangePassModal] = useState(false)

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string>('All')
  const [autoClearClipboard, setAutoClearClipboard] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingEntry, setEditingEntry] = useState<UnlockedTotpEntry | null>(null)

  // Add form state
  const [uriInput, setUriInput] = useState('')
  const [titleInput, setTitleInput] = useState('')
  const [issuer, setIssuer] = useState('')
  const [accountLabel, setAccountLabel] = useState('')
  const [secretInput, setSecretInput] = useState('')
  const [entryCategory, setEntryCategory] = useState<string>(initialProjects[0]?.name || 'General')
  const [digits, setDigits] = useState<6 | 8>(6)
  const [period, setPeriod] = useState<15 | 30 | 60>(30)
  const [algorithm, setAlgorithm] = useState<TotpAlgorithm>('SHA1')

  // Live codes + smooth countdown
  const [snapshots, setSnapshots] = useState<Record<string, TotpSnapshot>>({})
  const [nowMs, setNowMs] = useState(() => Date.now())

  const refreshCodes = useCallback(async () => {
    const allTotps = [...entries, ...sharedEntries]
    if (!isUnlocked || allTotps.length === 0) return
    const ts = Date.now()
    const pairs = await Promise.all(
      allTotps.map(async (e) => {
        try {
          const snap = await generateTotp(e.secret, {
            digits: e.digits,
            period: e.period,
            algorithm: e.algorithm,
            timestampMs: ts,
          })
          return [e.id, snap] as const
        } catch {
          return null
        }
      })
    )
    const next: Record<string, TotpSnapshot> = {}
    for (const pair of pairs) {
      if (pair) next[pair[0]] = pair[1]
    }
    setSnapshots(next)
  }, [isUnlocked, entries, sharedEntries])

  useEffect(() => {
    if (!isUnlocked) return
    refreshCodes()
    let rafId = 0
    let lastSec = Math.floor(Date.now() / 1000)

    const tick = () => {
      const now = Date.now()
      setNowMs(now)
      const sec = Math.floor(now / 1000)
      if (sec !== lastSec) {
        lastSec = sec
        refreshCodes()
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isUnlocked, refreshCodes])

  const handleSetupVault = async (e: React.FormEvent) => {
    e.preventDefault()
    if (passphrase.length < 8) {
      toast.error('Passphrase must be at least 8 characters')
      return
    }
    if (passphrase !== confirmPassphrase) {
      toast.error('Passphrases do not match')
      return
    }
    setBusy(true)
    try {
      const salt = randomSaltBase64()
      const key = await deriveVaultKey(passphrase, salt)
      const verifier = await encryptVaultText(key, VAULT_VERIFIER_PLAINTEXT)

      const recoveryKey = generateRecoveryKey()
      const recoverySalt = randomSaltBase64()
      const recoveryKeyDerived = await deriveVaultKey(recoveryKey, recoverySalt)
      const recoveryWrapped = await encryptVaultText(recoveryKeyDerived, passphrase)

      const idKeys = await generateIdentityKeyPair()
      const encPriv = await encryptVaultText(key, idKeys.privateKeyPkcs8B64)

      await initVault({
        salt,
        verifierCiphertext: verifier.ciphertext,
        verifierIv: verifier.iv,
        recoverySalt,
        recoveryCiphertext: recoveryWrapped.ciphertext,
        recoveryIv: recoveryWrapped.iv,
        publicKey: idKeys.publicKeySpkiB64,
        encryptedPrivateKey: encPriv.ciphertext,
        privateKeyIv: encPriv.iv,
      })

      setMeta({
        user_id: currentUserId,
        salt,
        verifier_ciphertext: verifier.ciphertext,
        verifier_iv: verifier.iv,
        recovery_salt: recoverySalt,
        recovery_ciphertext: recoveryWrapped.ciphertext,
        recovery_iv: recoveryWrapped.iv,
        public_key: idKeys.publicKeySpkiB64,
        encrypted_private_key: encPriv.ciphertext,
        private_key_iv: encPriv.iv,
        key_version: 1,
      })
      setGeneratedRecovery(recoveryKey)
      unlockVault(key, [], {
        credentials: [],
        sharedEntries: [],
        sharedCredentials: [],
        identityPublicKey: idKeys.publicKeySpkiB64,
        identityPrivateKey: idKeys.privateKeyPkcs8B64,
        userId: currentUserId,
        keyVersion: 1,
      })
      setPassphrase('')
      setConfirmPassphrase('')
      toast.success('2FA Vault created! Save your Recovery Key now.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create vault')
    } finally {
      setBusy(false)
    }
  }

  const decryptAndUnlockWithKey = useCallback(
    async (key: CryptoKey, targetMeta: VaultMetaRecord, forceChangePass = false) => {
      const bundle = await decryptVaultBundle(
        key,
        targetMeta,
        initialEncryptedEntries,
        initialCredentialEntries,
        initialReceivedShares,
        async (keys) => {
          await saveVaultIdentityKeys(keys)
        }
      )

      unlockVault(key, bundle.decryptedTotps, {
        credentials: bundle.decryptedCreds,
        sharedEntries: bundle.sharedTotps,
        sharedCredentials: bundle.sharedCreds,
        identityPublicKey: bundle.identityPublicKey,
        identityPrivateKey: bundle.identityPrivateKey,
        userId: targetMeta.user_id || currentUserId,
        keyVersion: targetMeta.key_version ?? 1,
        mustChangePassphrase: forceChangePass,
      })
    },
    [initialEncryptedEntries, initialCredentialEntries, initialReceivedShares, unlockVault, currentUserId]
  )

  useEffect(() => {
    const onSynced = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        meta?: VaultMetaRecord | null
        projects?: TotpProjectRecord[]
        sentShares?: VaultShareRecord[]
      }
      if (detail?.meta !== undefined) setMeta(detail.meta)
      if (detail?.projects) setProjects(detail.projects)
      if (detail?.sentShares) setSentShares(detail.sentShares)
    }
    window.addEventListener('vault:synced', onSynced)
    return () => window.removeEventListener('vault:synced', onSynced)
  }, [])

  useEffect(() => {
    if (isUnlocked || !meta?.user_id) return
    let cancelled = false
    loadTodayVaultKey(meta.user_id).then(async (savedKey) => {
      if (!savedKey || cancelled) return
      try {
        await decryptAndUnlockWithKey(savedKey, meta)
      } catch {
        // Stale or invalid key
      }
    })
    return () => {
      cancelled = true
    }
  }, [isUnlocked, meta, decryptAndUnlockWithKey])

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!meta || !passphrase) return
    setBusy(true)
    try {
      const key = await deriveVaultKey(passphrase, meta.salt, rememberToday)
      await decryptAndUnlockWithKey(key, meta)
      if (rememberToday && (meta.user_id || currentUserId)) {
        await saveTodayVaultKey(meta.user_id || currentUserId, key)
      }
      setPassphrase('')
      toast.success('Vault unlocked')
    } catch {
      toast.error('Incorrect vault passphrase')
    } finally {
      setBusy(false)
    }
  }

  const handleRecoveryUnlock = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!meta?.recovery_salt || !meta.recovery_ciphertext || !meta.recovery_iv) return
    const normalized = normalizeRecoveryKey(recoveryInput)
    if (normalized.length < 24) {
      toast.error('Please enter your full 24-character recovery key')
      return
    }
    setBusy(true)
    try {
      const rkDerived = await deriveVaultKey(normalized, meta.recovery_salt)
      const oldPassphrase = await decryptVaultText(rkDerived, meta.recovery_ciphertext, meta.recovery_iv)
      const key = await deriveVaultKey(oldPassphrase, meta.salt, false)
      await decryptAndUnlockWithKey(key, meta, true)
      setRecoveryInput('')
      setUseRecoveryMode(false)
      toast.success('Unlocked with recovery key. Please set a new passphrase.')
    } catch {
      toast.error('Invalid recovery key')
    } finally {
      setBusy(false)
    }
  }

  const handleUriPaste = useCallback((val: string) => {
    setUriInput(val)
    if (val.trim().toLowerCase().startsWith('otpauth://')) {
      try {
        const parsed = parseOtpAuthUri(val)
        setIssuer(parsed.issuer)
        setAccountLabel(parsed.accountLabel)
        setSecretInput(parsed.secret)
        setDigits(parsed.digits)
        setPeriod(parsed.period)
        setAlgorithm(parsed.algorithm)
        toast.success(`Parsed ${parsed.issuer}`)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Invalid otpauth URI')
      }
    }
  }, [])

  const handleQrBlob = useCallback(async (blob: Blob) => {
    try {
      const decoded = await decodeQrFromBlob(blob)
      handleUriPaste(decoded)
      if (!decoded.trim().toLowerCase().startsWith('otpauth://')) {
        toast.info('QR decoded, but it is not an otpauth:// URI')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not decode QR image')
    }
  }, [handleUriPaste])

  const handlePasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard?.read) {
        toast.error('Press Ctrl+V directly in this window to paste a QR image')
        return
      }
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'))
        if (imgType) {
          const blob = await item.getType(imgType)
          await handleQrBlob(blob)
          return
        }
      }
      toast.error('No image found in clipboard')
    } catch {
      toast.error('Press Ctrl+V directly in this window to paste a QR image')
    }
  }

  useEffect(() => {
    if (!showAddModal) return
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            e.preventDefault()
            handleQrBlob(file)
            return
          }
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [showAddModal, handleQrBlob])

  const openAddModal = () => {
    setEditingEntry(null)
    setUriInput('')
    setTitleInput('')
    setIssuer('')
    setAccountLabel('')
    setSecretInput('')
    setEntryCategory(category !== 'All' ? category : projectNames[0] || 'General')
    setDigits(6)
    setPeriod(30)
    setAlgorithm('SHA1')
    setShowAddModal(true)
  }

  const openEditModal = (e: React.MouseEvent, entry: UnlockedTotpEntry) => {
    e.stopPropagation()
    touchActivity()
    setEditingEntry(entry)
    setUriInput('')
    setTitleInput(entry.title || '')
    setIssuer(entry.issuer)
    setAccountLabel(entry.accountLabel)
    setSecretInput('')
    setEntryCategory(entry.category || 'General')
    setDigits(entry.digits)
    setPeriod(entry.period)
    setAlgorithm(entry.algorithm)
    setShowAddModal(true)
  }

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!vaultKey) return

    const trimmedSecret = secretInput.trim()
    if (!editingEntry && !trimmedSecret) {
      toast.error('Secret is required')
      return
    }
    if (trimmedSecret) {
      try {
        base32ToBytes(trimmedSecret)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Invalid Base32 secret')
        return
      }
    }

    setBusy(true)
    try {
      const cleanSecret = trimmedSecret ? trimmedSecret.toUpperCase().replace(/[\s\-=]/g, '') : ''

      if (editingEntry) {
        const encrypted = cleanSecret ? await encryptVaultText(vaultKey, cleanSecret) : null
        const updated = await updateTotpEntry(editingEntry.id, {
          title: titleInput.trim(),
          issuer: issuer.trim(),
          accountLabel: accountLabel.trim(),
          category: entryCategory,
          digits,
          period,
          algorithm,
          ...(encrypted ? { ciphertext: encrypted.ciphertext, iv: encrypted.iv } : {}),
        })

        setEntries((prev) =>
          prev.map((item) =>
            item.id === editingEntry.id
              ? {
                  ...item,
                  title: updated.title || '',
                  issuer: updated.issuer,
                  accountLabel: updated.account_label,
                  category: updated.category,
                  secret: cleanSecret || item.secret,
                  digits: updated.digits,
                  period: updated.period,
                  algorithm: updated.algorithm,
                }
              : item
          )
        )
        toast.success(`Updated ${updated.issuer}`)
      } else {
        const encrypted = await encryptVaultText(vaultKey, cleanSecret)
        const saved = await addTotpEntry({
          title: titleInput.trim(),
          issuer: issuer.trim(),
          accountLabel: accountLabel.trim(),
          category: entryCategory,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          digits,
          period,
          algorithm,
        })

        setEntries((prev) => [
          {
            id: saved.id,
            title: saved.title || '',
            issuer: saved.issuer,
            accountLabel: saved.account_label,
            category: saved.category,
            secret: cleanSecret,
            digits: saved.digits,
            period: saved.period,
            algorithm: saved.algorithm,
            isPinned: saved.is_pinned,
          },
          ...prev,
        ])
        toast.success(`Added ${saved.issuer}`)
      }

      touchActivity()
      setShowAddModal(false)
      setEditingEntry(null)
      setUriInput('')
      setTitleInput('')
      setIssuer('')
      setAccountLabel('')
      setSecretInput('')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save 2FA entry')
    } finally {
      setBusy(false)
    }
  }

  const handleCopyCode = async (entry: UnlockedTotpEntry, code: string) => {
    touchActivity()
    try {
      await navigator.clipboard.writeText(code)
      toast.success(`Copied ${entry.title || entry.issuer} code (${formatCode(code)})`)
      if (entry.shareOwnerId) {
        logVaultAudit(entry.shareOwnerId, 'copied_totp', entry.title || entry.issuer).catch(() => {})
      }
      if (autoClearClipboard) {
        setTimeout(() => {
          navigator.clipboard.writeText('').catch(() => {})
        }, 30_000)
      }
    } catch {
      toast.error('Clipboard permission denied')
    }
  }

  const handleTogglePin = async (e: React.MouseEvent, entry: UnlockedTotpEntry) => {
    e.stopPropagation()
    touchActivity()
    const nextPinned = !entry.isPinned
    setEntries((prev) =>
      prev
        .map((item) => (item.id === entry.id ? { ...item, isPinned: nextPinned } : item))
        .sort((a, b) => Number(b.isPinned) - Number(a.isPinned))
    )
    try {
      await toggleTotpPin(entry.id, nextPinned)
    } catch {
      toast.error('Failed to update pin')
    }
  }

  const handleDelete = async (e: React.MouseEvent, entry: UnlockedTotpEntry) => {
    e.stopPropagation()
    touchActivity()
    if (!window.confirm(`Delete 2FA for ${entry.title || entry.issuer}?`)) return
    setEntries((prev) => prev.filter((item) => item.id !== entry.id))
    try {
      await deleteTotpEntry(entry.id)
      toast.success('Deleted')
    } catch {
      toast.error('Failed to delete')
    }
  }

  const projectNames = useMemo(() => {
    const names = new Set<string>(projects.map((p) => p.name))
    for (const e of entries) {
      if (e.category) names.add(e.category)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b))
  }, [projects, entries])

  const handleCreateProject = async (nameRaw?: string) => {
    const name = (nameRaw ?? newProjectName).trim()
    if (!name) return
    try {
      const created = await createTotpProject(name)
      setProjects((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)))
      setEntryCategory(created.name)
      setCategory(created.name)
      setNewProjectName('')
      setCreatingProject(false)
      toast.success(`Project "${created.name}" created`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create project')
    }
  }

  const handleDeleteProject = async (e: React.MouseEvent, proj: TotpProjectRecord) => {
    e.stopPropagation()
    if (!window.confirm(`Delete project "${proj.name}"? (Existing 2FA cards will remain.)`)) return
    try {
      await deleteTotpProject(proj.id)
      setProjects((prev) => prev.filter((p) => p.id !== proj.id))
      if (category === proj.name) setCategory('All')
      toast.success(`Deleted "${proj.name}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete project')
    }
  }

  const filteredEntries = useMemo(() => {
    const source = category === 'Shared' ? sharedEntries : entries
    const q = search.trim().toLowerCase()
    return source.filter((entry) => {
      if (category !== 'All' && category !== 'Shared' && entry.category !== category) return false
      if (!q) return true
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.issuer.toLowerCase().includes(q) ||
        entry.accountLabel.toLowerCase().includes(q)
      )
    })
  }, [entries, sharedEntries, search, category])

  // 1. First-time setup
  if (!meta) {
    return (
      <div className={`glass-card animate-fade-in-up ${styles.vaultBox}`}>
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>Create Your 2FA Vault</h2>
        <p className="text-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
          Zero-knowledge AES-256-GCM encryption. Your secrets are encrypted in your browser before touching the database.
        </p>
        <form onSubmit={handleSetupVault} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <input
            type="password"
            className={styles.searchInput}
            placeholder="Master passphrase (min 8 chars)"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            required
          />
          <input
            type="password"
            className={styles.searchInput}
            placeholder="Confirm passphrase"
            value={confirmPassphrase}
            onChange={(e) => setConfirmPassphrase(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Creating Vault...' : 'Create Encrypted Vault'}
          </button>
        </form>
      </div>
    )
  }

  // 2. Locked state
  if (!isUnlocked) {
    const hasRecovery = Boolean(meta.recovery_salt && meta.recovery_ciphertext && meta.recovery_iv)
    return (
      <div className={`glass-card animate-fade-in-up ${styles.vaultBox}`}>
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
          {useRecoveryMode ? 'Recover 2FA Vault' : 'Unlock 2FA Vault'}
        </h2>
        <p className="text-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
          {useRecoveryMode
            ? 'Enter your 24-character recovery key to unlock and set a new passphrase.'
            : `Enter your vault passphrase to decrypt your ${initialEncryptedEntries.length} authenticator(s) locally.`}
        </p>
        {useRecoveryMode ? (
          <form onSubmit={handleRecoveryUnlock} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              value={recoveryInput}
              onChange={(e) => setRecoveryInput(e.target.value)}
              autoFocus
              required
              style={{ fontFamily: 'monospace', letterSpacing: '0.05em' }}
            />
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Recovering...' : 'Unlock with Recovery Key'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setUseRecoveryMode(false)}
              disabled={busy}
            >
              Back to Passphrase
            </button>
          </form>
        ) : (
          <form onSubmit={handleUnlock} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              type="password"
              className={styles.searchInput}
              placeholder="Vault passphrase"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoFocus
              required
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', color: 'var(--on-surface-variant)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={rememberToday}
                onChange={(e) => setRememberToday(e.target.checked)}
              />
              Don&apos;t ask again today (auto-locks at midnight)
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Decrypting...' : 'Unlock Vault'}
            </button>
            {hasRecovery && (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: '0.8rem' }}
                onClick={() => setUseRecoveryMode(true)}
              >
                Forgot passphrase? Use Recovery Key
              </button>
            )}
          </form>
        )}
        <div style={{ borderTop: '1px solid var(--outline-variant)', paddingTop: 10, textAlign: 'center' }}>
          <a
            href="https://github.com/tanmle/timesheet/releases/latest"
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted"
            style={{ fontSize: '0.8rem', textDecoration: 'none' }}
          >
            ⬇ Download MyDay Vault for Windows
          </a>
        </div>
      </div>
    )
  }

  // 3. Unlocked Vault
  return (
    <div className={styles.wrap}>
      {generatedRecovery && (
        <div className="glass-card" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: 'var(--warning)' }}>Save your Recovery Key (shown once)</strong>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.75rem', padding: '4px 8px' }}
              onClick={() => setGeneratedRecovery(null)}
            >
              I saved it
            </button>
          </div>
          <div className={styles.recoveryBox}>{generatedRecovery}</div>
        </div>
      )}

      <header className={styles.headerRow}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>2FA Authenticator</h2>
          <p className="text-muted" style={{ fontSize: '0.82rem', margin: '4px 0 0' }}>
            Click any card to copy · Press <kbd>Ctrl+K</kbd> anywhere to quick-copy
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: '0.78rem' }}
            onClick={() => setAutoClearClipboard((v) => !v)}
            title="Clear clipboard 30s after copying a code"
          >
            {autoClearClipboard ? '🛡 Auto-clear: ON' : 'Auto-clear: OFF'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setShowChangePassModal(true)}>
            🔑 Passphrase
          </button>
          <a
            href="https://github.com/tanmle/timesheet/releases/latest"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost"
            style={{ fontSize: '0.78rem', textDecoration: 'none' }}
            title="Download MyDay Vault for Windows"
          >
            ⬇ Windows App
          </a>
          <button type="button" className="btn btn-ghost" onClick={lockVault}>
            🔒 Lock
          </button>
          <button type="button" className="btn btn-primary" onClick={openAddModal}>
            + Add 2FA
          </button>
        </div>
      </header>

      <div className={styles.toolbar}>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="Search issuer or account..."
          value={search}
          onChange={(e) => {
            touchActivity()
            setSearch(e.target.value)
          }}
        />
        <div className={styles.pills}>
          <button
            type="button"
            onClick={() => setCategory('All')}
            className={category === 'All' ? 'btn btn-primary' : 'btn btn-ghost'}
            style={{ fontSize: '0.75rem', padding: '6px 12px', borderRadius: '999px', minHeight: 'auto' }}
          >
            All
          </button>
          {sharedEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setCategory('Shared')}
              className={category === 'Shared' ? 'btn btn-primary' : 'btn btn-ghost'}
              style={{ fontSize: '0.75rem', padding: '6px 12px', borderRadius: '999px', minHeight: 'auto' }}
            >
              Shared with me ({sharedEntries.length})
            </button>
          )}
          {projectNames.map((name) => {
            const projObj = projects.find((p) => p.name === name)
            return (
              <div key={name} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <button
                  type="button"
                  onClick={() => setCategory(name)}
                  className={category === name ? 'btn btn-primary' : 'btn btn-ghost'}
                  style={{ fontSize: '0.75rem', padding: '6px 12px', borderRadius: '999px', minHeight: 'auto' }}
                >
                  {name}
                </button>
                {projObj && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteProject(e, projObj)}
                    className={styles.iconBtn}
                    title={`Delete project ${name}`}
                    style={{ fontSize: '0.7rem', padding: '2px 4px' }}
                  >
                    ✕
                  </button>
                )}
              </div>
            )
          })}
          {creatingProject ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleCreateProject()
              }}
              style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}
            >
              <input
                type="text"
                className={styles.searchInput}
                style={{ width: 140, minWidth: 120, padding: '5px 10px', fontSize: '0.78rem' }}
                placeholder="Project name..."
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-primary" style={{ fontSize: '0.72rem', padding: '5px 10px', minHeight: 'auto' }}>
                Add
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: '0.72rem', padding: '5px 8px', minHeight: 'auto' }}
                onClick={() => {
                  setCreatingProject(false)
                  setNewProjectName('')
                }}
              >
                ✕
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.75rem', padding: '6px 12px', borderRadius: '999px', minHeight: 'auto', border: '1px dashed rgba(148,163,184,0.3)' }}
              onClick={() => setCreatingProject(true)}
            >
              + New Project
            </button>
          )}
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="glass-card" style={{ padding: 'var(--space-6)', textAlign: 'center' }}>
          <p className="text-muted" style={{ margin: 0 }}>
            {entries.length === 0 ? 'No 2FA accounts yet. Click "+ Add 2FA" to add your first one.' : 'No matching accounts.'}
          </p>
        </div>
      ) : (
        <div className={styles.grid}>
          {filteredEntries.map((entry) => {
            const snap = snapshots[entry.id]
            const periodMs = entry.period * 1000
            const elapsedMs = nowMs % periodMs
            const remainingFrac = 1 - elapsedMs / periodMs
            const remainingSec = Math.ceil((periodMs - elapsedMs) / 1000)
            const ringColor =
              remainingSec <= 4
                ? 'var(--error)'
                : remainingSec <= 7
                  ? 'var(--warning)'
                  : 'var(--tertiary)'
            const r = 15
            const circumference = 2 * Math.PI * r
            const dashOffset = circumference * (1 - remainingFrac)

            return (
              <div
                key={entry.id}
                className={`glass-card ${styles.card} ${entry.isPinned ? styles.cardPinned : ''}`}
                onClick={() => snap && handleCopyCode(entry, snap.code)}
              >
                <div className={styles.cardTop}>
                  <IssuerAvatar issuer={entry.issuer} />
                  <div className={styles.issuerMeta}>
                    <div className={styles.issuerName}>{entry.title || entry.issuer}</div>
                    <div className={styles.accountLabel}>{entry.accountLabel || entry.category}</div>
                  </div>
                  <span className="badge badge-info" style={{ fontSize: '0.68rem' }}>
                    {entry.category}
                  </span>
                </div>

                <div className={styles.codeRow}>
                  <div>
                    <span className={styles.codeValue}>
                      {snap ? formatCode(snap.code) : '••• •••'}
                    </span>
                    {snap && remainingSec <= 5 && (
                      <span className={styles.nextCode} title="Next code">
                        → {formatCode(snap.nextCode)}
                      </span>
                    )}
                  </div>

                  <div className={styles.ringWrap}>
                    <svg width="36" height="36" viewBox="0 0 36 36">
                      <circle
                        cx="18"
                        cy="18"
                        r={r}
                        fill="none"
                        stroke="rgba(148,163,184,0.18)"
                        strokeWidth="3"
                      />
                      <circle
                        cx="18"
                        cy="18"
                        r={r}
                        fill="none"
                        stroke={ringColor}
                        strokeWidth="3"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        strokeLinecap="round"
                        transform="rotate(-90 18 18)"
                      />
                    </svg>
                    <span className={styles.ringText} style={{ color: ringColor }}>
                      {remainingSec}
                    </span>
                  </div>
                </div>

                <div className={styles.cardFooter}>
                  <span>{entry.sharedBy ? `Shared by ${entry.sharedBy}` : 'Click to copy'}</span>
                  {!entry.sharedBy && (
                    <div>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={(e) => {
                          e.stopPropagation()
                          setShareTarget({ type: 'totp', totp: entry })
                        }}
                        title="Share with teammate"
                      >
                        Share
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={(e) => handleTogglePin(e, entry)}
                        title={entry.isPinned ? 'Unpin' : 'Pin to top'}
                      >
                        {entry.isPinned ? '★ Pinned' : '☆ Pin'}
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={(e) => openEditModal(e, entry)}
                        title="Edit"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={(e) => handleDelete(e, entry)}
                        title="Delete"
                      >
                        🗑
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showAddModal && (
        <ModalOverlay onClose={() => setShowAddModal(false)}>
          <div
            className="glass-card"
            style={{ width: '100%', maxWidth: 440, padding: 'var(--space-5)', background: 'var(--surface-container)' }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 700 }}>
              {editingEntry ? `Edit ${editingEntry.title || editingEntry.issuer}` : 'Add 2FA Account'}
            </h3>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const f = e.dataTransfer.files?.[0]
                if (f) handleQrBlob(f)
              }}
              style={{
                border: '1px dashed rgba(129, 140, 248, 0.35)',
                borderRadius: 12,
                padding: '10px 12px',
                marginBottom: 10,
                background: 'rgba(129, 140, 248, 0.05)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.78rem', color: 'var(--on-surface-variant)' }}>
                Drop QR image or press <kbd>Ctrl+V</kbd>
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ fontSize: '0.72rem', padding: '4px 8px', minHeight: 'auto' }}
                  onClick={handlePasteFromClipboard}
                >
                  Paste QR
                </button>
                <label
                  className="btn btn-ghost"
                  style={{ fontSize: '0.72rem', padding: '4px 8px', minHeight: 'auto', cursor: 'pointer' }}
                >
                  Upload QR
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) handleQrBlob(f)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
            </div>
            <form onSubmit={handleSaveEntry} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className={styles.searchInput}
                placeholder="Paste otpauth://totp/... URI (optional)"
                value={uriInput}
                onChange={(e) => handleUriPaste(e.target.value)}
              />
              <input
                type="text"
                className={styles.searchInput}
                placeholder="Title (optional — defaults to Issuer)"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
              />
              <input
                type="text"
                className={styles.searchInput}
                placeholder="Issuer (for icon/logo, e.g. GitHub, AWS)"
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                required
              />
              <input
                type="text"
                className={styles.searchInput}
                placeholder="Account / Email (optional)"
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
              />
              <input
                type="text"
                className={styles.searchInput}
                placeholder={
                  editingEntry
                    ? 'New Base32 Secret (leave blank to keep current)'
                    : 'Base32 Secret (e.g. JBSWY3DPEHPK3PXP)'
                }
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                required={!editingEntry}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select
                  className={styles.searchInput}
                  style={{ colorScheme: 'dark' }}
                  value={entryCategory}
                  onChange={(e) => {
                    if (e.target.value === '__new__') {
                      const name = window.prompt('New project name:')?.trim()
                      if (name) handleCreateProject(name)
                      return
                    }
                    setEntryCategory(e.target.value)
                  }}
                >
                  {(projectNames.length > 0 ? projectNames : ['General']).map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                  <option value="__new__">+ Create new project...</option>
                </select>
                <select
                  className={styles.searchInput}
                  style={{ colorScheme: 'dark' }}
                  value={digits}
                  onChange={(e) => setDigits(Number(e.target.value) as 6 | 8)}
                >
                  <option value={6}>6 digits</option>
                  <option value={8}>8 digits</option>
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowAddModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Encrypting...' : 'Encrypt & Save'}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}

      {shareTarget && (
        <VaultShareModal
          target={shareTarget}
          members={shareableMembers}
          existingShares={sentShares}
          onClose={() => setShareTarget(null)}
          onShareCreated={(share) => setSentShares((prev) => [share, ...prev])}
          onShareRevoked={(id) => setSentShares((prev) => prev.filter((s) => s.id !== id))}
        />
      )}

      <VaultChangePassphraseModal
        open={showChangePassModal || mustChangePassphrase}
        forced={mustChangePassphrase}
        onClose={() => setShowChangePassModal(false)}
        onMetaUpdated={(nextVer) =>
          setMeta((prev) => (prev ? { ...prev, key_version: nextVer } : prev))
        }
      />
    </div>
  )
}
