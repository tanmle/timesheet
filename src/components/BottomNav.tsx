'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'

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
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
    folder: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
      </svg>
    ),
    reports: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
    team: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
    payroll: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <line x1="2" y1="10" x2="22" y2="10" />
      </svg>
    ),
    bank: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 21h18" />
        <path d="M3 10h18" />
        <path d="M5 6l7-3 7 3" />
        <path d="M4 10v11" />
        <path d="M20 10v11" />
        <path d="M8 14v3" />
        <path d="M12 14v3" />
        <path d="M16 14v3" />
      </svg>
    ),
    invoice: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <polyline points="10 9 9 9 8 9" />
      </svg>
    ),
    cv: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <circle cx="10" cy="13" r="2" />
        <path d="M7 18c0-1.5 1.3-2.5 3-2.5s3 1 3 2.5" />
      </svg>
    ),
    settings: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
    schedule: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
        <path d="M9 16l2 2 4-4" />
      </svg>
    ),
    shield: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
    key: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
      </svg>
    ),
    camera: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
        <circle cx="12" cy="13" r="4" />
      </svg>
    ),
    drop: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12" />
        <path d="m8 11 4 4 4-4" />
        <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
      </svg>
    ),
    bills: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <path d="M14 14h3v3h-3zM20 14v3h1M14 20h7" />
      </svg>
    ),
    affiliate: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </svg>
    ),
    more: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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

