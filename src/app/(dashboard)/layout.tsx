import { redirect } from 'next/navigation'
import BottomNav from '@/components/BottomNav'
import CommandPalette from '@/components/CommandPalette'
import { VaultProvider } from '@/components/VaultContext'
import styles from './AppShell.module.css'
import { getAuthUser } from '@/utils/getAuthUser'

import GlobalHeader from './Header'

export default async function AppShellLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getAuthUser()
  if (!user) redirect('/auth/signout?message=Session+expired+or+account+inactive')
  const role = user.role || 'user'

  return (
    <VaultProvider>
      <div className={styles.shell}>
        <main className={styles.main} id="main-content">
          <div className="container animate-fade-in">
            <GlobalHeader />
            {children}
          </div>
        </main>
        <BottomNav role={role} />
        <CommandPalette role={role} />
      </div>
    </VaultProvider>
  )
}
