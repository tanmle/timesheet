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
          </div>
        </main>
        <BottomNav role={role} />
        <CommandPalette role={role} payees={payees} />
      </div>
    </VaultProvider>
  )
}
