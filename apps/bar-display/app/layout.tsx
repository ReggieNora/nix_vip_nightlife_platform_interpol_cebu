import type { Metadata, Viewport } from 'next';
import { NixSplashIntro } from '@nix/ui/splash';
import './globals.css';

export const metadata: Metadata = {
  title: 'Interpol Bar • Nix Service Well',
  description: 'iPadOS service-well bar fulfillment terminal for Interpol Cebu.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Interpol Bar',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#090512',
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
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="h-[100dvh] w-full overflow-hidden overscroll-none touch-manipulation select-none bg-[#090512] font-sans antialiased">
        <NixSplashIntro>{children}</NixSplashIntro>
      </body>
    </html>
  );
}
