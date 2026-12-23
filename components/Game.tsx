'use client';
import { useEffect, useRef, useState } from 'react';

/** Mounts the three.js game. All game code lives in /game and is loaded only in the browser. */
export default function Game() {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let game: { dispose: () => void } | undefined;
    import('@/game/main.js')
      .then(async (m) => {
        if (disposed || !host.current) return;
        game = await m.start(host.current);
        if (disposed) game?.dispose();
      })
      .catch((err) => {
        console.error(err);
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
      game?.dispose();
    };
  }, []);
  return (
    <>
      <div ref={host} className="game-host" />
      {failed && (
        <div className="hud">
          <div className="hud-message" role="alert">
            <div>
              <h2>Oberland did not start</h2>
              <p>Part of the game failed to load. Check your connection and try again.</p>
              <button className="primary" type="button" onClick={() => location.reload()}>
                Reload
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
