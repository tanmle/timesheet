'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import ModalOverlay from '@/components/ModalOverlay'
import {
  detectAffiliatePlatform,
  extractUrlsFromText,
} from '@/utils/affiliate/converter'
import type { ConvertedAffiliateItem } from '@/utils/affiliate/service'
import {
  convertLinksAction,
  deleteAffiliateLinkAction,
  getAffiliateDashboardData,
  saveAffiliateConfigAction,
  type PublicAffiliateConfig,
} from './actions'
import styles from './Affiliate.module.css'

export default function AffiliateClient({
  isAdmin,
  isLoggedIn,
  initialConfigs,
  initialLinks,
  publicPresets,
  publicDefaultSubId,
}: {
  isAdmin: boolean
  isLoggedIn: boolean
  initialConfigs: PublicAffiliateConfig[]
  initialLinks: ConvertedAffiliateItem[]
  publicPresets?: string[]
  publicDefaultSubId?: string
}) {
  const [configs, setConfigs] = useState<PublicAffiliateConfig[]>(initialConfigs)
  const [links, setLinks] = useState<ConvertedAffiliateItem[]>(initialLinks)
  const [inputText, setInputText] = useState('')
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

  // Settings Modal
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

  const runConvert = (textToConvert: string, autoCopy: boolean) => {
    startTransition(async () => {
      const res = await convertLinksAction({
        text: textToConvert,
        subId,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setLastResult({
        convertedText: res.convertedText,
        items: res.items,
        warnings: res.warnings,
      })
      setLinks((prev) => [...res.items, ...prev])

      if (res.warnings.length > 0) {
        toast.warning(res.warnings[0])
      }

      if (autoCopy) {
        try {
          await navigator.clipboard.writeText(res.convertedText)
          toast.success(
            `Converted ${res.items.length} link(s) & copied to clipboard!`
          )
        } catch {
          toast.success(`Converted ${res.items.length} link(s)!`)
        }
      } else {
        toast.success(`Converted ${res.items.length} link(s)!`)
      }
    })
  }

  const handlePasteAndConvert = async () => {
    try {
      const clip = await navigator.clipboard.readText()
      if (!clip.trim()) {
        toast.error('Clipboard is empty')
        return
      }
      setInputText(clip)
      runConvert(clip, true)
    } catch {
      toast.error('Clipboard permission denied — paste manually into the box')
    }
  }

  const handleCopy = async (text: string, label = 'link') => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`Copied ${label}`)
    } catch {
      toast.error('Failed to copy')
    }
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
        }),
        saveAffiliateConfigAction({
          platform: 'lazada',
          mode: 'template',
          custom_template: lazadaTemplate,
          default_sub_id: defaultSubId,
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
    return (
      <div
        className={styles.page}
        style={{
          maxWidth: '540px',
          minHeight: '85vh',
          justifyContent: 'center',
        }}
      >
        <div className={styles.card} style={{ gap: '1.1rem', padding: '1.5rem' }}>
          <div style={{ textAlign: 'center' }}>
            <h1 className={styles.title} style={{ fontSize: '1.45rem' }}>
              Shopee &amp; Lazada Link
            </h1>
            <p className={styles.subtitle} style={{ marginTop: '0.25rem' }}>
              Dán link sản phẩm để tạo link mua hàng nhanh
            </p>
          </div>

          <button
            type="button"
            className={styles.btnPrimary}
            style={{ width: '100%', padding: '0.85rem 1rem', fontSize: '0.95rem' }}
            onClick={handlePasteAndConvert}
            disabled={isPending}
          >
            {isPending ? 'Đang tạo link...' : '📋 Paste từ Clipboard'}
          </button>

          <textarea
            className={styles.textarea}
            style={{ minHeight: '78px' }}
            placeholder="Hoặc dán link Shopee / Lazada vào đây..."
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onPaste={(e) => {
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

          {inputText.trim() && (
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className={styles.btnSecondary}
                style={{ flex: 1 }}
                onClick={() => {
                  setInputText('')
                  setLastResult(null)
                }}
              >
                Xoá
              </button>
              <button
                type="button"
                className={styles.btnIndigo}
                style={{ flex: 2 }}
                disabled={isPending}
                onClick={() => runConvert(inputText, true)}
              >
                {isPending ? 'Đang xử lý...' : 'Tạo Link'}
              </button>
            </div>
          )}

          {lastResult && (
            <div className={styles.resultBox}>
              {lastResult.items[0]?.product_title && (
                <div style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                  {lastResult.items[0].product_title}
                </div>
              )}
              <div className={styles.urlText} style={{ whiteSpace: 'pre-wrap' }}>
                {lastResult.convertedText}
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  style={{ flex: 1, padding: '0.48rem 0.75rem', fontSize: '0.82rem' }}
                  onClick={() => handleCopy(lastResult.convertedText, 'link')}
                >
                  Copy Link
                </button>
                {lastResult.items[0]?.affiliate_url && (
                  <a
                    href={lastResult.items[0].affiliate_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.btnIndigo}
                    style={{
                      flex: 1,
                      padding: '0.48rem 0.75rem',
                      fontSize: '0.82rem',
                      textDecoration: 'none',
                    }}
                  >
                    Mở Link ↗
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        <div style={{ textAlign: 'center' }}>
          <Link
            href={isLoggedIn ? '/' : '/login?next=/aff'}
            className={styles.muted}
            style={{ textDecoration: 'none', opacity: 0.6 }}
          >
            {isLoggedIn ? 'Quay lại MyDay' : 'Admin'}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>Affiliate Link Studio</h1>
          <p className={styles.subtitle}>
            Unshorten, clean &amp; convert Shopee / Lazada links in 1 tap
          </p>
        </div>

        <div className={styles.headerActions}>
          {isLoggedIn ? (
            <Link
              href="/"
              className={styles.btnSecondary}
              style={{ textDecoration: 'none' }}
            >
              MyDay
            </Link>
          ) : (
            <Link
              href="/login?next=/aff"
              className={styles.btnSecondary}
              style={{ textDecoration: 'none' }}
            >
              Admin Login
            </Link>
          )}
          {isAdmin && (
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => setShowSettings(true)}
            >
              Settings
            </button>
          )}
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={handlePasteAndConvert}
            disabled={isPending}
          >
            {isPending ? 'Converting...' : 'Paste & Auto-Copy'}
          </button>
        </div>
      </div>

      {/* Converter Card */}
      <div className={styles.card}>
        <div className={styles.presetRow}>
          <span className={styles.muted}>Sub-ID:</span>
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`${styles.chip} ${
                subId === preset ? styles.chipActive : ''
              }`}
              onClick={() => setSubId(preset)}
            >
              {preset}
            </button>
          ))}
          <input
            type="text"
            className={styles.subIdInput}
            placeholder="Custom sub_id"
            value={subId}
            onChange={(e) => setSubId(e.target.value)}
          />
        </div>

        <textarea
          className={styles.textarea}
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

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {detectedStats.shopee > 0 && (
              <span className={styles.badgeShopee}>
                Shopee ×{detectedStats.shopee}
              </span>
            )}
            {detectedStats.lazada > 0 && (
              <span className={styles.badgeLazada}>
                Lazada ×{detectedStats.lazada}
              </span>
            )}
            {detectedStats.total === 0 && (
              <span className={styles.muted}>
                Supports s.shopee.vn, shp.ee, shopee.vn, s.lazada.vn, lazada.vn
              </span>
            )}
            <label
              className={styles.muted}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}
            >
              <input
                type="checkbox"
                checked={autoOnPaste}
                onChange={(e) => setAutoOnPaste(e.target.checked)}
              />
              Auto-convert on paste
            </label>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {inputText && (
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => {
                  setInputText('')
                  setLastResult(null)
                }}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              className={styles.btnPrimary}
              disabled={isPending}
              onClick={handlePasteAndConvert}
            >
              {isPending ? 'Converting...' : '📋 Paste & Auto-Copy'}
            </button>
            <button
              type="button"
              className={styles.btnIndigo}
              disabled={isPending || !inputText.trim()}
              onClick={() => runConvert(inputText, true)}
            >
              {isPending ? 'Converting...' : 'Generate & Copy'}
            </button>
          </div>
        </div>

        {lastResult && (
          <div className={styles.resultBox}>
            <div className={styles.historyTop}>
              <strong style={{ color: '#bbf7d0', fontSize: '0.88rem' }}>
                Converted Output ({lastResult.items.length} link
                {lastResult.items.length > 1 ? 's' : ''})
              </strong>
              <button
                type="button"
                className={styles.btnPrimary}
                style={{ padding: '0.32rem 0.75rem', fontSize: '0.78rem' }}
                onClick={() =>
                  handleCopy(lastResult.convertedText, 'converted output')
                }
              >
                Copy Output
              </button>
            </div>
            <div className={styles.urlText} style={{ whiteSpace: 'pre-wrap' }}>
              {lastResult.convertedText}
            </div>
            {lastResult.items[0]?.product_title && (
              <div className={styles.muted}>
                Product: {lastResult.items[0].product_title}
              </div>
            )}
          </div>
        )}
      </div>

      {/* History Card */}
      <div className={styles.card}>
        <div className={styles.historyTop}>
          <div className={styles.presetRow}>
            {(['all', 'shopee', 'lazada'] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={`${styles.chip} ${
                  platformFilter === p ? styles.chipActive : ''
                }`}
                onClick={() => setPlatformFilter(p)}
              >
                {p === 'all' ? `All (${links.length})` : p.toUpperCase()}
              </button>
            ))}
          </div>
          <input
            type="search"
            className={styles.input}
            style={{ maxWidth: '240px' }}
            placeholder="Search history..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {filteredLinks.length === 0 ? (
          <div className={styles.muted} style={{ padding: '1.5rem 0', textAlign: 'center' }}>
            No generated affiliate links yet.
          </div>
        ) : (
          <div className={styles.historyList}>
            {filteredLinks.map((item) => (
              <div key={item.id} className={styles.historyItem}>
                <div className={styles.historyTop}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span
                      className={
                        item.platform === 'shopee'
                          ? styles.badgeShopee
                          : styles.badgeLazada
                      }
                    >
                      {item.platform.toUpperCase()}
                    </span>
                    {item.sub_id && (
                      <span className={styles.muted}>#{item.sub_id}</span>
                    )}
                    {item.product_title && (
                      <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                        {item.product_title}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      className={styles.chip}
                      onClick={() => handleCopy(item.affiliate_url, 'affiliate link')}
                    >
                      Copy
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        className={styles.chip}
                        onClick={() =>
                          startTransition(async () => {
                            await deleteAffiliateLinkAction(item.id)
                            setLinks((prev) =>
                              prev.filter((x) => x.id !== item.id)
                            )
                            toast.info('Removed')
                          })
                        }
                      >
                        Del
                      </button>
                    )}
                  </div>
                </div>
                <div className={styles.urlText}>{item.affiliate_url}</div>
                <div className={styles.muted}>Clean: {item.clean_url}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Settings Modal (Admin only) */}
      {isAdmin && showSettings && (
        <ModalOverlay onClose={() => setShowSettings(false)}>
          <form className={styles.modalBox} onSubmit={handleSaveSettings}>
            <div className={styles.historyTop}>
              <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                Affiliate Settings
              </h2>
              <button
                type="button"
                className={styles.chip}
                onClick={() => setShowSettings(false)}
              >
                Close
              </button>
            </div>

            <div>
              <label className={styles.fieldLabel}>Default Sub-ID</label>
              <input
                className={styles.input}
                value={defaultSubId}
                onChange={(e) => setDefaultSubId(e.target.value)}
                placeholder="myday"
              />
            </div>

            <div>
              <label className={styles.fieldLabel}>Shopee Mode</label>
              <select
                className={styles.input}
                value={shopeeMode}
                onChange={(e) =>
                  setShopeeMode(
                    e.target.value as 'direct' | 'template' | 'shopee_api'
                  )
                }
              >
                <option value="direct">
                  Direct Shopee Link (an_redir + Affiliate ID)
                </option>
                <option value="shopee_api">
                  Shopee Open API (Real s.shopee.vn Short Link)
                </option>
                <option value="template">
                  Custom Template (Accesstrade / Ecomobi / Custom)
                </option>
              </select>
            </div>

            {shopeeMode === 'direct' && (
              <div>
                <label className={styles.fieldLabel}>Shopee Affiliate ID</label>
                <input
                  className={styles.input}
                  value={shopeeAffId}
                  onChange={(e) => setShopeeAffId(e.target.value)}
                  placeholder="e.g. 17399999999"
                />
              </div>
            )}

            {shopeeMode === 'shopee_api' && (
              <>
                <div>
                  <label className={styles.fieldLabel}>Shopee Open API App ID</label>
                  <input
                    className={styles.input}
                    value={shopeeAppId}
                    onChange={(e) => setShopeeAppId(e.target.value)}
                    placeholder="App ID"
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>
                    Shopee Open API Secret{' '}
                    {shopeeCfg?.has_api_secret ? '(saved — leave blank to keep)' : ''}
                  </label>
                  <input
                    type="password"
                    className={styles.input}
                    value={shopeeSecret}
                    onChange={(e) => setShopeeSecret(e.target.value)}
                    placeholder="Secret"
                  />
                </div>
              </>
            )}

            {shopeeMode === 'template' && (
              <div>
                <label className={styles.fieldLabel}>
                  Shopee Template (use {'{{encoded_url}}'}, {'{{url}}'}, {'{{sub_id}}'})
                </label>
                <input
                  className={styles.input}
                  value={shopeeTemplate}
                  onChange={(e) => setShopeeTemplate(e.target.value)}
                  placeholder="https://go.isclix.com/deep_link/xxx?url={{encoded_url}}&utm_source={{sub_id}}"
                />
              </div>
            )}

            <div>
              <label className={styles.fieldLabel}>
                Lazada Template (c.lazada.vn / Accesstrade / Ecomobi)
              </label>
              <input
                className={styles.input}
                value={lazadaTemplate}
                onChange={(e) => setLazadaTemplate(e.target.value)}
                placeholder="https://c.lazada.vn/t/c.xxxx?url={{encoded_url}}&sub_id1={{sub_id}}"
              />
            </div>

            <button
              type="submit"
              className={styles.btnPrimary}
              disabled={isPending}
            >
              {isPending ? 'Saving...' : 'Save Settings'}
            </button>
          </form>
        </ModalOverlay>
      )}
    </div>
  )
}
