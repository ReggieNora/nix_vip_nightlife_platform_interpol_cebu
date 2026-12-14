import type { Metadata, Viewport } from 'next';
import { NixSplashIntro } from '@nix/ui/splash';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nix • Interpol Cebu VIP',
  description:
    'Interactive VIP floorplan, 30-second GCash escrow checkout, QR door passes, and live staff operations for Interpol Cebu.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#07040F',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="h-[100dvh] min-h-[100dvh] w-full overflow-hidden flex items-center justify-center bg-[#090512] bg-[radial-gradient(ellipse_90%_45%_at_50%_0%,rgba(126,34,206,0.34)_0%,rgba(76,29,149,0.16)_48%,transparent_82%),radial-gradient(circle_at_50%_52%,rgba(147,51,234,0.14)_0%,transparent_55%)] font-sans antialiased">
        <NixSplashIntro>{children}</NixSplashIntro>
      </body>
    </html>
  );
}
