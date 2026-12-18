import { redirect } from 'next/navigation'
import BottomNav from '@/components/BottomNav'
import CommandPalette from '@/components/CommandPalette'
import { VaultProvider } from '@/components/VaultContext'
import styles from './AppShell.module.css'
import { getAuthUser } from '@/utils/getAuthUser'
import { createAdminClient } from '@/utils/supabase/admin'

import GlobalHeader from './Header'

export default async function AppShellLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getAuthUser()
  if (!user) redirect('/auth/signout?message=Session+expired+or+account+inactive')
  const role = user.role || 'user'

  let payees: { id: string; alias: string; bank_code: string; account_number: string }[] = []
  if (role === 'admin') {
    const admin = createAdminClient()
    const { data } = await admin
      .from('bank_payees')
      .select('id, alias, bank_code, account_number')
      .order('is_favorite', { ascending: false })
      .order('alias', { ascending: true })
      .limit(40)
    payees = (data ?? []) as typeof payees
  }

  return (
    <VaultProvider>
      <div className={styles.shell}>
        <main className={styles.main} id="main-content">
          <div className="container animate-fade-in">
            <GlobalHeader />
            {children}
            <footer className="no-print mt-10 mb-20 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-4 text-[11px] text-slate-500 lg:mb-4">
              <span>
                MyDay{' '}
                <span className="font-mono text-slate-400">
                  v{process.env.NEXT_PUBLIC_APP_VERSION || '0.1.0'}
                </span>
                {process.env.NEXT_PUBLIC_GIT_SHA ? (
                  <>
                    {' '}
                    ·{' '}
                    <code className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                      {process.env.NEXT_PUBLIC_GIT_SHA}
                    </code>
                  </>
                ) : null}
              </span>
              {process.env.NEXT_PUBLIC_BUILD_TIME ? (
                <span className="tabular-nums">
                  Build {process.env.NEXT_PUBLIC_BUILD_TIME}
                </span>
              ) : null}
            </footer>
          </div>
        </main>
        <BottomNav role={role} />
        <CommandPalette role={role} payees={payees} />
      </div>
    </VaultProvider>
  )
}
