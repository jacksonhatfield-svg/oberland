import type { Metadata, Viewport } from 'next';
import './globals.css';
import '../game/ui/ui.css';

const description = 'Ski, snowboard, wingsuit, pogo and fly through a life-size Lauterbrunnen valley, built from Swiss open data. Free, in the browser.';
// The picture in shared links is app/opengraph-image.jpg. Links need full addresses, so the public one is set here.
export const metadata: Metadata = {
  metadataBase: new URL('https://oberland.vercel.app'),
  title: 'Oberland: open-world sports in the Lauterbrunnen valley',
  description,
  applicationName: 'Oberland',
  alternates: { canonical: '/' },
  openGraph: { type: 'website', url: '/', siteName: 'Oberland', title: 'Oberland', description, locale: 'en_GB' },
  twitter: { card: 'summary_large_image', title: 'Oberland', description },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#faf8f1' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {['istok-web-400', 'istok-web-700', 'old-standard-400'].map((f) => <link key={f} rel="preload" as="font" type="font/woff2" crossOrigin="" href={`/fonts/${f}.woff2`} />)}
      </head>
      <body>{children}</body>
    </html>
  );
}
