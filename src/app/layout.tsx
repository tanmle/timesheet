import type { Metadata } from 'next'
import { DM_Sans, Inter } from 'next/font/google'
import './globals.css'

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
  weight: ['400', '500', '600', '700', '800'],
})

const inter = Inter({
  subsets: ['latin', 'vietnamese'],
  variable: '--font-inter',
  display: 'swap',
  weight: ['400', '500', '600', '700', '800'],
})

export const metadata: Metadata = {
  title: 'Personal Timesheet',
  description: 'A premium personal timesheet and payroll management application.',
  other: {
    'theme-color': '#020617',
  },
}

import { Toaster } from 'sonner'
import Providers from '@/components/Providers'
import SkipToContent from '@/components/SkipToContent'

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${dmSans.variable} ${inter.variable}`}>
      <body>
        <SkipToContent />
        <Toaster position="bottom-center" richColors theme="dark" closeButton />
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  )
}
