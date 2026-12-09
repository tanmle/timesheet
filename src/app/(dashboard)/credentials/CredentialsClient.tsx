'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import styles from '../2fa/page.module.css'
import ModalOverlay from '@/components/ModalOverlay'
import VaultShareModal, { type ShareTarget } from '@/components/VaultShareModal'
import VaultChangePassphraseModal from '@/components/VaultChangePassphraseModal'
import {
  useVault,
  type UnlockedCredentialEntry,
} from '@/components/VaultContext'
import { decryptVaultBundle } from '@/utils/vaultDecrypt'
import {
  addTotpEntry,
  createTotpProject,
  initVault,
  saveVaultIdentityKeys,
  updateTotpEntry,
  type TotpProjectRecord,
} from '../2fa/actions'
import {
  addCredentialEntry,
  deleteCredentialEntry,
  logVaultAudit,
  toggleCredentialPin,
  updateCredentialEntry,
  type VaultAuditRecord,
  type VaultShareRecord,
  type ShareableMember,
} from './actions'
import type { VaultMetaRecord, EncryptedTotpRecord } from '../2fa/actions'
import type { EncryptedCredentialRecord } from './actions'
import {
  base32ToBytes,
  generateTotp,
  parseOtpAuthUri,
  type TotpAlgorithm,
  type TotpSnapshot,
} from '@/utils/totp'
import {
  decryptVaultText,
  deriveEcdhSharedKey,
  deriveVaultKey,
  encryptVaultText,
  generateIdentityKeyPair,
  generateRecoveryKey,
  generateStrongPassword,
  loadTodayVaultKey,
  normalizeRecoveryKey,
  randomSaltBase64,
  saveTodayVaultKey,
  VAULT_VERIFIER_PLAINTEXT,
} from '@/utils/vaultCrypto'
import { decodeQrFromBlob } from '@/utils/decodeQrImage'
import { getIssuerLogoUrl } from '@/utils/issuerLogo'

type FullVaultProps = {
  currentUserId: string
  meta: VaultMetaRecord | null
  totpEntries: EncryptedTotpRecord[]
  credentialEntries: EncryptedCredentialRecord[]
  projects: TotpProjectRecord[]
  receivedShares: VaultShareRecord[]
  sentShares: VaultShareRecord[]
  auditLogs: VaultAuditRecord[]
  members: ShareableMember[]
}

function issuerColor(name: string): string {
  const colors = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6']
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return colors[Math.abs(hash) % colors.length]
}

function CredAvatar({ url, title }: { url: string; title: string }) {
  const [failed, setFailed] = useState(false)
  let domainHint = title
  if (url) {
    try {
      domainHint = new URL(url.startsWith('http') ? url : `https://${url}`).hostname
    } catch {
      domainHint = url
    }
  }
  const logoUrl = getIssuerLogoUrl(domainHint) || getIssuerLogoUrl(title)

  if (!logoUrl || failed) {
    return (
      <div className={styles.issuerBadge} style={{ background: issuerColor(title) }}>
        {title.slice(0, 2).toUpperCase()}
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
        alt={title}
        width={26}
        height={26}
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth <= 16) setFailed(true)
        }}
        onError={() => setFailed(true)}
        style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: 6 }}
      />
    </div>
  )
}

