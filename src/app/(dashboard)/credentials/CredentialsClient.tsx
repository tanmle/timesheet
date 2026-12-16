'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassTabs,
} from '@/components/liquid-glass'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import VaultChangePassphraseModal from '@/components/VaultChangePassphraseModal'
import {
  useVault,
  type UnlockedCredentialEntry,
} from '@/components/VaultContext'
import VaultShareModal, { type ShareTarget } from '@/components/VaultShareModal'
import { decodeQrFromBlob } from '@/utils/decodeQrImage'
import { getIssuerLogoUrl } from '@/utils/issuerLogo'
import {
  base32ToBytes,
  generateTotp,
  parseOtpAuthUri,
  type TotpAlgorithm,
  type TotpSnapshot,
} from '@/utils/totp'
import {
  decryptVaultText,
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
import { decryptVaultBundle } from '@/utils/vaultDecrypt'
import {
  addTotpEntry,
  createTotpProject,
  initVault,
  saveVaultIdentityKeys,
  updateTotpEntry,
  type EncryptedTotpRecord,
  type TotpProjectRecord,
  type VaultMetaRecord,
} from '../2fa/actions'
import {
  addCredentialEntry,
  deleteCredentialEntry,
  logVaultAudit,
  toggleCredentialPin,
  updateCredentialEntry,
  type EncryptedCredentialRecord,
  type ShareableMember,
  type VaultAuditRecord,
  type VaultShareRecord,
} from './actions'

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

const NO_TOTP_VALUE = '__none__'

function LockIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

function KeyIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="7.5" cy="15.5" r="5.5" />
      <path d="m21 2-9.6 9.6" />
      <path d="m15.5 7.5 3 3L22 7l-3-3" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  )
}

function ActivityIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  )
}

function EyeIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </svg>
  )
}

function ExternalLinkIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" />
      <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
    </svg>
  )
}

function StarIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={filled ? 'text-amber-400' : undefined}
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  )
}

function EditIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  )
}

function QrCodeIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="5" height="5" x="3" y="3" rx="1" />
      <rect width="5" height="5" x="16" y="3" rx="1" />
      <rect width="5" height="5" x="3" y="16" rx="1" />
      <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
      <path d="M21 21v.01" />
      <path d="M12 7v3a2 2 0 0 1-2 2H7" />
      <path d="M3 12h.01" />
      <path d="M12 3h.01" />
      <path d="M12 16v.01" />
      <path d="M16 12h1" />
      <path d="M21 12v.01" />
      <path d="M12 21v-1" />
    </svg>
  )
}

function UploadIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" x2="12" y1="3" y2="15" />
    </svg>
  )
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
      <div
        className="flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
        style={{ background: issuerColor(title) }}
      >
        {title.slice(0, 2).toUpperCase()}
      </div>
    )
  }

  return (
    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/90 p-1.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoUrl}
        alt={title}
        width={28}
        height={28}
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth <= 16) setFailed(true)
        }}
        onError={() => setFailed(true)}
        className="size-full rounded-md object-contain"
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
  const [deleteTarget, setDeleteTarget] = useState<UnlockedCredentialEntry | null>(null)

  const qrFileInputRef = useRef<HTMLInputElement | null>(null)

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

  const tabOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [{ value: 'All', label: 'All' }]
    if (sharedCredentials.length > 0) {
      opts.push({ value: 'Shared', label: `Shared with me (${sharedCredentials.length})` })
    }
    for (const name of projectNames) {
      opts.push({ value: name, label: name })
    }
    return opts
  }, [sharedCredentials.length, projectNames])

  const categoryOptions = useMemo(() => {
    const names = projectNames.length > 0 ? projectNames : ['General']
    return names.map((name) => ({ value: name, label: name }))
  }, [projectNames])

  const totpOptions = useMemo(() => {
    return [
      { value: NO_TOTP_VALUE, label: 'None (or enter new secret below)' },
      ...totpEntries.map((t) => ({
        value: t.id,
        label: `2FA: ${t.title || t.issuer}${t.accountLabel ? ` (${t.accountLabel})` : ''}`,
      })),
    ]
  }, [totpEntries])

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

  const handleQrOrUri = useCallback(
    (val: string) => {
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
    },
    [title, username]
  )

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

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    setCredentials((prev) => prev.filter((c) => c.id !== target.id))
    try {
      await deleteCredentialEntry(target.id)
      toast.success(`Deleted ${target.title}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete credential')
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
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        <div className="mb-4 flex flex-col gap-1">
          <h2 className="text-xl font-bold tracking-tight">Create Your Vault</h2>
          <p className="text-sm opacity-65">
            One zero-knowledge passphrase protects both your Credentials and 2FA codes.
          </p>
        </div>
        <form onSubmit={handleSetupVault} className="flex flex-col gap-3">
          <GlassInput
            type="password"
            size="lg"
            placeholder="Master passphrase (min 8 chars)"
            value={passphrase}
            onValueChange={setPassphrase}
            clearable={false}
            className="w-full"
            required
          />
          <GlassInput
            type="password"
            size="lg"
            placeholder="Confirm passphrase"
            value={confirmPassphrase}
            onValueChange={setConfirmPassphrase}
            clearable={false}
            className="w-full"
            required
          />
          <div className="py-1">
            <Checkbox
              size="sm"
              checked={rememberToday}
              onChange={setRememberToday}
              label="Don't ask again today (auto-locks at midnight)"
            />
          </div>
          <GlassButton
            type="submit"
            material="tinted"
            size="lg"
            className="w-full bg-emerald-600 !text-white"
            disabled={busy}
          >
            {busy ? 'Creating Vault...' : 'Create Encrypted Vault'}
          </GlassButton>
        </form>
      </div>
    )
  }

  if (!isUnlocked) {
    const hasRecovery = Boolean(meta.recovery_salt && meta.recovery_ciphertext && meta.recovery_iv)
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        <div className="mb-4 flex flex-col gap-1">
          <h2 className="text-xl font-bold tracking-tight">
            {useRecoveryMode ? 'Recover Credentials Vault' : 'Unlock Credentials Vault'}
          </h2>
          <p className="text-sm opacity-65">
            {useRecoveryMode
              ? 'Enter your 24-character recovery key to unlock and set a new passphrase.'
              : `Enter your Vault passphrase to decrypt ${initialData.credentialEntries.length} credential(s) and ${initialData.totpEntries.length} 2FA code(s).`}
          </p>
        </div>
        {useRecoveryMode ? (
          <form onSubmit={handleRecoveryUnlock} className="flex flex-col gap-3">
            <GlassInput
              type="text"
              size="lg"
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              value={recoveryInput}
              onValueChange={setRecoveryInput}
              inputClassName="font-mono tracking-wider"
              className="w-full"
              autoFocus
              required
            />
            <GlassButton
              type="submit"
              material="tinted"
              size="lg"
              className="w-full bg-emerald-600 !text-white"
              disabled={busy}
            >
              {busy ? 'Recovering...' : 'Unlock with Recovery Key'}
            </GlassButton>
            <GlassButton
              type="button"
              material="clear"
              size="lg"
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
              placeholder="Vault passphrase"
              value={passphrase}
              onValueChange={setPassphrase}
              clearable={false}
              className="w-full"
              autoFocus
              required
            />
            <div className="py-1">
              <Checkbox
                size="sm"
                checked={rememberToday}
                onChange={setRememberToday}
                label="Don't ask again today (auto-locks at midnight)"
              />
            </div>
            <GlassButton
              type="submit"
              material="tinted"
              size="lg"
              className="w-full bg-emerald-600 !text-white"
              disabled={busy}
            >
              {busy ? 'Decrypting...' : 'Unlock Vault'}
            </GlassButton>
            {hasRecovery && (
              <GlassButton
                type="button"
                material="clear"
                size="lg"
                className="w-full"
                onClick={() => setUseRecoveryMode(true)}
              >
                Forgot passphrase? Use Recovery Key
              </GlassButton>
            )}
          </form>
        )}
        <div className="mt-4 border-t border-white/10 pt-3 text-center">
          <a
            href="https://github.com/tanmle/timesheet/releases/latest"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs opacity-65 transition-opacity hover:opacity-100"
          >
            <span className="size-3.5 inline-flex"><DownloadIcon /></span>
            Download MyDay Vault for Windows
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      {generatedRecovery && (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm font-semibold text-amber-300">
              Save your Recovery Key (shown once)
            </strong>
            <GlassButton
              type="button"
              material="clear"
              size="sm"
              onClick={() => setGeneratedRecovery(null)}
            >
              I saved it
            </GlassButton>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 font-mono text-sm tracking-wider break-all select-all">
            {generatedRecovery}
          </div>
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Credentials Vault</h2>
          <p className="mt-0.5 text-xs opacity-65">
            Encrypted logins &amp; linked 2FA · Synced automatically with /2fa
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GlassButtonGroup material="clear" size="md" aria-label="Vault utilities">
            <GlassButtonGroupItem onClick={() => setShowAuditModal(true)}>
              <ActivityIcon />
              <span>Activity ({auditLogs.length})</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem onClick={() => setShowChangePassModal(true)}>
              <KeyIcon />
              <span>Passphrase</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem asChild>
              <a
                href="https://github.com/tanmle/timesheet/releases/latest"
                target="_blank"
                rel="noopener noreferrer"
                title="Download MyDay Vault for Windows"
              >
                <DownloadIcon />
                <span>Windows App</span>
              </a>
            </GlassButtonGroupItem>
          </GlassButtonGroup>
          <GlassButton
            type="button"
            material="clear"
            size="md"
            icon={<LockIcon />}
            iconPosition="start"
            onClick={lockVault}
          >
            Lock
          </GlassButton>
          <GlassButton
            type="button"
            material="tinted"
            size="md"
            className="bg-emerald-600 !text-white"
            icon={<PlusIcon />}
            iconPosition="start"
            onClick={openAdd}
          >
            Add Credential
          </GlassButton>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <GlassInput
          type="text"
          size="md"
          start={<SearchIcon />}
          placeholder="Search title, username, or URL..."
          value={search}
          onValueChange={(val) => {
            touchActivity()
            setSearch(val)
          }}
          className="w-full sm:w-72"
        />
        <div className="flex flex-wrap items-center gap-2">
          <GlassTabs
            aria-label="Filter credentials by project"
            size="md"
            value={activeTab}
            onValueChange={setActiveTab}
            options={tabOptions}
          />
          {creatingProject ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleCreateProject()
              }}
              className="inline-flex items-center gap-2"
            >
              <GlassInput
                type="text"
                size="md"
                className="w-40"
                placeholder="Project name..."
                value={newProjectName}
                onValueChange={setNewProjectName}
                autoFocus
              />
              <GlassButton
                type="submit"
                material="tinted"
                size="md"
                className="bg-indigo-600 !text-white"
              >
                Add
              </GlassButton>
              <GlassButton
                type="button"
                material="clear"
                size="md"
                onClick={() => {
                  setCreatingProject(false)
                  setNewProjectName('')
                }}
              >
                Cancel
              </GlassButton>
            </form>
          ) : (
            <GlassButton
              type="button"
              material="clear"
              size="md"
              icon={<PlusIcon />}
              iconPosition="start"
              onClick={() => setCreatingProject(true)}
            >
              New Project
            </GlassButton>
          )}
        </div>
      </div>

      {visibleList.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
          <p className="text-sm opacity-65">
            No credentials yet. Click &ldquo;Add Credential&rdquo; to store a login.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visibleList.map((cred) => {
            const isRevealed = revealedIds.has(cred.id)
            const snap = totpSnaps[cred.id]
            const linkedTotp = cred.totpEntryId
              ? totpEntries.find((t) => t.id === cred.totpEntryId)
              : undefined

            return (
              <div
                key={cred.id}
                className={`flex flex-col gap-3 rounded-2xl border p-4 transition-colors ${
                  cred.isPinned
                    ? 'border-amber-400/35 bg-amber-500/[0.04]'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <CredAvatar url={cred.url} title={cred.title} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{cred.title}</div>
                      <div className="truncate text-xs opacity-60">
                        {cred.username || cred.url || cred.category}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium opacity-80">
                    {cred.sharedBy ? `From ${cred.sharedBy}` : cred.category}
                  </span>
                </div>

                <div className="flex flex-col gap-2 text-xs">
                  {cred.username && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate opacity-75">{cred.username}</span>
                      <GlassButton
                        type="button"
                        material="clear"
                        size="sm"
                        icon={<CopyIcon />}
                        iconPosition="start"
                        onClick={() => copyField(cred, cred.username, 'username')}
                      >
                        Copy
                      </GlassButton>
                    </div>
                  )}

                  {cred.password && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-mono tabular-nums opacity-90">
                        {isRevealed ? cred.password : '••••••••••••'}
                      </span>
                      <GlassButtonGroup material="clear" size="sm" aria-label="Password actions">
                        <GlassButtonGroupItem
                          aria-label={isRevealed ? 'Hide password' : 'Show password'}
                          onClick={() =>
                            setRevealedIds((prev) => {
                              const next = new Set(prev)
                              if (next.has(cred.id)) next.delete(cred.id)
                              else next.add(cred.id)
                              return next
                            })
                          }
                        >
                          {isRevealed ? <EyeOffIcon /> : <EyeIcon />}
                        </GlassButtonGroupItem>
                        <GlassButtonGroupItem
                          aria-label="Copy password"
                          onClick={() => copyField(cred, cred.password, 'password', 'copied_password')}
                        >
                          <CopyIcon />
                        </GlassButtonGroupItem>
                      </GlassButtonGroup>
                    </div>
                  )}

                  {snap && (
                    <button
                      type="button"
                      onClick={() => copyField(cred, snap.code, '2FA code', 'copied_totp')}
                      className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-left transition-colors hover:bg-emerald-500/15"
                    >
                      <span className="font-mono text-sm font-extrabold tracking-widest text-emerald-400 tabular-nums">
                        {snap.code.slice(0, 3)} {snap.code.slice(3)}
                      </span>
                      <span className="text-[11px] opacity-70 tabular-nums">
                        2FA · {snap.remainingSeconds}s (click)
                      </span>
                    </button>
                  )}
                </div>

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <div>
                    {cred.url && (
                      <GlassButton
                        asChild
                        material="clear"
                        size="sm"
                        icon={<ExternalLinkIcon />}
                        iconPosition="start"
                      >
                        <a
                          href={cred.url.startsWith('http') ? cred.url : `https://${cred.url}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open
                        </a>
                      </GlassButton>
                    )}
                  </div>
                  {!cred.sharedBy && (
                    <GlassButtonGroup material="clear" size="sm" aria-label="Credential actions">
                      <GlassButtonGroupItem
                        aria-label="Share with teammate"
                        onClick={() => setShareTarget({ type: 'credential', credential: cred, linkedTotp })}
                      >
                        <ShareIcon />
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem
                        aria-label={cred.isPinned ? 'Unpin credential' : 'Pin credential'}
                        onClick={async () => {
                          const next = !cred.isPinned
                          setCredentials((prev) =>
                            prev.map((c) => (c.id === cred.id ? { ...c, isPinned: next } : c))
                          )
                          await toggleCredentialPin(cred.id, next)
                        }}
                      >
                        <StarIcon filled={cred.isPinned} />
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem aria-label="Edit credential" onClick={() => openEdit(cred)}>
                        <EditIcon />
                      </GlassButtonGroupItem>
                      <GlassButtonGroupItem
                        aria-label="Delete credential"
                        onClick={() => setDeleteTarget(cred)}
                      >
                        <TrashIcon />
                      </GlassButtonGroupItem>
                    </GlassButtonGroup>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <GlassDialog open={showModal} onOpenChange={setShowModal}>
        <GlassDialogContent>
          <GlassDialogTitle>
            {editingCred ? `Edit ${editingCred.title}` : 'Add Credential'}
          </GlassDialogTitle>
          <form onSubmit={handleSaveCredential} className="flex min-h-0 flex-col gap-3">
            <div className="flex max-h-[60dvh] min-h-0 flex-col gap-3 overflow-y-auto pr-1">
              <GlassInput
                type="text"
                size="md"
                placeholder="Title (e.g. AWS Production, Vercel)"
                value={title}
                onValueChange={setTitle}
                className="w-full"
                required
              />
              <GlassInput
                type="text"
                size="md"
                placeholder="URL (e.g. https://console.aws.amazon.com)"
                value={url}
                onValueChange={setUrl}
                className="w-full"
              />
              <GlassSelect
                label="Project / Category"
                options={categoryOptions}
                value={category}
                onValueChange={(v) => {
                  if (v) setCategory(v)
                }}
                className="w-full"
              />
              <GlassInput
                type="text"
                size="md"
                placeholder="Username / Email"
                value={username}
                onValueChange={setUsername}
                className="w-full"
              />
              <div className="flex items-center gap-2">
                <GlassInput
                  type="text"
                  size="md"
                  placeholder="Password"
                  value={password}
                  onValueChange={setPassword}
                  className="min-w-0 flex-1"
                />
                <GlassButton
                  type="button"
                  material="clear"
                  size="md"
                  onClick={() => setPassword(generateStrongPassword(20))}
                >
                  Generate
                </GlassButton>
              </div>
              {totpEntries.length > 0 && (
                <GlassSelect
                  label="Link existing 2FA"
                  options={totpOptions}
                  value={selectedTotpId || NO_TOTP_VALUE}
                  onValueChange={(v) => setSelectedTotpId(!v || v === NO_TOTP_VALUE ? '' : v)}
                  className="w-full"
                />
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
                className="flex items-center gap-2"
              >
                <GlassInput
                  type="text"
                  size="md"
                  placeholder={
                    selectedTotpId
                      ? '2FA Secret (blank to keep linked, or paste QR/URI)'
                      : 'New 2FA Secret / otpauth:// (or Ctrl+V / drop QR)'
                  }
                  value={totpSecret}
                  onValueChange={(v) => {
                    if (v.trim().toLowerCase().startsWith('otpauth://')) handleQrOrUri(v)
                    else setTotpSecret(v)
                  }}
                  className="min-w-0 flex-1"
                />
                <GlassButton
                  type="button"
                  material="clear"
                  size="md"
                  className="w-10 !px-0"
                  aria-label="Paste QR image from clipboard"
                  onClick={handlePasteQrFromClipboard}
                >
                  <QrCodeIcon />
                </GlassButton>
                <GlassButton
                  type="button"
                  material="clear"
                  size="md"
                  className="w-10 !px-0"
                  aria-label="Upload QR image"
                  onClick={() => qrFileInputRef.current?.click()}
                >
                  <UploadIcon />
                </GlassButton>
                <input
                  ref={qrFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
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
              </div>
              <textarea
                rows={2}
                placeholder="Notes (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm outline-none placeholder:opacity-50 focus:border-white/30"
              />
            </div>
            <GlassDialogFooter>
              <GlassDialogClose onClick={() => setShowModal(false)}>Cancel</GlassDialogClose>
              <GlassDialogClose type="submit" variant="solid" disabled={busy}>
                {busy ? 'Encrypting...' : 'Encrypt & Save'}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      <GlassDialog
        alert
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>Delete “{deleteTarget?.title}”?</GlassDialogTitle>
          <GlassDialogDescription>
            This encrypted credential will be permanently removed from your vault.
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose onClick={() => setDeleteTarget(null)}>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" onClick={handleConfirmDelete}>
              Delete
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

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

      <GlassDialog open={showAuditModal} onOpenChange={setShowAuditModal}>
        <GlassDialogContent>
          <GlassDialogTitle>Share &amp; Copy Activity</GlassDialogTitle>
          {auditLogs.length === 0 ? (
            <GlassDialogDescription>No activity recorded yet.</GlassDialogDescription>
          ) : (
            <div className="flex max-h-[55dvh] min-h-0 flex-col gap-2 overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                >
                  <span>
                    <strong>{log.actor_name}</strong> {log.action.replace('_', ' ')}{' '}
                    <em>{log.target_title}</em>
                  </span>
                  <span className="shrink-0 text-[11px] opacity-60">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
          <GlassDialogFooter>
            <GlassDialogClose>Close</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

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
