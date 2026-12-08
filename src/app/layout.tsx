import type { Metadata } from 'next'
import { Cairo, Inter } from 'next/font/google'
import './globals.css'
import { AppShell } from '@/components/AppShell'
import { LanguageProvider } from '@/components/LanguageProvider'

const cairo=Cairo({subsets:['arabic','latin'],variable:'--font-cairo',display:'swap'})
const inter=Inter({subsets:['latin'],variable:'--font-inter',display:'swap'})

export const metadata: Metadata = { title: 'هوس كافيه | Hawas Cafe', description: 'هوس كافيه | Hawas Cafe — Specialty coffee, point of sale, and cafe operations.' }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl" className={`${cairo.variable} ${inter.variable}`}><body><LanguageProvider><AppShell>{children}</AppShell></LanguageProvider></body></html>
}