export default function CredentialsClient({ initialData }: { initialData: FullVaultProps }) {
  const {
    vaultKey,
    mustChangePassphrase,
    entries: totpEntries,
    credentials,
    sharedCredentials,
    isUnlocked,
    unlockVault,
    setEntries,
    setCredentials,
    lockVault,
    touchActivity,
  } = useVault()

  const [meta, setMeta] = useState<VaultMetaRecord | null>(initialData.meta)
  const [projects, setProjects] = useState<TotpProjectRecord[]>(initialData.projects)
  const [sentShares, setSentShares] = useState<VaultShareRecord[]>(initialData.sentShares)
  const [auditLogs, setAuditLogs] = useState<VaultAuditRecord[]>(initialData.auditLogs)
  const [passphrase, setPassphrase] = useState('')
  const [confirmPassphrase, setConfirmPassphrase] = useState('')
  const [rememberToday, setRememberToday] = useState(true)
  const [busy, setBusy] = useState(false)
  const [generatedRecovery, setGeneratedRecovery] = useState<string | null>(null)
  const [useRecoveryMode, setUseRecoveryMode] = useState(false)
  const [recoveryInput, setRecoveryInput] = useState('')
  const [showChangePassModal, setShowChangePassModal] = useState(false)

  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<string>('All')
  const [creatingProject, setCreatingProject] = useState(false)
  const [newProjectName, setNewProjectName] = useState('')
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set())
  const [showAuditModal, setShowAuditModal] = useState(false)
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null)

  // Add/Edit Credential modal state
  const [showModal, setShowModal] = useState(false)
  const [editingCred, setEditingCred] = useState<UnlockedCredentialEntry | null>(null)
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [category, setCategory] = useState<string>(initialData.projects[0]?.name || 'General')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [notes, setNotes] = useState('')
  const [selectedTotpId, setSelectedTotpId] = useState<string>('')
  const [totpSecret, setTotpSecret] = useState('')
  const [totpIssuer, setTotpIssuer] = useState('')
  const [totpDigits, setTotpDigits] = useState<6 | 8>(6)
  const [totpPeriod, setTotpPeriod] = useState<15 | 30 | 60>(30)
  const [totpAlgorithm, setTotpAlgorithm] = useState<TotpAlgorithm>('SHA1')

  // Live 2FA codes keyed by totpEntryId (or shared credential id)
  const [totpSnaps, setTotpSnaps] = useState<Record<string, TotpSnapshot>>({})

  const refreshTotpSnaps = useCallback(async () => {
    if (!isUnlocked) return
    const tasks: Promise<readonly [string, TotpSnapshot] | null>[] = []
    for (const c of credentials) {
      if (!c.totpEntryId) continue
      const linked = totpEntries.find((t) => t.id === c.totpEntryId)
      if (!linked) continue
      tasks.push(
        generateTotp(linked.secret, {
          digits: linked.digits,
          period: linked.period,
          algorithm: linked.algorithm,
        })
          .then((s) => [c.id, s] as const)
          .catch(() => null)
      )
    }
    for (const sc of sharedCredentials) {
      if (!sc.sharedTotp) continue
      tasks.push(
        generateTotp(sc.sharedTotp.secret, {
          digits: sc.sharedTotp.digits,
          period: sc.sharedTotp.period,
          algorithm: sc.sharedTotp.algorithm,
        })
          .then((s) => [sc.id, s] as const)
          .catch(() => null)
      )
    }
    const results = await Promise.all(tasks)
    const next: Record<string, TotpSnapshot> = {}
    for (const r of results) if (r) next[r[0]] = r[1]
    setTotpSnaps(next)
  }, [isUnlocked, credentials, totpEntries, sharedCredentials])

  useEffect(() => {
    if (!isUnlocked) return
    refreshTotpSnaps()
    const id = setInterval(refreshTotpSnaps, 1000)
    return () => clearInterval(id)
  }, [isUnlocked, refreshTotpSnaps])

  const handleSetupVault = async (e: React.FormEvent) => {
    e.preventDefault()
    if (passphrase.length < 8) return toast.error('Passphrase must be at least 8 characters')
    if (passphrase !== confirmPassphrase) return toast.error('Passphrases do not match')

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
        user_id: initialData.currentUserId,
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
        userId: initialData.currentUserId,
        keyVersion: 1,
      })
      setPassphrase('')
      setConfirmPassphrase('')
      toast.success('Vault created! Save your Recovery Key now.')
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
        initialData.totpEntries,
        initialData.credentialEntries,
        initialData.receivedShares,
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
        userId: targetMeta.user_id || initialData.currentUserId,
        keyVersion: targetMeta.key_version ?? 1,
        mustChangePassphrase: forceChangePass,
      })
    },
    [initialData.totpEntries, initialData.credentialEntries, initialData.receivedShares, initialData.currentUserId, unlockVault]
  )

  useEffect(() => {
    const onSynced = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        meta?: VaultMetaRecord | null
        projects?: TotpProjectRecord[]
        sentShares?: VaultShareRecord[]
        auditLogs?: VaultAuditRecord[]
      }
      if (detail?.meta !== undefined) setMeta(detail.meta)
      if (detail?.projects) setProjects(detail.projects)
      if (detail?.sentShares) setSentShares(detail.sentShares)
      if (detail?.auditLogs) setAuditLogs(detail.auditLogs)
    }
    window.addEventListener('vault:synced', onSynced)
    return () => window.removeEventListener('vault:synced', onSynced)
  }, [])

  // Auto-unlock if user chose "Don't ask again today" earlier today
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
      if (rememberToday) {
        await saveTodayVaultKey(meta.user_id || initialData.currentUserId, key)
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

  const projectNames = useMemo(() => {
    const names = new Set<string>(projects.map((p) => p.name))
    for (const c of credentials) if (c.category) names.add(c.category)
    return Array.from(names).sort((a, b) => a.localeCompare(b))
  }, [projects, credentials])

  const handleCreateProject = async (nameRaw?: string) => {
    const name = (nameRaw ?? newProjectName).trim()
    if (!name) return
    try {
      const created = await createTotpProject(name)
      setProjects((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)))
      setCategory(created.name)
      setActiveTab(created.name)
      setNewProjectName('')
      setCreatingProject(false)
      toast.success(`Project "${created.name}" created`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create project')
    }
  }

  const openAdd = () => {
    setEditingCred(null)
    setTitle('')
    setUrl('')
    setCategory(activeTab !== 'All' && activeTab !== 'Shared' ? activeTab : projectNames[0] || 'General')
    setUsername('')
    setPassword('')
    setNotes('')
    setSelectedTotpId('')
    setTotpSecret('')
    setTotpIssuer('')
    setTotpDigits(6)
    setTotpPeriod(30)
    setTotpAlgorithm('SHA1')
    setShowModal(true)
  }

  const openEdit = (cred: UnlockedCredentialEntry) => {
    const linked = cred.totpEntryId ? totpEntries.find((t) => t.id === cred.totpEntryId) : undefined
    setEditingCred(cred)
    setTitle(cred.title)
    setUrl(cred.url)
    setCategory(cred.category || 'General')
    setUsername(cred.username)
    setPassword(cred.password)
    setNotes(cred.notes)
    setSelectedTotpId(cred.totpEntryId || '')
    setTotpSecret('')
    setTotpIssuer(linked?.issuer || cred.title)
    setTotpDigits(linked?.digits || 6)
    setTotpPeriod(linked?.period || 30)
    setTotpAlgorithm(linked?.algorithm || 'SHA1')
    setShowModal(true)
  }

  const handleQrOrUri = useCallback((val: string) => {
    if (!val.trim().toLowerCase().startsWith('otpauth://')) return
    try {
      const parsed = parseOtpAuthUri(val)
      setTotpSecret(parsed.secret)
      setTotpIssuer(parsed.issuer)
      setTotpDigits(parsed.digits)
      setTotpPeriod(parsed.period)
      setTotpAlgorithm(parsed.algorithm)
      if (!title) setTitle(parsed.issuer)
      if (!username && parsed.accountLabel) setUsername(parsed.accountLabel)
      toast.success(`Parsed 2FA for ${parsed.issuer}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid otpauth URI')
    }
  }, [title, username])

  useEffect(() => {
    if (!showModal) return
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            e.preventDefault()
            try {
              const decoded = await decodeQrFromBlob(file)
              handleQrOrUri(decoded)
            } catch (err) {
              toast.error(err instanceof Error ? err.message : 'Could not decode QR')
            }
            return
          }
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [showModal, handleQrOrUri])

  const handlePasteQrFromClipboard = async () => {
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read()
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'))
          if (imgType) {
            const blob = await item.getType(imgType)
            const decoded = await decodeQrFromBlob(blob)
            handleQrOrUri(decoded)
            return
          }
        }
      }
      const txt = await navigator.clipboard.readText()
      if (txt) {
        handleQrOrUri(txt)
        return
      }
      toast.info('No QR image or otpauth URI in clipboard')
    } catch {
      toast.info('Press Ctrl+V to paste QR image directly')
    }
  }

  const handleSaveCredential = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!vaultKey) return

    const cleanTotpSecret = totpSecret.trim() ? totpSecret.toUpperCase().replace(/[\s\-=]/g, '') : ''
    if (cleanTotpSecret) {
      try {
        base32ToBytes(cleanTotpSecret)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Invalid Base32 2FA secret')
        return
      }
    }

    setBusy(true)
    try {
      let linkedTotpId: string | null = selectedTotpId || null
      const effectiveIssuer = totpIssuer.trim() || title.trim()

      // Sync linked 2FA entry to totp_entries so it also appears in /2fa & Ctrl+K
      if (cleanTotpSecret) {
        const encTotp = await encryptVaultText(vaultKey, cleanTotpSecret)
        if (linkedTotpId) {
          const updatedTotp = await updateTotpEntry(linkedTotpId, {
            title: title.trim(),
            issuer: effectiveIssuer,
            accountLabel: username.trim(),
            category,
            digits: totpDigits,
            period: totpPeriod,
            algorithm: totpAlgorithm,
            ciphertext: encTotp.ciphertext,
            iv: encTotp.iv,
          })
          setEntries((prev) =>
            prev.map((t) =>
              t.id === linkedTotpId
                ? {
                    ...t,
                    title: updatedTotp.title || '',
                    issuer: updatedTotp.issuer,
                    accountLabel: updatedTotp.account_label,
                    category: updatedTotp.category,
                    secret: cleanTotpSecret,
                    digits: updatedTotp.digits,
                    period: updatedTotp.period,
                    algorithm: updatedTotp.algorithm,
                  }
                : t
            )
          )
        } else {
          const savedTotp = await addTotpEntry({
            title: title.trim(),
            issuer: effectiveIssuer,
            accountLabel: username.trim(),
            category,
            ciphertext: encTotp.ciphertext,
            iv: encTotp.iv,
            digits: totpDigits,
            period: totpPeriod,
            algorithm: totpAlgorithm,
          })
          linkedTotpId = savedTotp.id
          setEntries((prev) => [
            {
              id: savedTotp.id,
              title: savedTotp.title || '',
              issuer: savedTotp.issuer,
              accountLabel: savedTotp.account_label,
              category: savedTotp.category,
              secret: cleanTotpSecret,
              digits: savedTotp.digits,
              period: savedTotp.period,
              algorithm: savedTotp.algorithm,
              isPinned: savedTotp.is_pinned,
            },
            ...prev,
          ])
        }
      }

      const encCred = await encryptVaultText(
        vaultKey,
        JSON.stringify({ username: username.trim(), password, notes })
      )

      if (editingCred) {
        const updated = await updateCredentialEntry(editingCred.id, {
          title: title.trim(),
          url: url.trim(),
          category,
          ciphertext: encCred.ciphertext,
          iv: encCred.iv,
          totpEntryId: linkedTotpId,
        })
        setCredentials((prev) =>
          prev.map((c) =>
            c.id === editingCred.id
              ? {
                  ...c,
                  title: updated.title,
                  url: updated.url,
                  category: updated.category,
                  username: username.trim(),
                  password,
                  notes,
                  totpEntryId: updated.totp_entry_id,
                }
              : c
          )
        )
        toast.success(`Updated ${updated.title}`)
      } else {
        const saved = await addCredentialEntry({
          title: title.trim(),
          url: url.trim(),
          category,
          ciphertext: encCred.ciphertext,
          iv: encCred.iv,
          totpEntryId: linkedTotpId,
        })
        setCredentials((prev) => [
          {
            id: saved.id,
            title: saved.title,
            url: saved.url,
            category: saved.category,
            username: username.trim(),
            password,
            notes,
            totpEntryId: saved.totp_entry_id,
            isPinned: saved.is_pinned,
          },
          ...prev,
        ])
        toast.success(`Saved ${saved.title}`)
      }

      touchActivity()
      setShowModal(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save credential')
    } finally {
      setBusy(false)
    }
  }

  const copyField = async (
    cred: UnlockedCredentialEntry,
    value: string,
    label: string,
    auditAction?: 'copied_password' | 'copied_totp'
  ) => {
    touchActivity()
    await navigator.clipboard.writeText(value)
    toast.success(`Copied ${cred.title} ${label}`)
    if (cred.shareOwnerId && auditAction) {
      logVaultAudit(cred.shareOwnerId, auditAction, cred.title).catch(() => {})
    }
    setTimeout(() => {
      navigator.clipboard.writeText('').catch(() => {})
    }, 30_000)
  }

  const visibleList = useMemo(() => {
    const source = activeTab === 'Shared' ? sharedCredentials : credentials
    const q = search.trim().toLowerCase()
    return source.filter((c) => {
      if (activeTab !== 'All' && activeTab !== 'Shared' && c.category !== activeTab) return false
      if (!q) return true
      return (
        c.title.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.url.toLowerCase().includes(q)
      )
    })
  }, [activeTab, credentials, sharedCredentials, search])

  if (!meta) {
    return (
      <div className={`glass-card animate-fade-in-up ${styles.vaultBox}`}>
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>Create Your Vault</h2>
        <p className="text-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
          One zero-knowledge passphrase protects both your Credentials and 2FA codes.
        </p>
        <form onSubmit={handleSetupVault} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', color: 'var(--on-surface-variant)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={rememberToday}
              onChange={(e) => setRememberToday(e.target.checked)}
            />
            Don&apos;t ask again today (auto-locks at midnight)
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Creating Vault...' : 'Create Encrypted Vault'}
          </button>
        </form>
      </div>
    )
  }

  if (!isUnlocked) {
    const hasRecovery = Boolean(meta.recovery_salt && meta.recovery_ciphertext && meta.recovery_iv)
    return (
      <div className={`glass-card animate-fade-in-up ${styles.vaultBox}`}>
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
          {useRecoveryMode ? 'Recover Credentials Vault' : 'Unlock Credentials Vault'}
        </h2>
        <p className="text-muted" style={{ margin: 0, fontSize: '0.85rem' }}>
          {useRecoveryMode
            ? 'Enter your 24-character recovery key to unlock and set a new passphrase.'
            : `Enter your Vault passphrase to decrypt ${initialData.credentialEntries.length} credential(s) and ${initialData.totpEntries.length} 2FA code(s).`}
        </p>
        {useRecoveryMode ? (
          <form onSubmit={handleRecoveryUnlock} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
          <form onSubmit={handleUnlock} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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

  return (
    <div className={styles.wrap}>
      {generatedRecovery && (
        <div className="glass-card" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: 'var(--warning)' }}>Save your Recovery Key (shown once)</strong>
            <button type="button" className="btn btn-ghost" style={{ fontSize: '0.75rem', padding: '4px 8px' }} onClick={() => setGeneratedRecovery(null)}>
              I saved it
            </button>
          </div>
          <div className={styles.recoveryBox}>{generatedRecovery}</div>
        </div>
      )}

      <header className={styles.headerRow}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>Credentials Vault</h2>
          <p className="text-muted" style={{ fontSize: '0.82rem', margin: '4px 0 0' }}>
            Encrypted logins &amp; linked 2FA · Synced automatically with /2fa
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost" onClick={() => setShowAuditModal(true)}>
            Activity ({auditLogs.length})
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
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            + Add Credential
          </button>
        </div>
      </header>

      <div className={styles.toolbar}>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="Search title, username, or URL..."
          value={search}
          onChange={(e) => {
            touchActivity()
            setSearch(e.target.value)
          }}
        />
        <div className={styles.pills}>
          <button
            type="button"
            onClick={() => setActiveTab('All')}
            className={activeTab === 'All' ? 'btn btn-primary' : 'btn btn-ghost'}
            style={{ fontSize: '0.75rem', padding: '6px 12px', borderRadius: '999px', minHeight: 'auto' }}
          >
            All
          </button>
          {sharedCredentials.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('Shared')}
              className={activeTab === 'Shared' ? 'btn btn-primary' : 'btn btn-ghost'}
              style={{ fontSize: '0.75rem', padding: '6px 12px', borderRadius: '999px', minHeight: 'auto' }}
            >
              Shared with me ({sharedCredentials.length})
            </button>
          )}
          {projectNames.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setActiveTab(name)}
              className={activeTab === name ? 'btn btn-primary' : 'btn btn-ghost'}
              style={{ fontSize: '0.75rem', padding: '6px 12px', borderRadius: '999px', minHeight: 'auto' }}
            >
              {name}
            </button>
          ))}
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
                style={{ width: 130, minWidth: 110, padding: '5px 10px', fontSize: '0.78rem' }}
                placeholder="Project name..."
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-primary" style={{ fontSize: '0.72rem', padding: '5px 10px', minHeight: 'auto' }}>
                Add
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

      {visibleList.length === 0 ? (
        <div className="glass-card" style={{ padding: 'var(--space-6)', textAlign: 'center' }}>
          <p className="text-muted" style={{ margin: 0 }}>
            No credentials yet. Click &ldquo;+ Add Credential&rdquo; to store a login.
          </p>
        </div>
      ) : (
        <div className={styles.grid}>
          {visibleList.map((cred) => {
            const isRevealed = revealedIds.has(cred.id)
            const snap = totpSnaps[cred.id]
            const linkedTotp = cred.totpEntryId
              ? totpEntries.find((t) => t.id === cred.totpEntryId)
              : undefined

            return (
              <div
                key={cred.id}
                className={`glass-card ${styles.card} ${cred.isPinned ? styles.cardPinned : ''}`}
                style={{ cursor: 'default' }}
              >
                <div className={styles.cardTop}>
                  <CredAvatar url={cred.url} title={cred.title} />
                  <div className={styles.issuerMeta}>
                    <div className={styles.issuerName}>{cred.title}</div>
                    <div className={styles.accountLabel}>{cred.username || cred.url || cred.category}</div>
                  </div>
                  <span className="badge badge-info" style={{ fontSize: '0.68rem' }}>
                    {cred.sharedBy ? `From ${cred.sharedBy}` : cred.category}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                  {cred.username && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span className="text-muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {cred.username}
                      </span>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => copyField(cred, cred.username, 'username')}
                      >
                        Copy User
                      </button>
                    </div>
                  )}

                  {cred.password && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span className="tabular-nums" style={{ fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {isRevealed ? cred.password : '••••••••••••'}
                      </span>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          onClick={() =>
                            setRevealedIds((prev) => {
                              const next = new Set(prev)
                              if (next.has(cred.id)) next.delete(cred.id)
                              else next.add(cred.id)
                              return next
                            })
                          }
                        >
                          {isRevealed ? 'Hide' : 'Show'}
                        </button>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          onClick={() => copyField(cred, cred.password, 'password', 'copied_password')}
                        >
                          Copy Pass
                        </button>
                      </div>
                    </div>
                  )}

                  {snap && (
                    <div
                      onClick={() => copyField(cred, snap.code, '2FA code', 'copied_totp')}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'rgba(34, 197, 94, 0.08)',
                        border: '1px solid rgba(34, 197, 94, 0.25)',
                        cursor: 'pointer',
                      }}
                    >
                      <span className="tabular-nums" style={{ fontWeight: 800, letterSpacing: '0.1em', color: 'var(--tertiary)' }}>
                        {snap.code.slice(0, 3)} {snap.code.slice(3)}
                      </span>
                      <span className="tabular-nums text-muted" style={{ fontSize: '0.72rem' }}>
                        2FA · {snap.remainingSeconds}s (click)
                      </span>
                    </div>
                  )}
                </div>

                <div className={styles.cardFooter}>
                  <div>
                    {cred.url && (
                      <a
                        href={cred.url.startsWith('http') ? cred.url : `https://${cred.url}`}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.iconBtn}
                        style={{ textDecoration: 'none' }}
                      >
                        ↗ Open
                      </a>
                    )}
                  </div>
                  {!cred.sharedBy && (
                    <div>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => setShareTarget({ type: 'credential', credential: cred, linkedTotp: linkedTotp })}
                        title="Share with teammate"
                      >
                        Share
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={async () => {
                          const next = !cred.isPinned
                          setCredentials((prev) => prev.map((c) => (c.id === cred.id ? { ...c, isPinned: next } : c)))
                          await toggleCredentialPin(cred.id, next)
                        }}
                      >
                        {cred.isPinned ? '★' : '☆'}
                      </button>
                      <button type="button" className={styles.iconBtn} onClick={() => openEdit(cred)} title="Edit">
                        ✎
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={async () => {
                          if (!window.confirm(`Delete "${cred.title}"?`)) return
                          setCredentials((prev) => prev.filter((c) => c.id !== cred.id))
                          await deleteCredentialEntry(cred.id)
                          toast.success('Deleted')
                        }}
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

      {showModal && (
        <ModalOverlay onClose={() => setShowModal(false)}>
          <div className="glass-card" style={{ width: '100%', maxWidth: 460, padding: 'var(--space-5)', background: 'var(--surface-container)' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 700 }}>
              {editingCred ? `Edit ${editingCred.title}` : 'Add Credential'}
            </h3>
            <form onSubmit={handleSaveCredential} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className={styles.searchInput}
                placeholder="Title (e.g. AWS Production, Vercel)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <input
                type="text"
                className={styles.searchInput}
                placeholder="URL (e.g. https://console.aws.amazon.com)"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <select
                className={styles.searchInput}
                style={{ colorScheme: 'dark' }}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {(projectNames.length > 0 ? projectNames : ['General']).map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
              <input
                type="text"
                className={styles.searchInput}
                placeholder="Username / Email"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className={styles.searchInput}
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flexShrink: 0, fontSize: '0.78rem' }}
                  onClick={() => setPassword(generateStrongPassword(20))}
                >
                  Generate
                </button>
              </div>
              {totpEntries.length > 0 && (
                <select
                  className={styles.searchInput}
                  style={{ colorScheme: 'dark' }}
                  value={selectedTotpId}
                  onChange={(e) => setSelectedTotpId(e.target.value)}
                >
                  <option value="">Link existing 2FA: None (or enter new secret below)</option>
                  {totpEntries.map((t) => (
                    <option key={t.id} value={t.id}>
                      2FA: {t.title || t.issuer}
                      {t.accountLabel ? ` (${t.accountLabel})` : ''}
                    </option>
                  ))}
                </select>
              )}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={async (e) => {
                  e.preventDefault()
                  const f = e.dataTransfer.files?.[0]
                  if (f) {
                    try {
                      handleQrOrUri(await decodeQrFromBlob(f))
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : 'Could not decode QR')
                    }
                  }
                }}
                style={{ display: 'flex', gap: 6, alignItems: 'center' }}
              >
                <input
                  type="text"
                  className={styles.searchInput}
                  placeholder={
                    selectedTotpId
                      ? '2FA Secret (leave blank to keep linked 2FA, or paste new QR/URI)'
                      : 'New 2FA Secret / otpauth:// (or Ctrl+V / drop QR image)'
                  }
                  value={totpSecret}
                  onChange={(e) => {
                    const v = e.target.value
                    if (v.trim().toLowerCase().startsWith('otpauth://')) handleQrOrUri(v)
                    else setTotpSecret(v)
                  }}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flexShrink: 0, fontSize: '0.75rem' }}
                  onClick={handlePasteQrFromClipboard}
                  title="Paste QR image from clipboard"
                >
                  Paste QR
                </button>
                <label
                  className="btn btn-ghost"
                  style={{ flexShrink: 0, fontSize: '0.75rem', cursor: 'pointer' }}
                  title="Upload QR image"
                >
                  Upload QR
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (f) {
                        try {
                          handleQrOrUri(await decodeQrFromBlob(f))
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : 'Could not decode QR')
                        }
                      }
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
              <textarea
                className={styles.searchInput}
                rows={2}
                placeholder="Notes (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', color: 'var(--on-surface-variant)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={rememberToday}
              onChange={(e) => setRememberToday(e.target.checked)}
            />
            Don&apos;t ask again today (auto-locks at midnight)
          </label>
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
          members={initialData.members}
          existingShares={sentShares}
          onClose={() => setShareTarget(null)}
          onShareCreated={(share) => setSentShares((prev) => [share, ...prev])}
          onShareRevoked={(id) => setSentShares((prev) => prev.filter((s) => s.id !== id))}
        />
      )}

      {showAuditModal && (
        <ModalOverlay onClose={() => setShowAuditModal(false)}>
          <div className="glass-card" style={{ width: '100%', maxWidth: 460, padding: 'var(--space-5)', background: 'var(--surface-container)', maxHeight: '75vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Share &amp; Copy Activity</h3>
              <button type="button" className="btn btn-ghost" style={{ padding: '4px 8px', minHeight: 'auto' }} onClick={() => setShowAuditModal(false)}>✕</button>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-muted" style={{ fontSize: '0.85rem' }}>No activity recorded yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {auditLogs.map((log) => (
                  <div key={log.id} style={{ fontSize: '0.8rem', padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>
                      <strong>{log.actor_name}</strong> {log.action.replace('_', ' ')} <em>{log.target_title}</em>
                    </span>
                    <span className="text-muted" style={{ fontSize: '0.72rem', flexShrink: 0 }}>
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </ModalOverlay>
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
