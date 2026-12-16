'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
  createConfirm,
} from '@/components/liquid-glass/glass-dialog'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { Switch } from '@/components/liquid-glass/controls/Switch'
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

// Inline SVG icons (stroke-current, sized by liquid-glass controls)
function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  )
}

function KeyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4" />
      <path d="m21 2-9.6 9.6" />
      <circle cx="7.5" cy="15.5" r="5.5" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" />
      <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
    </svg>
  )
}

function PinIcon({ filled }: { filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  )
}

function EditIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 20h9" />
      <path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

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
      <div
        className="flex size-9 shrink-0 items-center justify-center rounded-[10px] text-xs font-extrabold text-white"
        style={{ background: issuerColor(issuer) }}
      >
        {issuer.slice(0, 2).toUpperCase()}
      </div>
    )
  }

  return (
    <div
      className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] p-1.5"
      style={{ background: 'rgba(255,255,255,0.92)' }}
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
        className="size-full rounded-md object-contain"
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

  // Add/edit form state
  const [uriInput, setUriInput] = useState('')
  const [titleInput, setTitleInput] = useState('')
  const [issuer, setIssuer] = useState('')
  const [accountLabel, setAccountLabel] = useState('')
  const [secretInput, setSecretInput] = useState('')
  const [entryCategory, setEntryCategory] = useState<string>(initialProjects[0]?.name || 'General')
  const [creatingInlineProject, setCreatingInlineProject] = useState(false)
  const [inlineProjectName, setInlineProjectName] = useState('')
  const [digits, setDigits] = useState<6 | 8>(6)
  const [period, setPeriod] = useState<15 | 30 | 60>(30)
  const [algorithm, setAlgorithm] = useState<TotpAlgorithm>('SHA1')

  // Alert confirm dialog state
  const [confirmPrompt, setConfirmPrompt] = useState<{ title: string; description: string } | null>(null)
  const confirm = useMemo(() => createConfirm(), [])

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

  const projectNames = useMemo(() => {
    const names = new Set<string>(projects.map((p) => p.name))
    for (const e of entries) {
      if (e.category) names.add(e.category)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b))
  }, [projects, entries])

  const openAddModal = () => {
    setEditingEntry(null)
    setUriInput('')
    setTitleInput('')
    setIssuer('')
    setAccountLabel('')
    setSecretInput('')
    setEntryCategory(category !== 'All' && category !== 'Shared' ? category : projectNames[0] || 'General')
    setCreatingInlineProject(false)
    setInlineProjectName('')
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
    setCreatingInlineProject(false)
    setInlineProjectName('')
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
    setConfirmPrompt({
      title: `Delete ${entry.title || entry.issuer}?`,
      description: 'This 2FA account will be permanently removed from your vault.',
    })
    if (!(await confirm())) return
    setEntries((prev) => prev.filter((item) => item.id !== entry.id))
    try {
      await deleteTotpEntry(entry.id)
      toast.success('Deleted')
    } catch {
      toast.error('Failed to delete')
    }
  }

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
      setInlineProjectName('')
      setCreatingInlineProject(false)
      toast.success(`Project "${created.name}" created`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create project')
    }
  }

  const handleDeleteProject = async (e: React.MouseEvent, proj: TotpProjectRecord) => {
    e.stopPropagation()
    setConfirmPrompt({
      title: `Delete "${proj.name}"?`,
      description: 'Existing 2FA cards will remain in your vault.',
    })
    if (!(await confirm())) return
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

  const tabOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [{ value: 'All', label: 'All' }]
    if (sharedEntries.length > 0) {
      opts.push({ value: 'Shared', label: `Shared (${sharedEntries.length})` })
    }
    for (const name of projectNames) {
      opts.push({ value: name, label: name })
    }
    return opts
  }, [sharedEntries.length, projectNames])

  const activeDeletableProject = useMemo(
    () => projects.find((p) => p.name === category) ?? null,
    [projects, category]
  )

  const categoryOptions = useMemo(() => {
    const base = (projectNames.length > 0 ? projectNames : ['General']).map((name) => ({
      value: name,
      label: name,
    }))
    return [...base, { value: '__new__', label: '+ Create new project…' }]
  }, [projectNames])

  const digitOptions = useMemo(
    () => [
      { value: '6', label: '6 digits' },
      { value: '8', label: '8 digits' },
    ],
    []
  )

  // 1. First-time setup
  if (!meta) {
    return (
      <div className="mx-auto mt-[4vh] flex max-w-md flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        <div>
          <h2 className="m-0 text-xl font-extrabold">Create Your 2FA Vault</h2>
          <p className="mt-1 mb-0 text-sm text-[var(--on-surface-variant)]">
            Zero-knowledge AES-256-GCM encryption. Your secrets are encrypted in your browser before touching the database.
          </p>
        </div>
        <form onSubmit={handleSetupVault} className="flex flex-col gap-3">
          <GlassInput
            type="password"
            size="lg"
            material="clear"
            className="w-full"
            placeholder="Master passphrase (min 8 chars)"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            required
          />
          <GlassInput
            type="password"
            size="lg"
            material="clear"
            className="w-full"
            placeholder="Confirm passphrase"
            value={confirmPassphrase}
            onChange={(e) => setConfirmPassphrase(e.target.value)}
            required
          />
          <GlassButton
            type="submit"
            size="lg"
            material="tinted"
            className="w-full bg-indigo-600 !text-white"
            disabled={busy}
          >
            {busy ? 'Creating Vault…' : 'Create Encrypted Vault'}
          </GlassButton>
        </form>
      </div>
    )
  }

  // 2. Locked state
  if (!isUnlocked) {
    const hasRecovery = Boolean(meta.recovery_salt && meta.recovery_ciphertext && meta.recovery_iv)
    return (
      <div className="mx-auto mt-[4vh] flex max-w-md flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        <div>
          <h2 className="m-0 text-xl font-extrabold">
            {useRecoveryMode ? 'Recover 2FA Vault' : 'Unlock 2FA Vault'}
          </h2>
          <p className="mt-1 mb-0 text-sm text-[var(--on-surface-variant)]">
            {useRecoveryMode
              ? 'Enter your 24-character recovery key to unlock and set a new passphrase.'
              : `Enter your vault passphrase to decrypt your ${initialEncryptedEntries.length} authenticator(s) locally.`}
          </p>
        </div>

        {useRecoveryMode ? (
          <form onSubmit={handleRecoveryUnlock} className="flex flex-col gap-3">
            <GlassInput
              type="text"
              size="lg"
              material="clear"
              className="w-full"
              inputClassName="font-mono tracking-wider"
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              value={recoveryInput}
              onChange={(e) => setRecoveryInput(e.target.value)}
              autoFocus
              required
            />
            <GlassButton
              type="submit"
              size="lg"
              material="tinted"
              className="w-full bg-indigo-600 !text-white"
              disabled={busy}
            >
              {busy ? 'Recovering…' : 'Unlock with Recovery Key'}
            </GlassButton>
            <GlassButton
              type="button"
              size="md"
              material="clear"
              className="w-full"
              onClick={() => setUseRecoveryMode(false)}
              disabled={busy}
            >
              Back to Passphrase
            </GlassButton>
          </form>
        ) : (
          <form onSubmit={handleUnlock} className="flex flex-col gap-3">
            <GlassInput
              type="password"
              size="lg"
              material="clear"
              className="w-full"
              placeholder="Vault passphrase"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoFocus
              required
            />
            <div className="py-1">
              <Checkbox
                checked={rememberToday}
                onChange={setRememberToday}
                size="sm"
                label="Don't ask again today (auto-locks at midnight)"
              />
            </div>
            <GlassButton
              type="submit"
              size="lg"
              material="tinted"
              className="w-full bg-indigo-600 !text-white"
              disabled={busy}
            >
              {busy ? 'Decrypting…' : 'Unlock Vault'}
            </GlassButton>
            {hasRecovery && (
              <GlassButton
                type="button"
                size="md"
                material="clear"
                className="w-full"
                onClick={() => setUseRecoveryMode(true)}
              >
                Forgot passphrase? Use Recovery Key
              </GlassButton>
            )}
          </form>
        )}

        <div className="border-t border-white/10 pt-3 flex justify-center">
          <GlassButton
            asChild
            size="md"
            material="clear"
            icon={<DownloadIcon />}
            iconPosition="start"
          >
            <a
              href="https://github.com/tanmle/timesheet/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
            >
              Download MyDay Vault for Windows
            </a>
          </GlassButton>
        </div>
      </div>
    )
  }

  // 3. Unlocked Vault
  return (
    <div className="flex flex-col gap-5 pb-24">
      {generatedRecovery && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/[0.06] p-4">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm text-[var(--warning)]">Save your Recovery Key (shown once)</strong>
            <GlassButton size="md" material="clear" onClick={() => setGeneratedRecovery(null)}>
              I saved it
            </GlassButton>
          </div>
          <div className="break-all rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-center font-mono text-sm tracking-wider text-[var(--warning)]">
            {generatedRecovery}
          </div>
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-xl font-bold">2FA Authenticator</h2>
          <p className="mt-1 mb-0 text-[13px] text-[var(--on-surface-variant)]">
            Click any card to copy · Press <kbd>Ctrl+K</kbd> anywhere to quick-copy
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex h-10 items-center px-2"
            title="Clear clipboard 30s after copying a code"
          >
            <Switch
              checked={autoClearClipboard}
              onChange={setAutoClearClipboard}
              size="sm"
              label="Auto-clear"
            />
          </div>

          <GlassButtonGroup aria-label="Vault controls" size="md" material="clear">
            <GlassButtonGroupItem onClick={() => setShowChangePassModal(true)}>
              <KeyIcon />
              Passphrase
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem asChild>
              <a
                href="https://github.com/tanmle/timesheet/releases/latest"
                target="_blank"
                rel="noopener noreferrer"
                title="Download MyDay Vault for Windows"
              >
                <DownloadIcon />
                Windows App
              </a>
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem onClick={lockVault} aria-label="Lock vault">
              <LockIcon />
              Lock
            </GlassButtonGroupItem>
          </GlassButtonGroup>

          <GlassButton
            size="md"
            material="tinted"
            className="bg-indigo-600 !text-white"
            icon={<PlusIcon />}
            iconPosition="start"
            onClick={openAddModal}
          >
            Add 2FA
          </GlassButton>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <GlassInput
          size="md"
          material="clear"
          className="min-w-[220px] flex-1"
          start={<SearchIcon />}
          placeholder="Search issuer or account..."
          value={search}
          onChange={(e) => {
            touchActivity()
            setSearch(e.target.value)
          }}
        />

        <div className="flex flex-wrap items-center gap-2">
          <GlassTabs
            aria-label="Filter by project"
            size="md"
            value={category}
            onValueChange={setCategory}
            options={tabOptions}
          />

          {activeDeletableProject && (
            <GlassButton
              size="md"
              material="clear"
              className="w-10 !px-0"
              aria-label={`Delete project ${activeDeletableProject.name}`}
              title={`Delete project ${activeDeletableProject.name}`}
              icon={<TrashIcon />}
              onClick={(e) => handleDeleteProject(e, activeDeletableProject)}
            />
          )}

          {creatingProject ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleCreateProject()
              }}
              className="flex items-center gap-2"
            >
              <GlassInput
                size="md"
                material="clear"
                className="w-40"
                placeholder="Project name..."
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                autoFocus
              />
              <GlassButton
                type="submit"
                size="md"
                material="tinted"
                className="bg-indigo-600 !text-white"
              >
                Add
              </GlassButton>
              <GlassButton
                type="button"
                size="md"
                material="clear"
                className="w-10 !px-0"
                aria-label="Cancel new project"
                icon={<CloseIcon />}
                onClick={() => {
                  setCreatingProject(false)
                  setNewProjectName('')
                }}
              />
            </form>
          ) : (
            <GlassButton
              size="md"
              material="clear"
              icon={<PlusIcon />}
              iconPosition="start"
              onClick={() => setCreatingProject(true)}
            >
              New Project
            </GlassButton>
          )}
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
          <p className="m-0 text-sm text-[var(--on-surface-variant)]">
            {entries.length === 0
              ? 'No 2FA accounts yet. Click "Add 2FA" to add your first one.'
              : 'No matching accounts.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-4">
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
                onClick={() => snap && handleCopyCode(entry, snap.code)}
                className={`relative flex cursor-pointer flex-col gap-3 rounded-2xl border p-4 transition duration-150 hover:-translate-y-0.5 hover:border-indigo-400/40 ${
                  entry.isPinned
                    ? 'border-indigo-400/35 bg-indigo-500/[0.06]'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <IssuerAvatar issuer={entry.issuer} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold">{entry.title || entry.issuer}</div>
                    <div className="truncate text-xs text-[var(--on-surface-variant)]">
                      {entry.accountLabel || entry.category}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-[var(--on-surface-variant)]">
                    {entry.category}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[1.85rem] font-extrabold tracking-[0.12em] tabular-nums text-[var(--on-surface)]">
                      {snap ? formatCode(snap.code) : '••• •••'}
                    </span>
                    {snap && remainingSec <= 5 && (
                      <span
                        className="ml-2 text-xs font-bold tabular-nums text-[var(--warning)]"
                        title="Next code"
                      >
                        → {formatCode(snap.nextCode)}
                      </span>
                    )}
                  </div>

                  <div className="relative flex size-9 shrink-0 items-center justify-center">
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
                    <span
                      className="absolute text-[11px] font-bold tabular-nums"
                      style={{ color: ringColor }}
                    >
                      {remainingSec}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-[var(--on-surface-variant)]">
                  <span>{entry.sharedBy ? `Shared by ${entry.sharedBy}` : 'Click to copy'}</span>
                  {!entry.sharedBy && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <GlassButtonGroup
                        aria-label={`Actions for ${entry.title || entry.issuer}`}
                        size="sm"
                        material="clear"
                      >
                        <GlassButtonGroupItem
                          aria-label="Share with teammate"
                          title="Share with teammate"
                          onClick={(e) => {
                            e.stopPropagation()
                            setShareTarget({ type: 'totp', totp: entry })
                          }}
                        >
                          <ShareIcon />
                        </GlassButtonGroupItem>
                        <GlassButtonGroupItem
                          aria-label={entry.isPinned ? 'Unpin' : 'Pin to top'}
                          title={entry.isPinned ? 'Unpin' : 'Pin to top'}
                          onClick={(e) => handleTogglePin(e, entry)}
                        >
                          <PinIcon filled={entry.isPinned} />
                        </GlassButtonGroupItem>
                        <GlassButtonGroupItem
                          aria-label="Edit account"
                          title="Edit"
                          onClick={(e) => openEditModal(e, entry)}
                        >
                          <EditIcon />
                        </GlassButtonGroupItem>
                        <GlassButtonGroupSeparator />
                        <GlassButtonGroupItem
                          aria-label="Delete account"
                          title="Delete"
                          onClick={(e) => handleDelete(e, entry)}
                        >
                          <TrashIcon />
                        </GlassButtonGroupItem>
                      </GlassButtonGroup>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add / Edit 2FA Dialog */}
      <GlassDialog open={showAddModal} onOpenChange={setShowAddModal}>
        <GlassDialogContent>
          <GlassDialogTitle>
            {editingEntry ? `Edit ${editingEntry.title || editingEntry.issuer}` : 'Add 2FA Account'}
          </GlassDialogTitle>

          <div className="min-h-0 flex-1 overflow-y-auto flex flex-col gap-3 pr-0.5">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const f = e.dataTransfer.files?.[0]
                if (f) handleQrBlob(f)
              }}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-indigo-400/35 bg-indigo-500/[0.05] px-3 py-2.5"
            >
              <span className="text-xs text-[var(--on-surface-variant)]">
                Drop QR image or press <kbd>Ctrl+V</kbd>
              </span>
              <div className="flex items-center gap-2">
                <GlassButton size="sm" material="clear" onClick={handlePasteFromClipboard}>
                  Paste QR
                </GlassButton>
                <GlassButton asChild size="sm" material="clear">
                  <label className="cursor-pointer">
                    Upload QR
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) handleQrBlob(f)
                        e.target.value = ''
                      }}
                    />
                  </label>
                </GlassButton>
              </div>
            </div>

            <form id="totp-entry-form" onSubmit={handleSaveEntry} className="flex flex-col gap-2.5">
              <GlassInput
                size="md"
                material="clear"
                className="w-full"
                placeholder="Paste otpauth://totp/... URI (optional)"
                value={uriInput}
                onChange={(e) => handleUriPaste(e.target.value)}
              />
              <GlassInput
                size="md"
                material="clear"
                className="w-full"
                placeholder="Title (optional — defaults to Issuer)"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
              />
              <GlassInput
                size="md"
                material="clear"
                className="w-full"
                placeholder="Issuer (for icon/logo, e.g. GitHub, AWS)"
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                required
              />
              <GlassInput
                size="md"
                material="clear"
                className="w-full"
                placeholder="Account / Email (optional)"
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
              />
              <GlassInput
                size="md"
                material="clear"
                className="w-full"
                placeholder={
                  editingEntry
                    ? 'New Base32 Secret (leave blank to keep current)'
                    : 'Base32 Secret (e.g. JBSWY3DPEHPK3PXP)'
                }
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                required={!editingEntry}
              />

              <div className="grid grid-cols-2 gap-2">
                <GlassSelect
                  label="Project"
                  className="w-full"
                  options={categoryOptions}
                  value={entryCategory}
                  onValueChange={(val) => {
                    if (val === '__new__') {
                      setCreatingInlineProject(true)
                    } else if (val) {
                      setEntryCategory(val)
                    }
                  }}
                />
                <GlassSelect
                  label="Digits"
                  className="w-full"
                  options={digitOptions}
                  value={String(digits)}
                  onValueChange={(val) => {
                    if (val === '6' || val === '8') setDigits(Number(val) as 6 | 8)
                  }}
                />
              </div>

              {creatingInlineProject && (
                <div className="flex items-center gap-2 pt-1">
                  <GlassInput
                    size="md"
                    material="clear"
                    className="flex-1"
                    placeholder="New project name..."
                    value={inlineProjectName}
                    onChange={(e) => setInlineProjectName(e.target.value)}
                    autoFocus
                  />
                  <GlassButton
                    type="button"
                    size="md"
                    material="tinted"
                    className="bg-indigo-600 !text-white"
                    onClick={() => handleCreateProject(inlineProjectName)}
                  >
                    Create
                  </GlassButton>
                  <GlassButton
                    type="button"
                    size="md"
                    material="clear"
                    className="w-10 !px-0"
                    aria-label="Cancel new project"
                    icon={<CloseIcon />}
                    onClick={() => {
                      setCreatingInlineProject(false)
                      setInlineProjectName('')
                    }}
                  />
                </div>
              )}
            </form>
          </div>

          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassButton
              type="submit"
              form="totp-entry-form"
              size="lg"
              material="tinted"
              className="bg-indigo-600 !text-white"
              disabled={busy}
            >
              {busy ? 'Encrypting…' : 'Encrypt & Save'}
            </GlassButton>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Alert Confirm Dialog */}
      <GlassDialog alert controller={confirm.controller}>
        <GlassDialogContent>
          <GlassDialogTitle>{confirmPrompt?.title ?? 'Confirm Delete'}</GlassDialogTitle>
          {confirmPrompt?.description && (
            <GlassDialogDescription>{confirmPrompt.description}</GlassDialogDescription>
          )}
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              Delete
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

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
