import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Oberland — Lauterbrunnen valley, open-world extreme sports',
  description: 'Ski, snowboard, wingsuit, pogo and fly through a 1:1 Lauterbrunnen valley built from Swiss open data. Runs in the browser.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0e1a22' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
