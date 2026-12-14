'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import styles from './BottomNav.module.css'

type NavItem = {
  href: string
  label: string
  icon: string
  isAction?: boolean
}

type NavSection = {
  id: string
  title?: string
  items: readonly NavItem[]
}

const ADMIN_NAV_SECTIONS: readonly NavSection[] = [
  {
    id: 'overview',
    items: [{ href: '/', label: 'Home', icon: 'home' }],
  },
  {
    id: 'finance',
    title: 'Finance',
    items: [
      { href: '/transactions', label: 'Bank', icon: 'bank' },
      { href: '/bills', label: 'Bills', icon: 'bills' },
      { href: '/aff', label: 'Affiliate', icon: 'affiliate' },
      { href: '/payroll', label: 'Payroll', icon: 'payroll' },
      { href: '/invoice', label: 'Invoice', icon: 'invoice' },
    ],
  },
  {
    id: 'work',
    title: 'Work & Team',
    items: [
      { href: '/projects', label: 'Projects', icon: 'folder' },
      { href: '/screenshots', label: 'Screenshots', icon: 'camera' },
      { href: '/drop', label: 'Drop', icon: 'drop' },
      { href: '/reports', label: 'Reports', icon: 'reports' },
      { href: '/team', label: 'Team', icon: 'team' },
      { href: '/cv', label: 'CV', icon: 'cv' },
    ],
  },
  {
    id: 'security',
    title: 'Security',
    items: [
      { href: '/credentials', label: 'Credentials', icon: 'key' },
      { href: '/2fa', label: '2FA', icon: 'shield' },
    ],
  },
] as const

const ADMIN_MOBILE_PRIMARY: readonly NavItem[] = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/transactions', label: 'Bank', icon: 'bank' },
  { href: '/bills', label: 'Bills', icon: 'bills' },
  { href: '/payroll', label: 'Payroll', icon: 'payroll' },
] as const

const USER_NAV_ITEMS: readonly NavItem[] = [
  { href: '/add', label: 'Timesheet', icon: 'schedule' },
  { href: '/reports', label: 'Report', icon: 'reports' },
  { href: '/screenshots', label: 'Captures', icon: 'camera' },
  { href: '/drop', label: 'Drop', icon: 'drop' },
  { href: '/credentials', label: 'Credentials', icon: 'key' },
  { href: '/2fa', label: '2FA', icon: 'shield' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
] as const

function NavIcon({ name }: { name: string }) {
  const iconMap: Record<string, React.ReactNode> = {
    home: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
    schedule: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
    add_circle: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="16" />
        <line x1="8" y1="12" x2="16" y2="12" />
      </svg>
    ),
    folder: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
      </svg>
    ),
    team: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 00-3-3.87" />
        <path d="M16 3.13a4 4 0 010 7.75" />
      </svg>
    ),
    payroll: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <line x1="2" y1="10" x2="22" y2="10" />
      </svg>
    ),
    invoice: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    ),
    cv: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="2" />
        <line x1="13" y1="8" x2="17" y2="8" />
        <line x1="13" y1="11" x2="17" y2="11" />
        <line x1="7" y1="15" x2="17" y2="15" />
        <line x1="7" y1="18" x2="14" y2="18" />
      </svg>
    ),
    reports: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
    camera: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="12" cy="12" r="3.5" />
        <path d="M8 5l1.5-2h5L16 5" />
      </svg>
    ),
    drop: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12" />
        <polyline points="7 10 12 15 17 10" />
        <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
      </svg>
    ),
    settings: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
    shield: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
    key: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
      </svg>
    ),
    bank: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 10h18" />
        <path d="M5 10v8" />
        <path d="M9.5 10v8" />
        <path d="M14.5 10v8" />
        <path d="M19 10v8" />
        <path d="M3 18h18" />
        <path d="M2 10l10-6 10 6" />
      </svg>
    ),
    bills: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <line x1="7" y1="9" x2="13" y2="9" />
        <line x1="7" y1="13" x2="11" y2="13" />
        <rect x="14" y="11" width="4" height="4" rx="0.5" />
      </svg>
    ),
    affiliate: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </svg>
    ),
    more: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  }
  return iconMap[name] ? <>{iconMap[name]}</> : null
}

type BottomNavProps = {
  role: string
}

function isRouteActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== '/' && pathname.startsWith(href))
}

