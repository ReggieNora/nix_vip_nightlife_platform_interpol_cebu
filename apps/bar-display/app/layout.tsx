import type { Metadata, Viewport } from 'next';
import { NixSplashIntro } from '@nix/ui/splash';
import { InstallPwaBanner } from '@nix/ui/pwa';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nix Bar • Interpol Cebu',
  description: 'iPadOS service-well bar fulfillment terminal for Interpol Cebu.',
  applicationName: 'Nix Bar',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Nix Bar',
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
    <html lang="en" className="dark overscroll-none">
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="mobile-web-app-capable" content="yes" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="h-[100dvh] w-full overflow-hidden overscroll-none touch-manipulation select-none bg-[#090512] font-sans antialiased">
        <NixSplashIntro>{children}</NixSplashIntro>
        <InstallPwaBanner
          appName="Nix Bar"
          subtitle="Install on iPad for full-screen service-well alerts"
        />
      </body>
    </html>
  );
}