function SidebarNavItem({
  item,
  isActive,
}: {
  item: NavItem
  isActive: boolean
}) {
  if (isActive) {
    return (
      <GlassButton
        asChild
        size="md"
        material="tinted"
        className="w-full justify-start bg-indigo-600 !text-white"
        icon={<NavIcon name={item.icon} />}
      >
        <Link href={item.href} id={`nav-${item.label.toLowerCase()}`}>
          {item.label}
        </Link>
      </GlassButton>
    )
  }

  return (
    <Link
      href={item.href}
      id={`nav-${item.label.toLowerCase()}`}
      className="flex h-10 items-center gap-3 rounded-full px-3.5 text-sm font-medium !text-slate-400 transition-colors hover:bg-white/[0.06] hover:!text-slate-100 [&_svg]:size-4 [&_svg]:shrink-0"
    >
      <NavIcon name={item.icon} />
      <span className="truncate">{item.label}</span>
    </Link>
  )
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
      <nav
        className="no-print fixed right-3 bottom-3 left-3 z-50 mx-auto max-w-[600px] rounded-3xl border border-white/15 bg-slate-950/80 px-2 py-1.5 backdrop-blur-xl lg:top-3 lg:right-auto lg:bottom-3 lg:left-3 lg:m-0 lg:flex lg:w-56 lg:max-w-none lg:flex-col lg:gap-4 lg:rounded-3xl lg:border-white/10 lg:bg-slate-950/75 lg:p-4"
        id="bottom-navigation"
        aria-label="Primary navigation"
      >
        <div className="hidden items-center gap-2.5 px-2 pt-1 lg:flex">
          <span
            className="size-2.5 rounded-full bg-gradient-to-br from-indigo-400 to-emerald-400 shadow-[0_0_12px_rgba(129,140,248,0.5)]"
            aria-hidden="true"
          />
          <span className="text-[15px] font-extrabold tracking-tight text-slate-100">
            MyDay
          </span>
        </div>

        {/* Desktop links */}
        <div className="hidden min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5 lg:flex">
          {USER_NAV_ITEMS.map((item) => (
            <SidebarNavItem
              key={item.href}
              item={item}
              isActive={isRouteActive(pathname, item.href)}
            />
          ))}
        </div>

        {/* Mobile bottom bar */}
        <div className="flex items-center justify-between gap-1 overflow-x-auto lg:hidden">
          {USER_NAV_ITEMS.map((item) => {
            const isActive = isRouteActive(pathname, item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-w-[52px] flex-col items-center gap-0.5 rounded-2xl px-2.5 py-1.5 text-[10px] font-semibold transition-colors [&_svg]:size-5 ${
                  isActive
                    ? 'bg-indigo-500/20 !text-indigo-300'
                    : '!text-slate-400 hover:!text-slate-200'
                }`}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </div>

        <div className="hidden lg:block">
          <GlassButton
            type="button"
            size="md"
            material="clear"
            className="w-full justify-between"
            onClick={openCommandPalette}
          >
            <span>Quick jump</span>
            <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold">
              Ctrl K
            </kbd>
          </GlassButton>
        </div>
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
      <nav
        className="no-print fixed right-3 bottom-3 left-3 z-50 mx-auto max-w-[600px] rounded-3xl border border-white/15 bg-slate-950/80 px-2 py-1.5 backdrop-blur-xl lg:top-3 lg:right-auto lg:bottom-3 lg:left-3 lg:m-0 lg:flex lg:w-56 lg:max-w-none lg:flex-col lg:gap-4 lg:rounded-3xl lg:border-white/10 lg:bg-slate-950/75 lg:p-4"
        id="bottom-navigation"
        aria-label="Primary navigation"
      >
        <div className="hidden items-center gap-2.5 px-2 pt-1 lg:flex">
          <span
            className="size-2.5 rounded-full bg-gradient-to-br from-indigo-400 to-emerald-400 shadow-[0_0_12px_rgba(129,140,248,0.5)]"
            aria-hidden="true"
          />
          <span className="text-[15px] font-extrabold tracking-tight text-slate-100">
            MyDay
          </span>
        </div>

        {/* Desktop Sidebar: plain panel + collapsible sections + GlassButton on active */}
        <div className="hidden min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5 lg:flex">
          {ADMIN_NAV_SECTIONS.map((section) => {
            const hasActive = section.items.some((i) =>
              isRouteActive(pathname, i.href)
            )
            const isCollapsed =
              Boolean(collapsedSections[section.id]) && !hasActive

            return (
              <div key={section.id} className="flex flex-col gap-1">
                {section.title && (
                  <button
                    type="button"
                    className="flex items-center justify-between px-3 py-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase transition-colors hover:text-slate-300"
                    onClick={() => toggleSection(section.id)}
                    aria-expanded={!isCollapsed}
                  >
                    <span>{section.title}</span>
                    <span
                      className={`text-[10px] transition-transform ${
                        isCollapsed ? '-rotate-90' : ''
                      }`}
                    >
                      ▾
                    </span>
                  </button>
                )}

                {!isCollapsed && (
                  <div className="flex flex-col gap-1">
                    {section.items.map((item) => (
                      <SidebarNavItem
                        key={item.href}
                        item={item}
                        isActive={isRouteActive(pathname, item.href)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Mobile Bottom Bar: 4 primary tabs + More */}
        <div className="flex items-center justify-around gap-1 lg:hidden">
          {ADMIN_MOBILE_PRIMARY.map((item) => {
            const isActive = isRouteActive(pathname, item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-w-[54px] flex-col items-center gap-0.5 rounded-2xl px-2.5 py-1.5 text-[10px] font-semibold transition-colors [&_svg]:size-5 ${
                  isActive
                    ? 'bg-indigo-500/20 !text-indigo-300'
                    : '!text-slate-400 hover:!text-slate-200'
                }`}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}</span>
              </Link>
            )
          })}

          <button
            type="button"
            className={`flex min-w-[54px] cursor-pointer flex-col items-center gap-0.5 rounded-2xl px-2.5 py-1.5 text-[10px] font-semibold transition-colors [&_svg]:size-5 ${
              moreOpen || isMoreRouteActive
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
          >
            <NavIcon name="more" />
            <span>More</span>
          </button>
        </div>

        <div className="hidden lg:block">
          <GlassButton
            type="button"
            size="md"
            material="clear"
            className="w-full justify-between"
            onClick={openCommandPalette}
          >
            <span>Quick jump</span>
            <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold">
              Ctrl K
            </kbd>
          </GlassButton>
        </div>
      </nav>

      {/* Mobile More Dialog */}
      <GlassDialog open={moreOpen} onOpenChange={setMoreOpen}>
        <GlassDialogContent>
          <GlassDialogTitle>All Pages</GlassDialogTitle>

          <div className="flex min-h-0 max-h-[60dvh] flex-col gap-4 overflow-y-auto pr-1">
            {ADMIN_NAV_SECTIONS.filter((s) => s.title).map((section) => (
              <div key={section.id} className="flex flex-col gap-2">
                <div className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  {section.title}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {section.items.map((item) => {
                    const isActive = isRouteActive(pathname, item.href)
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-sm font-medium transition-colors [&_svg]:size-4 [&_svg]:shrink-0 ${
                          isActive
                            ? 'border-indigo-400/40 bg-indigo-500/20 !text-indigo-200'
                            : 'border-white/10 bg-white/[0.04] !text-slate-200 hover:bg-white/[0.08]'
                        }`}
                        onClick={() => setMoreOpen(false)}
                      >
                        <NavIcon name={item.icon} />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>

          <GlassDialogFooter>
            <GlassDialogClose>Close</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </>
  )
}
