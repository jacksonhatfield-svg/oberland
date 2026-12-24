'use client';
import { useEffect, useRef, useState } from 'react';
import { preload } from '@/game/data.js';
import { Loading } from '@/game/ui/loading.js';

/** Mounts the three.js game. All game code lives in /game and is loaded only in the browser. */
export default function Game() {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let game: { dispose: () => void } | undefined;
    if (host.current) Loading.on(host.current); // paper and contours are up before the game itself has arrived
    preload();
    import('@/game/main.js')
      .then(async (m) => {
        if (disposed || !host.current) return;
        game = await m.start(host.current);
        if (disposed) game?.dispose();
      })
      .catch((err) => {
        console.error(err);
        if (disposed) return;
        if (!navigator.onLine) addEventListener('online', () => location.reload(), { once: true }); // what has arrived is in the cache
        setFailed(true);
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
        <div className="ui">
          <div className="screen message paper" role="alert">
            <div className="framed">
              <h2>Oberland did not start</h2>
              <p>Part of the game failed to load. Check your connection and try again.</p>
              <button className="arm arm-m" type="button" onClick={() => location.reload()}>
                <i className="tip white" />
                <i className="tip red" />
                <i className="tip white" />
                <i className="tip face" />
                <span className="on">
                  <b>Reload</b>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
