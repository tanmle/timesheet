'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  GlassActionButton,
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassTabs,
} from '@/components/liquid-glass'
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
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import {
  detectAffiliatePlatform,
  extractUrlsFromText,
} from '@/utils/affiliate/converter'
import type {
  ConvertedAffiliateItem,
  PublicAffiliateConfig,
} from '@/utils/affiliate/types'
import {
  convertLinksAction,
  deleteAffiliateLinkAction,
  getAffiliateDashboardData,
  saveAffiliateConfigAction,
} from './actions'

function CopyIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" />
      <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
    </svg>
  )
}

function ExternalLinkIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  )
}

function SettingsIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function LinkIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  )
}

function ArrowLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  )
}

export default function AffiliateClient({
  isAdmin,
  isLoggedIn,
  initialConfigs,
  initialLinks,
  publicPresets,
  publicDefaultSubId,
  initialUrl,
}: {
  isAdmin: boolean
  isLoggedIn: boolean
  initialConfigs: PublicAffiliateConfig[]
  initialLinks: ConvertedAffiliateItem[]
  publicPresets?: string[]
  publicDefaultSubId?: string
  initialUrl?: string
}) {
  const [configs, setConfigs] = useState<PublicAffiliateConfig[]>(initialConfigs)
  const [links, setLinks] = useState<ConvertedAffiliateItem[]>(initialLinks)
  const [inputText, setInputText] = useState(initialUrl ?? '')
  const [inputDirty, setInputDirty] = useState(false)
  const [copiedRecently, setCopiedRecently] = useState(false)
  const [recentPublicLinks, setRecentPublicLinks] = useState<
    ConvertedAffiliateItem[]
  >([])
  const didRunInitialUrl = useRef(false)
  const [subId, setSubId] = useState(
    () =>
      initialConfigs.find((c) => c.platform === 'shopee')?.default_sub_id ||
      publicDefaultSubId ||
      'myday'
  )
  const [lastResult, setLastResult] = useState<{
    convertedText: string
    items: ConvertedAffiliateItem[]
    warnings: string[]
  } | null>(null)
  const [platformFilter, setPlatformFilter] = useState<
    'all' | 'shopee' | 'lazada'
  >('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [autoOnPaste, setAutoOnPaste] = useState(true)
  const [isPending, startTransition] = useTransition()
  const [isConverting, setIsConverting] = useState(false)
  const isBusy = isPending || isConverting

  // Delete Confirmation Dialog
  const [deleteTarget, setDeleteTarget] =
    useState<ConvertedAffiliateItem | null>(null)

  // Settings Dialog
  const [showSettings, setShowSettings] = useState(false)
  const shopeeCfg = configs.find((c) => c.platform === 'shopee')
  const lazadaCfg = configs.find((c) => c.platform === 'lazada')

  const [shopeeMode, setShopeeMode] = useState<
    'direct' | 'template' | 'shopee_api'
  >(shopeeCfg?.mode ?? 'direct')
  const [shopeeAffId, setShopeeAffId] = useState(shopeeCfg?.affiliate_id ?? '')
  const [shopeeTemplate, setShopeeTemplate] = useState(
    shopeeCfg?.custom_template ?? ''
  )
  const [shopeeAppId, setShopeeAppId] = useState(shopeeCfg?.api_app_id ?? '')
  const [shopeeSecret, setShopeeSecret] = useState('')

  const [lazadaTemplate, setLazadaTemplate] = useState(
    lazadaCfg?.custom_template ?? ''
  )
  const [defaultSubId, setDefaultSubId] = useState(
    shopeeCfg?.default_sub_id ?? 'myday'
  )
  const [useShortLink, setUseShortLink] = useState(
    shopeeCfg?.use_short_link !== false
  )

  const presets = useMemo(
    () =>
      shopeeCfg?.sub_id_presets ??
      publicPresets ?? ['facebook', 'threads', 'tiktok', 'zalo', 'tele'],
    [shopeeCfg, publicPresets]
  )

  const detectedStats = useMemo(() => {
    const urls = extractUrlsFromText(inputText)
    let shopee = 0
    let lazada = 0
    for (const u of urls) {
      const p = detectAffiliatePlatform(u)
      if (p === 'shopee') shopee += 1
      else if (p === 'lazada') lazada += 1
    }
    return { shopee, lazada, total: shopee + lazada }
  }, [inputText])

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return links.filter((l) => {
      if (platformFilter !== 'all' && l.platform !== platformFilter) {
        return false
      }
      if (!q) return true
      return (
        (l.product_title ?? '').toLowerCase().includes(q) ||
        l.clean_url.toLowerCase().includes(q) ||
        l.affiliate_url.toLowerCase().includes(q) ||
        (l.sub_id ?? '').toLowerCase().includes(q)
      )
    })
  }, [links, platformFilter, searchQuery])

  const performConvert = async (
    textToConvert: string,
    autoCopy: boolean
  ): Promise<boolean> => {
    setIsConverting(true)
    try {
      const res = await convertLinksAction({
        text: textToConvert,
        subId,
      })
      if (!res.ok) {
        toast.error(res.error)
        return false
      }
      setLastResult({
        convertedText: res.convertedText,
        items: res.items,
        warnings: res.warnings,
      })
      setInputDirty(false)
      setLinks((prev) => [...res.items, ...prev])

      if (!isAdmin && res.items.length > 0) {
        setRecentPublicLinks((prev) => {
          const merged = [
            ...res.items,
            ...prev.filter(
              (p) => !res.items.some((n) => n.affiliate_url === p.affiliate_url)
            ),
          ].slice(0, 5)
          try {
            localStorage.setItem('myday_aff_recent_v1', JSON.stringify(merged))
          } catch {
            // ignore storage quota errors
          }
          return merged
        })
      }

      if (res.warnings.length > 0) {
        toast.warning(res.warnings[0])
      }

      if (autoCopy) {
        try {
          await navigator.clipboard.writeText(res.convertedText)
          setCopiedRecently(true)
          setTimeout(() => setCopiedRecently(false), 2500)
          toast.success(
            `Đã tạo ${res.items.length} link & copy vào Clipboard!`
          )
        } catch {
          setCopiedRecently(false)
          toast.success(`Đã tạo ${res.items.length} link!`)
        }
      } else {
        setCopiedRecently(false)
        toast.success(`Đã tạo ${res.items.length} link!`)
      }
      return true
    } finally {
      setIsConverting(false)
    }
  }

  const runConvert = (textToConvert: string, autoCopy: boolean) => {
    startTransition(async () => {
      await performConvert(textToConvert, autoCopy)
    })
  }

  useEffect(() => {
    if (!isAdmin) {
      try {
        const raw = localStorage.getItem('myday_aff_recent_v1')
        if (raw) {
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) {
            setRecentPublicLinks(parsed.slice(0, 5))
          }
        }
      } catch {
        // ignore invalid localStorage
      }
    }

    if (initialUrl && !didRunInitialUrl.current) {
      didRunInitialUrl.current = true
      const hasSupported = extractUrlsFromText(initialUrl).some(
        (u) => detectAffiliatePlatform(u) !== null
      )
      if (hasSupported) {
        runConvert(initialUrl, true)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handlePasteAndConvert = async () => {
    let clip = ''
    try {
      clip = await navigator.clipboard.readText()
    } catch {
      toast.error('Clipboard permission denied — paste manually into the box')
      throw new Error('Clipboard permission denied')
    }
    if (!clip.trim()) {
      toast.error('Clipboard is empty')
      throw new Error('Clipboard is empty')
    }
    setInputText(clip)
    const ok = await performConvert(clip, true)
    if (!ok) {
      throw new Error('Conversion failed')
    }
  }

  const handleCopy = async (text: string, label = 'link') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedRecently(true)
      setTimeout(() => setCopiedRecently(false), 2500)
      toast.success(`Đã copy ${label}`)
    } catch {
      toast.error('Failed to copy')
    }
  }

  const handleShare = async (item: ConvertedAffiliateItem) => {
    const shareUrl = item.short_url || item.affiliate_url
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: item.product_title || 'Link mua hàng',
          url: shareUrl,
        })
        return
      } catch {
        // User cancelled or share failed; fall back silently
      }
    }
    await handleCopy(shareUrl, 'link')
  }

  const handleDeleteLink = (id: string) => {
    startTransition(async () => {
      const res = await deleteAffiliateLinkAction(id)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setLinks((prev) => prev.filter((x) => x.id !== id))
      setDeleteTarget(null)
      toast.info('Removed')
    })
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const [r1, r2] = await Promise.all([
        saveAffiliateConfigAction({
          platform: 'shopee',
          mode: shopeeMode,
          affiliate_id: shopeeAffId,
          custom_template: shopeeTemplate,
          default_sub_id: defaultSubId,
          api_app_id: shopeeAppId,
          api_secret: shopeeSecret || undefined,
          use_short_link: useShortLink,
        }),
        saveAffiliateConfigAction({
          platform: 'lazada',
          mode: 'template',
          custom_template: lazadaTemplate,
          default_sub_id: defaultSubId,
          use_short_link: useShortLink,
        }),
      ])

      if (!r1.ok) {
        toast.error(r1.error)
        return
      }
      if (!r2.ok) {
        toast.error(r2.error)
        return
      }

      const fresh = await getAffiliateDashboardData()
      setConfigs(fresh.configs)
      setShopeeSecret('')
      setShowSettings(false)
      toast.success('Affiliate settings saved!')
    })
  }

  if (!isAdmin) {
    const firstItem = lastResult?.items[0]
    const platformLabel =
      firstItem?.platform === 'lazada' ? 'Lazada' : 'Shopee'

    return (
      <div className="mx-auto flex min-h-[85dvh] max-w-[540px] flex-col justify-center gap-4 px-4 py-8">
        <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <div className="text-center">
            <h1 className="text-2xl font-bold tracking-tight text-slate-50">
              Shopee &amp; Lazada Link
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Dán link sản phẩm — tự động tạo &amp; copy link mua hàng
            </p>
          </div>

          <GlassActionButton
            size="lg"
            material="tinted"
            className="w-full bg-emerald-600 text-white"
            pendingLabel="Đang xử lý..."
            successLabel="Đã tạo & Copy"
            errorLabel="Thử lại"
            resetAfter={2500}
            disabled={isBusy}
            onAction={handlePasteAndConvert}
          >
            Paste &amp; Tạo Link ngay
          </GlassActionButton>

          <div className="relative">
            <textarea
              className="min-h-[68px] w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-400 focus:border-white/25 focus:outline-none"
              style={{ paddingRight: inputText.trim() ? '2.5rem' : undefined }}
              placeholder="Hoặc dán link Shopee / Lazada vào đây..."
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value)
                setInputDirty(true)
              }}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text')
                if (!pasted) return
                const hasSupported = extractUrlsFromText(pasted).some(
                  (u) => detectAffiliatePlatform(u) !== null
                )
                if (hasSupported) {
                  e.preventDefault()
                  setInputText(pasted)
                  setInputDirty(false)
                  runConvert(pasted, true)
                }
              }}
            />
            {inputText.trim() && (
              <button
                type="button"
                aria-label="Xoá link"
                title="Xoá link"
                onClick={() => {
                  setInputText('')
                  setInputDirty(false)
                  setLastResult(null)
                }}
                className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full border border-white/15 bg-slate-900/80 text-xs text-slate-300 hover:bg-slate-800"
              >
                ×
              </button>
            )}
          </div>

          {inputDirty && inputText.trim() && (
            <GlassButton
              type="button"
              size="md"
              material="tinted"
              className="w-full bg-indigo-600 text-white"
              icon={<LinkIcon />}
              disabled={isBusy}
              onClick={() => runConvert(inputText, true)}
            >
              {isBusy ? 'Đang xử lý...' : 'Tạo Link'}
            </GlassButton>
          )}

          {lastResult && (
            <div className="flex flex-col gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {firstItem && (
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      firstItem.platform === 'lazada'
                        ? 'bg-purple-500/20 text-purple-300'
                        : 'bg-orange-500/20 text-orange-300'
                    }`}
                  >
                    {platformLabel}
                  </span>
                )}
                {copiedRecently && (
                  <span className="text-xs font-semibold text-emerald-400">
                    ✓ Đã copy vào Clipboard
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                {firstItem?.product_image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={firstItem.product_image}
                    alt={firstItem.product_title || 'Product'}
                    className="size-[54px] shrink-0 rounded-lg border border-white/10 object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2 text-sm font-semibold text-slate-50">
                    {firstItem?.product_title ||
                      `Link ${platformLabel} đã sẵn sàng`}
                  </div>
                  <div
                    className="mt-0.5 truncate font-mono text-xs text-emerald-300"
                    title={lastResult.convertedText}
                  >
                    {lastResult.convertedText}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(firstItem?.short_url || firstItem?.affiliate_url) && (
                  <GlassButton
                    asChild
                    size="md"
                    material="tinted"
                    className="min-w-[150px] flex-[2] bg-emerald-600 text-white"
                    icon={<ExternalLinkIcon />}
                  >
                    <a
                      href={firstItem.short_url || firstItem.affiliate_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Mở trên {platformLabel}
                    </a>
                  </GlassButton>
                )}
                <GlassButtonGroup
                  aria-label="Link actions"
                  size="md"
                  material="clear"
                >
                  <GlassButtonGroupItem
                    aria-label="Copy link"
                    onClick={() => handleCopy(lastResult.convertedText, 'link')}
                  >
                    {copiedRecently ? <CheckIcon /> : <CopyIcon />}
                  </GlassButtonGroupItem>
                  {firstItem && (
                    <GlassButtonGroupItem
                      aria-label="Chia sẻ link"
                      onClick={() => handleShare(firstItem)}
                    >
                      <ShareIcon />
                    </GlassButtonGroupItem>
                  )}
                </GlassButtonGroup>
              </div>
            </div>
          )}

          {recentPublicLinks.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-white/10 pt-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Gần đây trên máy này
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRecentPublicLinks([])
                    try {
                      localStorage.removeItem('myday_aff_recent_v1')
                    } catch {
                      // ignore
                    }
                  }}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Xoá lịch sử
                </button>
              </div>
              {recentPublicLinks.map((item) => (
                <div
                  key={`${item.id}-${item.affiliate_url}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2"
                >
                  <div className="min-w-0 flex-1 truncate text-xs text-slate-200">
                    {item.product_title || item.clean_url}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <GlassButton
                      type="button"
                      size="sm"
                      material="clear"
                      className="w-8 !px-0"
                      aria-label="Copy link"
                      icon={<CopyIcon />}
                      onClick={() =>
                        handleCopy(
                          item.short_url || item.affiliate_url,
                          'link'
                        )
                      }
                    />
                    <GlassButton
                      asChild
                      size="sm"
                      material="tinted"
                      className="w-8 !px-0 bg-indigo-600 !text-white"
                      aria-label="Mở link"
                      icon={<ExternalLinkIcon />}
                    >
                      <a
                        href={item.short_url || item.affiliate_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
                    </GlassButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="text-center">
          <Link
            href={isLoggedIn ? '/' : '/login?next=/aff'}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            {isLoggedIn ? 'Quay lại MyDay' : 'Admin'}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-[880px] flex-col gap-5 px-4 py-7 pb-16">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">
            Affiliate Link Studio
          </h1>
          <p className="text-sm text-slate-400">
            Unshorten, clean &amp; convert Shopee / Lazada links in 1 tap
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            asChild
            size="md"
            material="clear"
            icon={<ArrowLeftIcon />}
          >
            <Link href={isLoggedIn ? '/' : '/login?next=/aff'}>
              {isLoggedIn ? 'MyDay' : 'Admin Login'}
            </Link>
          </GlassButton>

          <GlassButton
            type="button"
            size="md"
            material="clear"
            icon={<SettingsIcon />}
            onClick={() => setShowSettings(true)}
          >
            Settings
          </GlassButton>

          <GlassActionButton
            size="md"
            material="tinted"
            className="bg-emerald-600 text-white"
            pendingLabel="Converting..."
            successLabel="Copied"
            errorLabel="Failed"
            resetAfter={2500}
            disabled={isBusy}
            onAction={handlePasteAndConvert}
          >
            Paste &amp; Auto-Copy
          </GlassActionButton>
        </div>
      </header>

      {/* Converter Panel */}
      <section className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400">Sub-ID:</span>
          <GlassTabs
            aria-label="Sub-ID presets"
            size="md"
            value={presets.includes(subId) ? subId : null}
            onValueChange={(value) => setSubId(value)}
            options={presets.map((preset) => ({
              value: preset,
              label: preset,
            }))}
          />
          <GlassInput
            size="md"
            material="clear"
            className="w-36"
            placeholder="Custom sub_id"
            aria-label="Custom Sub-ID"
            clearLabel="Clear Sub-ID"
            value={subId}
            onValueChange={setSubId}
          />
        </div>

        <textarea
          className="min-h-[96px] w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-400 focus:border-white/25 focus:outline-none"
          placeholder="Paste a Shopee/Lazada link or a whole Facebook post with multiple links..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onPaste={(e) => {
            if (!autoOnPaste || inputText.trim().length > 0) return
            const pasted = e.clipboardData.getData('text')
            if (!pasted) return
            const hasSupported = extractUrlsFromText(pasted).some(
              (u) => detectAffiliatePlatform(u) !== null
            )
            if (hasSupported) {
              e.preventDefault()
              setInputText(pasted)
              runConvert(pasted, true)
            }
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {detectedStats.shopee > 0 && (
              <span className="inline-flex items-center rounded-full bg-orange-500/20 px-2.5 py-0.5 text-xs font-bold text-orange-300">
                Shopee ×{detectedStats.shopee}
              </span>
            )}
            {detectedStats.lazada > 0 && (
              <span className="inline-flex items-center rounded-full bg-purple-500/20 px-2.5 py-0.5 text-xs font-bold text-purple-300">
                Lazada ×{detectedStats.lazada}
              </span>
            )}
            {detectedStats.total === 0 && (
              <span className="text-xs text-slate-400">
                Supports s.shopee.vn, shp.ee, shopee.vn, s.lazada.vn, lazada.vn
              </span>
            )}
            <Checkbox
              size="md"
              checked={autoOnPaste}
              onChange={setAutoOnPaste}
              label="Auto-convert on paste"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {inputText && (
              <GlassButton
                type="button"
                size="md"
                material="clear"
                onClick={() => {
                  setInputText('')
                  setLastResult(null)
                }}
              >
                Clear
              </GlassButton>
            )}
            <GlassButton
              type="button"
              size="md"
              material="tinted"
              className="bg-indigo-600 text-white"
              icon={<LinkIcon />}
              disabled={isBusy || !inputText.trim()}
              onClick={() => runConvert(inputText, true)}
            >
              {isBusy ? 'Converting...' : 'Generate & Copy'}
            </GlassButton>
          </div>
        </div>

        {lastResult && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm text-emerald-200">
                Converted Output ({lastResult.items.length} link
                {lastResult.items.length > 1 ? 's' : ''})
              </strong>
              <GlassButton
                type="button"
                size="sm"
                material="tinted"
                className="bg-emerald-600 text-white"
                icon={<CopyIcon />}
                onClick={() =>
                  handleCopy(lastResult.convertedText, 'converted output')
                }
              >
                Copy Output
              </GlassButton>
            </div>
            <div className="whitespace-pre-wrap break-all font-mono text-xs text-emerald-300">
              {lastResult.convertedText}
            </div>
            {lastResult.items[0]?.product_title && (
              <div className="text-xs text-slate-400">
                Product: {lastResult.items[0].product_title}
              </div>
            )}
          </div>
        )}
      </section>

      {/* History Panel */}
      <section className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <GlassTabs
            aria-label="Filter by platform"
            size="md"
            value={platformFilter}
            onValueChange={setPlatformFilter}
            options={[
              { value: 'all', label: `All (${links.length})` },
              { value: 'shopee', label: 'Shopee' },
              { value: 'lazada', label: 'Lazada' },
            ]}
          />

          <GlassInput
            size="md"
            material="clear"
            type="search"
            className="w-full sm:w-64"
            start={<SearchIcon />}
            placeholder="Search history..."
            aria-label="Search history"
            clearLabel="Clear search"
            value={searchQuery}
            onValueChange={setSearchQuery}
          />
        </div>

        {filteredLinks.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No generated affiliate links yet.
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {filteredLinks.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        item.platform === 'shopee'
                          ? 'bg-orange-500/20 text-orange-300'
                          : 'bg-purple-500/20 text-purple-300'
                      }`}
                    >
                      {item.platform.toUpperCase()}
                    </span>
                    {item.sub_id && (
                      <span className="text-xs text-slate-400">
                        #{item.sub_id}
                      </span>
                    )}
                    <span
                      className={`text-xs ${
                        (item.click_count ?? 0) > 0
                          ? 'text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      · {item.click_count ?? 0} clicks
                    </span>
                    {item.product_title && (
                      <span className="text-sm font-semibold text-slate-100">
                        {item.product_title}
                      </span>
                    )}
                  </div>

                  <GlassButtonGroup
                    aria-label="Link actions"
                    size="sm"
                    material="clear"
                  >
                    <GlassButtonGroupItem
                      aria-label="Copy affiliate link"
                      onClick={() =>
                        handleCopy(
                          item.short_url || item.affiliate_url,
                          'affiliate link'
                        )
                      }
                    >
                      <CopyIcon />
                    </GlassButtonGroupItem>
                    <GlassButtonGroupItem
                      aria-label="Delete affiliate link"
                      onClick={() => setDeleteTarget(item)}
                    >
                      <TrashIcon />
                    </GlassButtonGroupItem>
                  </GlassButtonGroup>
                </div>

                <div className="break-all font-mono text-xs text-emerald-300">
                  {item.short_url || item.affiliate_url}
                </div>
                {item.short_url && (
                  <div className="break-all text-xs text-slate-400">
                    Target: {item.affiliate_url}
                  </div>
                )}
                <div className="break-all text-xs text-slate-400">
                  Clean: {item.clean_url}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Delete Confirmation Alert Dialog */}
      <GlassDialog
        alert
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>Delete Affiliate Link?</GlassDialogTitle>
          <GlassDialogDescription>
            This link and its click history will be permanently removed.
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose
              variant="solid"
              disabled={isPending}
              onClick={() => {
                if (deleteTarget) {
                  handleDeleteLink(deleteTarget.id)
                }
              }}
            >
              Delete
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Settings Dialog */}
      <GlassDialog open={showSettings} onOpenChange={setShowSettings}>
        <GlassDialogContent>
          <GlassDialogTitle>Affiliate Settings</GlassDialogTitle>
          <GlassDialogDescription>
            Configure default Sub-ID, platform modes, and short links.
          </GlassDialogDescription>
          <form onSubmit={handleSaveSettings} className="flex min-h-0 flex-col gap-3">
            <div className="flex min-h-0 max-h-[58vh] flex-col gap-3 overflow-y-auto pr-1">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Default Sub-ID
                </label>
                <GlassInput
                  size="md"
                  material="clear"
                  className="w-full"
                  value={defaultSubId}
                  onValueChange={setDefaultSubId}
                  placeholder="myday"
                  clearLabel="Clear default Sub-ID"
                />
              </div>

              <GlassSelect
                label="Shopee Mode"
                className="w-full"
                value={shopeeMode}
                onValueChange={(value) => {
                  if (value) {
                    setShopeeMode(
                      value as 'direct' | 'template' | 'shopee_api'
                    )
                  }
                }}
                options={[
                  {
                    value: 'direct',
                    label: 'Direct Shopee Link (an_redir + Affiliate ID)',
                  },
                  {
                    value: 'shopee_api',
                    label: 'Shopee Open API (Real s.shopee.vn Short Link)',
                  },
                  {
                    value: 'template',
                    label:
                      'Custom Template (Accesstrade / Ecomobi / Custom)',
                  },
                ]}
              />

              {shopeeMode === 'direct' && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Shopee Affiliate ID
                  </label>
                  <GlassInput
                    size="md"
                    material="clear"
                    className="w-full"
                    value={shopeeAffId}
                    onValueChange={setShopeeAffId}
                    placeholder="e.g. 17399999999"
                    clearLabel="Clear Shopee Affiliate ID"
                  />
                </div>
              )}

              {shopeeMode === 'shopee_api' && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-slate-300">
                      Shopee Open API App ID
                    </label>
                    <GlassInput
                      size="md"
                      material="clear"
                      className="w-full"
                      value={shopeeAppId}
                      onValueChange={setShopeeAppId}
                      placeholder="App ID"
                      clearLabel="Clear App ID"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-slate-300">
                      Shopee Open API Secret{' '}
                      {shopeeCfg?.has_api_secret
                        ? '(saved — leave blank to keep)'
                        : ''}
                    </label>
                    <GlassInput
                      size="md"
                      material="clear"
                      type="password"
                      className="w-full"
                      value={shopeeSecret}
                      onValueChange={setShopeeSecret}
                      placeholder="Secret"
                      clearLabel="Clear Secret"
                    />
                  </div>
                </>
              )}

              {shopeeMode === 'template' && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Shopee Template (use {'{{encoded_url}}'}, {'{{url}}'},{' '}
                    {'{{sub_id}}'})
                  </label>
                  <GlassInput
                    size="md"
                    material="clear"
                    className="w-full"
                    value={shopeeTemplate}
                    onValueChange={setShopeeTemplate}
                    placeholder="https://go.isclix.com/deep_link/xxx?url={{encoded_url}}&utm_source={{sub_id}}"
                    clearLabel="Clear Shopee Template"
                  />
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Lazada Template (c.lazada.vn / Accesstrade / Ecomobi)
                </label>
                <GlassInput
                  size="md"
                  material="clear"
                  className="w-full"
                  value={lazadaTemplate}
                  onValueChange={setLazadaTemplate}
                  placeholder="https://c.lazada.vn/t/c.xxxx?url={{encoded_url}}&sub_id1={{sub_id}}"
                  clearLabel="Clear Lazada Template"
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                <Switch
                  size="md"
                  checked={useShortLink}
                  onChange={setUseShortLink}
                  label="Dùng link rút gọn riêng (myday.io.vn/s/...)"
                  description="Bật: tạo link ngắn riêng + đếm lượt click. Tắt: trả thẳng link Shopee / Lazada."
                />
              </div>
            </div>

            <GlassDialogFooter>
              <GlassDialogClose>Cancel</GlassDialogClose>
              <GlassDialogClose
                type="submit"
                variant="solid"
                disabled={isPending}
              >
                {isPending ? 'Saving...' : 'Save Settings'}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}
