import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'

export type VaultStateKind = 'signedOut' | 'noVault' | 'locked' | 'unlocked'
export type TotpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512'

export interface VaultStatusView {
  state: VaultStateKind
  offline: boolean
  offlineFetchedAt: string | null
  hasRecovery: boolean
  mustChangePassphrase: boolean
  keyVersion: number | null
  userEmail: string | null
  userId: string | null
  totpCount: number
  credCount: number
}

export interface TotpView {
  id: string
  title: string
  issuer: string
  accountLabel: string
  category: string
  digits: 6 | 8
  period: 15 | 30 | 60
  algorithm: TotpAlgorithm
  isPinned: boolean
  decryptError: boolean
  sharedBy: string | null
  shareExpiresAt: string | null
}

export interface CredView {
  id: string
  title: string
  url: string
  category: string
  username: string
  hasPassword: boolean
  notes: string
  totpEntryId: string | null
  isPinned: boolean
  decryptError: boolean
  hasSharedTotp: boolean
  sharedBy: string | null
  shareExpiresAt: string | null
}

export interface ProjectView {
  id: string
  name: string
  created_at: string
}

export interface MemberView {
  id: string
  fullName: string
  email: string | null
  publicKey: string | null
}

export interface ShareView {
  id: string
  recipientId: string
  recipientName: string
  itemType: 'credential' | 'totp'
  credentialId: string | null
  totpEntryId: string | null
  title: string
  expiresAt: string | null
  createdAt: string
}

export interface AuditView {
  id: string
  actorName: string
  action: string
  targetTitle: string
  createdAt: string
}

export interface VaultItemsView {
  totp: TotpView[]
  credentials: CredView[]
  sharedTotp: TotpView[]
  sharedCredentials: CredView[]
  projects: ProjectView[]
  members: MemberView[]
  sentShares: ShareView[]
  audit: AuditView[]
}

export interface TotpCodeTick {
  id: string
  code: string
  nextCode: string
  remaining: number
  period: number
}

export interface ParsedOtpAuth {
  issuer: string
  accountLabel: string
  secret: string
  algorithm: TotpAlgorithm
  digits: 6 | 8
  period: 15 | 30 | 60
}

export interface AppSettings {
  supabaseUrl: string
  supabaseAnonKey: string
  autoClearClipboard: boolean
  hotkey: string
  autostart: boolean
  startMinimized: boolean
}

export interface GithubUpdateInfo {
  currentVersion: string
  latestVersion: string
  hasUpdate: boolean
  releaseUrl: string
}

export const ipc = {
  authLogin: (email: string, password: string) =>
    invoke<VaultStatusView>('auth_login', { email, password }),
  authLogout: () => invoke<void>('auth_logout'),
  authStatus: () => invoke<VaultStatusView>('auth_status'),
  openForgotPassword: () => invoke<void>('open_forgot_password'),

  vaultStatus: () => invoke<VaultStatusView>('vault_status'),
  vaultSetup: (passphrase: string) => invoke<string>('vault_setup', { passphrase }),
  vaultUnlock: (passphrase: string, rememberToday: boolean) =>
    invoke<VaultStatusView>('vault_unlock', { passphrase, rememberToday }),
  vaultUnlockRecovery: (recoveryKey: string) =>
    invoke<VaultStatusView>('vault_unlock_recovery', { recoveryKey }),
  vaultLock: () => invoke<void>('vault_lock'),
  vaultChangePassphrase: (current: string | null, next: string) =>
    invoke<string>('vault_change_passphrase', { current, next }),
  listItems: () => invoke<VaultItemsView>('list_items'),

  totpAdd: (input: {
    title?: string
    issuer: string
    accountLabel?: string
    category?: string
    secret: string
    digits?: number
    period?: number
    algorithm?: TotpAlgorithm
  }) => invoke<void>('totp_add', { input }),
  totpUpdate: (
    id: string,
    input: {
      title?: string
      issuer: string
      accountLabel?: string
      category?: string
      secret?: string
      digits?: number
      period?: number
      algorithm?: TotpAlgorithm
    }
  ) => invoke<void>('totp_update', { id, input }),
  totpDelete: (id: string) => invoke<void>('totp_delete', { id }),
  totpPin: (id: string, pinned: boolean) => invoke<void>('totp_pin', { id, pinned }),

  otpauthParse: (uri: string) => invoke<ParsedOtpAuth>('otpauth_parse', { uri }),
  qrDecodeFile: (path: string) => invoke<string>('qr_decode_file', { path }),
  qrDecodeClipboard: () => invoke<string>('qr_decode_clipboard'),

  credAdd: (input: {
    title: string
    url?: string
    category?: string
    username?: string
    password?: string
    notes?: string
    totpEntryId?: string | null
  }) => invoke<void>('cred_add', { input }),
  credUpdate: (
    id: string,
    input: {
      title: string
      url?: string
      category?: string
      username?: string
      password?: string
      notes?: string
      totpEntryId?: string | null
    }
  ) => invoke<void>('cred_update', { id, input }),
  credDelete: (id: string) => invoke<void>('cred_delete', { id }),
  credPin: (id: string, pinned: boolean) => invoke<void>('cred_pin', { id, pinned }),

  revealPassword: (id: string) => invoke<string>('reveal_password', { id }),
  copyItem: (
    kind: 'username' | 'password' | 'totp' | 'next_totp',
    id: string,
    forceAutoClear?: boolean
  ) => invoke<void>('copy_item', { kind, id, forceAutoClear }),
  passwordGenerate: (len = 20) => invoke<string>('password_generate', { len }),

  projectCreate: (name: string) => invoke<void>('project_create', { name }),
  projectDelete: (id: string) => invoke<void>('project_delete', { id }),

  shareCreate: (input: {
    itemType: 'credential' | 'totp'
    itemId: string
    recipientId: string
    expiry: 'none' | '24h' | '7d' | '30d'
    includeTotp: boolean
  }) => invoke<void>('share_create', { input }),
  shareRevoke: (shareId: string, targetTitle: string) =>
    invoke<void>('share_revoke', { shareId, targetTitle }),

  fetchFaviconDataUrl: (domain: string) =>
    invoke<string | null>('fetch_favicon_data_url', { domain }),

  settingsGet: () => invoke<AppSettings>('settings_get'),
  settingsSet: (input: AppSettings) => invoke<AppSettings>('settings_set', { input }),
  hidePalette: () => invoke<void>('hide_palette'),
  showMainWindow: () => invoke<void>('show_main_window'),
  checkGithubUpdate: () => invoke<GithubUpdateInfo>('check_github_update'),
}

export const events = {
  onCodes: (cb: (ticks: TotpCodeTick[]) => void): Promise<UnlistenFn> =>
    listen<TotpCodeTick[]>('vault://codes', (e) => cb(e.payload)),
  onChanged: (cb: () => void): Promise<UnlistenFn> =>
    listen('vault://changed', () => cb()),
  onLocked: (cb: (reason: string) => void): Promise<UnlistenFn> =>
    listen<string>('vault://locked', (e) => cb(e.payload)),
  onOffline: (cb: (offline: boolean) => void): Promise<UnlistenFn> =>
    listen<boolean>('vault://offline', (e) => cb(e.payload)),
}
