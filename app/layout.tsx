import type { Metadata, Viewport } from 'next';
import './globals.css';
import '../game/ui/ui.css';

export const metadata: Metadata = {
  title: 'Oberland: open-world sports in the Lauterbrunnen valley',
  description: 'Ski, snowboard, wingsuit, pogo and fly through a 1:1 Lauterbrunnen valley built from Swiss open data. Runs in the browser.',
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
