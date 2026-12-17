import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { SwRegister } from '@/components/SwRegister';
import './globals.css';

export const metadata: Metadata = {
  title: 'YT Phụ đề Việt',
  description: 'Xem lại video YouTube với phụ đề tiếng Việt đã dịch',
  applicationName: 'Phụ đề Việt',
  appleWebApp: { capable: true, title: 'Phụ đề Việt', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  themeColor: '#0f0f0f',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