export default function BottomNav({ role }: BottomNavProps) {
  const pathname = usePathname()
  const isAdmin = role === 'admin'
  const [moreOpen, setMoreOpen] = useState(false)
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({})

  const toggleSection = (id: string) => {
    setCollapsedSections((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const openCommandPalette = () => {
    window.dispatchEvent(new CustomEvent('open-command-palette'))
  }

  if (!isAdmin) {
    return (
      <nav className={`${styles.nav} no-print`} id="bottom-navigation" aria-label="Primary navigation">
        <div className={styles.brand}>
          <span className={styles.brandDot} aria-hidden="true" />
          <span>MyDay</span>
        </div>
        <div className={styles.navInner}>
          {USER_NAV_ITEMS.map((item) => {
            const isActive = isRouteActive(pathname, item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.navItem} ${isActive ? styles.active : ''}`}
                id={`nav-${item.label.toLowerCase()}`}
              >
                <span className={styles.iconWrap}>
                  <NavIcon name={item.icon} />
                </span>
                <span className={styles.label}>{item.label}</span>
              </Link>
            )
          })}
        </div>
        <button
          type="button"
          className={styles.kbdHint}
          onClick={openCommandPalette}
        >
          <span>Quick jump</span>
          <kbd className={styles.kbdKey}>Ctrl K</kbd>
        </button>
      </nav>
    )
  }

  const isMoreRouteActive = ADMIN_NAV_SECTIONS.some(
    (s) =>
      s.id !== 'overview' &&
      s.items.some(
        (item) =>
          !ADMIN_MOBILE_PRIMARY.some((p) => p.href === item.href) &&
          isRouteActive(pathname, item.href)
      )
  )

  return (
    <>
      <nav className={`${styles.nav} no-print`} id="bottom-navigation" aria-label="Primary navigation">
        <div className={styles.brand}>
          <span className={styles.brandDot} aria-hidden="true" />
          <span>MyDay</span>
        </div>

        {/* Desktop Sidebar: 4 collapsible sections */}
        <div className={styles.desktopSections}>
          {ADMIN_NAV_SECTIONS.map((section) => {
            const hasActive = section.items.some((i) =>
              isRouteActive(pathname, i.href)
            )
            const isCollapsed =
              Boolean(collapsedSections[section.id]) && !hasActive

            return (
              <div key={section.id} className={styles.sectionBlock}>
                {section.title && (
                  <button
                    type="button"
                    className={styles.sectionHeader}
                    onClick={() => toggleSection(section.id)}
                    aria-expanded={!isCollapsed}
                  >
                    <span>{section.title}</span>
                    <span
                      className={`${styles.sectionChevron} ${
                        isCollapsed ? styles.sectionChevronCollapsed : ''
                      }`}
                    >
                      ▾
                    </span>
                  </button>
                )}
                {!isCollapsed && (
                  <div className={styles.sectionItems}>
                    {section.items.map((item) => {
                      const isActive = isRouteActive(pathname, item.href)
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={`${styles.navItem} ${
                            isActive ? styles.active : ''
                          }`}
                          id={`nav-${item.label.toLowerCase()}`}
                        >
                          <span className={styles.iconWrap}>
                            <NavIcon name={item.icon} />
                          </span>
                          <span className={styles.label}>{item.label}</span>
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Mobile Bottom Bar: 4 primary tabs + More */}
        <div className={styles.mobileOnlyNav}>
          {ADMIN_MOBILE_PRIMARY.map((item) => {
            const isActive = isRouteActive(pathname, item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.navItem} ${isActive ? styles.active : ''}`}
              >
                <span className={styles.iconWrap}>
                  <NavIcon name={item.icon} />
                </span>
                <span className={styles.label}>{item.label}</span>
              </Link>
            )
          })}
          <button
            type="button"
            className={`${styles.navItem} ${
              moreOpen || isMoreRouteActive ? styles.active : ''
            }`}
            style={{ background: 'transparent', border: 'none' }}
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
          >
            <span className={styles.iconWrap}>
              <NavIcon name="more" />
            </span>
            <span className={styles.label}>More</span>
          </button>
        </div>

        <button
          type="button"
          className={styles.kbdHint}
          onClick={openCommandPalette}
        >
          <span>Quick jump</span>
          <kbd className={styles.kbdKey}>Ctrl K</kbd>
        </button>
      </nav>

      {/* Mobile More Bottom Sheet */}
      {moreOpen && (
        <div
          className={styles.sheetBackdrop}
          onClick={() => setMoreOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="All navigation sections"
        >
          <div
            className={styles.sheetPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.sheetHeader}>
              <h2 className={styles.sheetTitle}>All Pages</h2>
              <button
                type="button"
                className={styles.sheetClose}
                onClick={() => setMoreOpen(false)}
              >
                Close
              </button>
            </div>

            {ADMIN_NAV_SECTIONS.filter((s) => s.title).map((section) => (
              <div key={section.id}>
                <div className={styles.sheetSectionTitle}>{section.title}</div>
                <div className={styles.sheetGrid}>
                  {section.items.map((item) => {
                    const isActive = isRouteActive(pathname, item.href)
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`${styles.sheetItem} ${
                          isActive ? styles.sheetItemActive : ''
                        }`}
                        onClick={() => setMoreOpen(false)}
                      >
                        <NavIcon name={item.icon} />
                        <span>{item.label}</span>
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
