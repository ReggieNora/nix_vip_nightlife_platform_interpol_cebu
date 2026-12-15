import type { Metadata, Viewport } from 'next';
import { NixSplashIntro } from '@nix/ui/splash';
import { InstallPwaBanner } from '@nix/ui/pwa';
import './globals.css';

export const metadata: Metadata = {
  title: 'Interpol VIP • Nix',
  description:
    'Interactive VIP floorplan, 30-second GCash escrow checkout, QR door passes, and live staff operations for Interpol Cebu.',
  applicationName: 'Interpol VIP',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Interpol VIP',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#07050f',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <meta name="mobile-web-app-capable" content="yes" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="h-[100dvh] min-h-[100dvh] w-full overflow-hidden flex items-center justify-center bg-[#090512] bg-[radial-gradient(ellipse_90%_45%_at_50%_0%,rgba(126,34,206,0.34)_0%,rgba(76,29,149,0.16)_48%,transparent_82%),radial-gradient(circle_at_50%_52%,rgba(147,51,234,0.14)_0%,transparent_55%)] font-sans antialiased">
        <NixSplashIntro>{children}</NixSplashIntro>
        <InstallPwaBanner
          appName="Interpol VIP"
          subtitle="Install for instant bottle & table service alerts"
        />
      </body>
    </html>
  );
}
