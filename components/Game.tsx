'use client';
import { useEffect, useRef } from 'react';

/** Mounts the three.js game. All game code lives in /game and is loaded only in the browser. */
export default function Game() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false;
    let game: { dispose: () => void } | undefined;
    import('@/game/main.js').then(async (m) => {
      if (disposed || !host.current) return;
      game = await m.start(host.current);
      if (disposed) game?.dispose();
    });
    return () => {
      disposed = true;
      game?.dispose();
    };
  }, []);
  return <div ref={host} className="game-host" />;
}
