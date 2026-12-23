import Game from '@/components/Game';

export default function Page() {
  return (
    <main>
      <h1 className="sr-only">Oberland: open-world extreme sports in the Lauterbrunnen valley</h1>
      <Game />
      <noscript>
        <p className="no-script">Oberland is a game and needs JavaScript. Turn it on for this site and reload.</p>
      </noscript>
    </main>
  );
}
