import type { Metadata } from 'next'
import { DM_Sans, Inter } from 'next/font/google'
import './globals.css'

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
})

const inter = Inter({
  subsets: ['latin', 'vietnamese'],
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'MyDay',
  description: 'MyDay — Timesheet, payroll, invoicing, and team back-office.',
  other: {
    'theme-color': '#020617',
  },
}

import { Toaster } from 'sonner'
import Providers from '@/components/Providers'
import SkipToContent from '@/components/SkipToContent'
import { LiquidAtmosphere } from '@/components/ui/LiquidAtmosphere'

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`dark ${dmSans.variable} ${inter.variable}`}>
      <body>
        <LiquidAtmosphere />
        <SkipToContent />
        <Toaster position="bottom-center" richColors theme="dark" closeButton />
        <Providers>
          <div className="relative z-[1]">
            {children}
          </div>
        </Providers>
      </body>
    </html>
  )
}
