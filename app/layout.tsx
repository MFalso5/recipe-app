import type { Metadata, Viewport } from 'next'
import '../styles/globals.css'
import AppNav from '@/components/AppNav'

export const metadata: Metadata = {
  title: 'Recipe Collector',
  description: 'Your personal recipe library',
  applicationName: 'Recipes',
  appleWebApp: { capable: true, title: 'Recipes', statusBarStyle: 'default' },
  icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' }
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F5F5F7'
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppNav />
        {children}
      </body>
    </html>
  )
}
