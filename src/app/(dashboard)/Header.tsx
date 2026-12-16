import Link from 'next/link'
import { GlassButton } from '@/components/liquid-glass'
import NotificationCenter from '@/components/NotificationCenter'
import { getAuthUser } from '@/utils/getAuthUser'
import { signOut } from './actions'
import styles from './page.module.css'

export default async function GlobalHeader() {
  const user = await getAuthUser()
  if (!user) return null

  const now = new Date()
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: 'numeric',
      hour12: false,
    }).format(now)
  )
  let greeting = 'Good Evening'
  if (hour < 12) greeting = 'Good Morning'
  else if (hour < 17) greeting = 'Good Afternoon'

  const currentDate = now.toLocaleDateString('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  const initial =
    user.full_name?.charAt(0) || user.email?.charAt(0)?.toUpperCase() || '?'
  const firstName = user.full_name?.split(' ')[0] || 'User'

  return (
    <header
      className={`${styles.header} animate-fade-in-up no-print`}
      style={{ marginBottom: 'var(--space-4)' }}
      suppressHydrationWarning
    >
      <div className={styles.headerTop}>
        <div>
          <p className={styles.greeting} suppressHydrationWarning>
            {greeting}
          </p>
          <h1 className={styles.userName}>{firstName}</h1>
        </div>

        {/* 48px (lg) row matching GlassPopoverTrigger height, 8px gap */}
        <div className="flex items-center gap-2">
          <NotificationCenter userId={user.id} />

          <form action={signOut}>
            <GlassButton
              type="submit"
              size="lg"
              material="clear"
              className="w-12 !px-0 text-rose-400"
              aria-label="Sign Out"
              title="Sign Out"
              icon={
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              }
            />
          </form>

          <GlassButton
            asChild
            size="lg"
            material="tinted"
            className="w-12 !px-0 bg-indigo-600 !text-white font-bold"
            aria-label="Profile & Settings"
            title="Profile & Settings"
          >
            <Link href="/settings" id="user-avatar">
              {initial}
            </Link>
          </GlassButton>
        </div>
      </div>

      <p className={styles.date} suppressHydrationWarning>
        {currentDate}
      </p>
    </header>
  )
}
