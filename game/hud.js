// Heads-up display, start screen, map / fast travel and settings. Plain DOM so it stays crisp over the canvas.
import { SPORTS } from './sports/index.js';
import { PLACES } from './places.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const ICONS = {
  walk: '<circle cx="12" cy="5" r="2"/><path d="M10 22l2-7-3-3 1-5 4 2 3 2M8 13l1-6M12 15l3 3 1 4"/>',
  ski: '<circle cx="14" cy="5" r="2"/><path d="M3 18l17 4M8 11l4-3 3 4-3 3 2 5M12 8l5 3"/>',
  board: '<circle cx="13" cy="5" r="2"/><path d="M4 16c5 4 11 5 16 3M9 10l4-2 2 5-3 2 2 3M13 8l5 1"/>',
  wingsuit: '<circle cx="12" cy="4" r="2"/><path d="M12 6l9 5-6 3-3 7-3-7-6-3z"/>',
  superman: '<circle cx="18" cy="6" r="2"/><path d="M16 8L4 14M16 8l-3 6 6 4M4 14l5 1"/>',
  pogo: '<circle cx="12" cy="4" r="2"/><path d="M12 6v10M8 9h8M9 16h6M12 16v5M10 22h4"/>',
};
const icon = (id) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[id] || ''}</svg>`;

export class Hud {
  constructor(host, game) {
    this.game = game;
    const root = (this.root = el('div', 'hud')); host.appendChild(root);
    root.innerHTML = `
      <div class="hud-loading" role="status"><div class="hud-title">Oberland</div><div class="hud-sub">Lauterbrunnen valley · 1:1</div><div class="hud-bar"><i></i></div><div class="hud-loadtext">Loading the valley…</div></div>
      <div class="hud-play" hidden>
        <div class="hud-place"><b class="place-name">Lauterbrunnental</b><span class="place-alt"></span></div>
        <button class="hud-mini" type="button" aria-label="Open map and fast travel"><canvas width="176" height="176"></canvas><span>M · map</span></button>
        <div class="hud-speed"><div><b class="speed-num">0</b><span>km/h</span></div><em class="speed-stat"></em></div>
        <div class="hud-hint"></div>
        <div class="hud-toast" aria-live="polite"></div>
        <nav class="hud-sports" aria-label="Sport"></nav>
      </div>
      <div class="hud-overlay hud-start" hidden>
        <div class="panel">
          <div class="hud-title">Oberland</div>
          <p class="lede">The Lauterbrunnen valley at 1:1 — every cliff, building and tree from Swiss survey data. Ski it, board it, jump off it, fly over it, or bounce through it on a pogo stick.</p>
          <button class="primary start-btn" type="button">Click to play</button>
          <dl class="keys">
            <dt>WASD / arrows</dt><dd>move, steer, lean</dd><dt>Mouse</dt><dd>look around</dd><dt>Space</dt><dd>jump · launch · parachute</dd><dt>Shift</dt><dd>run · tuck · boost</dd>
            <dt>1 – 6</dt><dd>walk, ski, snowboard, wingsuit, fly, pogo</dd><dt>M</dt><dd>map, fast travel, time of day, settings</dd><dt>R</dt><dd>back to the last spawn</dd><dt>Gamepad</dt><dd>sticks, A jump, RT boost, LB/RB sport, Y map</dd>
          </dl>
        </div>
      </div>
      <div class="hud-overlay hud-map" hidden>
        <div class="panel wide">
          <div class="map-col"><canvas class="map-canvas" width="560" height="560"></canvas></div>
          <div class="side-col">
            <h2>Fast travel</h2><div class="places"></div>
            <h2>Conditions</h2>
            <label>Time of day <output class="time-out"></output><input class="time-in" type="range" min="5.5" max="19.25" step="0.25"></label>
            <label>Snow line <output class="snow-out"></output><input class="snow-in" type="range" min="700" max="2600" step="20"></label>
            <label>Graphics <select class="quality-in"><option value="low">Low — older laptops</option><option value="medium">Medium</option><option value="high">High — dedicated GPU</option></select></label>
            <button class="primary close-btn" type="button">Back to the valley (M)</button>
            <p class="credit">Terrain, buildings, imagery © swisstopo. Streams, roads, lifts © OpenStreetMap contributors via Overture Maps.</p>
          </div>
        </div>
      </div>`;
    const q = (s) => root.querySelector(s);
    this.loading = q('.hud-loading'); this.play = q('.hud-play'); this.start = q('.hud-start'); this.map = q('.hud-map');
    this.placeName = q('.place-name'); this.placeAlt = q('.place-alt'); this.speedNum = q('.speed-num'); this.speedStat = q('.speed-stat'); this.hint = q('.hud-hint'); this.toastEl = q('.hud-toast');
    this.mini = q('.hud-mini canvas').getContext('2d'); this.mapCanvas = q('.map-canvas');
    const bar = q('.hud-sports');
    this.sportBtns = SPORTS.map((s) => {
      const b = el('button', 'sport', `${icon(s.id)}<span>${s.name}</span><kbd>${s.key}</kbd>`); b.type = 'button'; b.title = s.name;
      b.addEventListener('click', () => { game.setSport(s.id); game.resume(); }); bar.appendChild(b); return b;
    });
    const places = q('.places');
    PLACES.forEach((p) => {
      const b = el('button', 'place', `<b>${p.name}</b><span>${p.blurb}</span>`); b.type = 'button';
      b.addEventListener('click', () => { game.travel(p.id); this.showMap(false); game.resume(); }); places.appendChild(b);
    });
    q('.start-btn').addEventListener('click', () => game.resume());
    q('.close-btn').addEventListener('click', () => { this.showMap(false); game.resume(); });
    q('.hud-mini').addEventListener('click', () => this.showMap(true));
    this.timeIn = q('.time-in'); this.timeOut = q('.time-out'); this.snowIn = q('.snow-in'); this.snowOut = q('.snow-out'); this.qualityIn = q('.quality-in');
    this.timeIn.addEventListener('input', () => { game.setHour(+this.timeIn.value); this.syncSettings(); });
    this.snowIn.addEventListener('input', () => { game.setSnowLine(+this.snowIn.value); this.syncSettings(); });
    this.qualityIn.addEventListener('change', () => game.setQuality(this.qualityIn.value));
    this.mapCanvas.addEventListener('click', (e) => {
      const r = this.mapCanvas.getBoundingClientRect(), s = game.terrain.size;
      game.travelTo(((e.clientX - r.left) / r.width) * s, ((e.clientY - r.top) / r.height) * s); this.showMap(false); game.resume();
    });
    this.toastT = 0; this.mapOpen = false;
  }
  setProgress(f, text) { this.loading.querySelector('i').style.width = `${Math.round(f * 100)}%`; if (text) this.loading.querySelector('.hud-loadtext').textContent = text; }
  ready() { this.loading.hidden = true; this.play.hidden = false; this.start.hidden = false; this.syncSettings(); }
  showStart(on) { this.start.hidden = !on; }
  showMap(on) { this.mapOpen = on; this.map.hidden = !on; if (on) { this.start.hidden = true; this.game.input.unlock(); this.drawMap(this.mapCanvas.getContext('2d'), 560, null); this.syncSettings(); } }
  syncSettings() {
    const g = this.game; this.timeIn.value = g.sky.hour; const h = Math.floor(g.sky.hour), m = Math.round((g.sky.hour - h) * 60);
    this.timeOut.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    this.snowIn.value = g.terrain.snowLine; this.snowOut.textContent = `${Math.round(g.terrain.snowLine)} m`; this.qualityIn.value = g.qualityName;
  }
  setSport(id) { SPORTS.forEach((s, i) => { this.sportBtns[i].classList.toggle('active', s.id === id); this.sportBtns[i].setAttribute('aria-pressed', s.id === id); if (s.id === id) this.hint.textContent = s.hint; }); }
  toast(text, ms = 2200) { this.toastEl.textContent = text; this.toastEl.classList.add('show'); clearTimeout(this._tt); this._tt = setTimeout(() => this.toastEl.classList.remove('show'), ms); }
  setPhoto(on) { this.root.classList.toggle('photo', on); }

  /** Shaded relief map from the aerial image and the heights. */
  buildMapImage(data, terrain) {
    const S = 560, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
    x.drawImage(data.albedo, 0, 0, S, S); const im = x.getImageData(0, 0, S, S), d = im.data, k = terrain.size / S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const wx = (i + 0.5) * k, wz = (j + 0.5) * k, h = terrain.height(wx, wz), hx = terrain.height(wx + k, wz) - h, hz = terrain.height(wx, wz + k) - h;
      const sh = Math.max(0.25, Math.min(1.5, 0.95 + (-hx * -0.7 + -hz * -0.7) / k * 0.55)), snow = Math.max(0, Math.min(1, (h - terrain.snowLine) / 200)), o = (j * S + i) * 4;
      for (let cc = 0; cc < 3; cc++) d[o + cc] = Math.min(255, (d[o + cc] * (1 - snow) + 235 * snow) * sh * 1.25);
    }
    x.putImageData(im, 0, 0); this.mapImage = c;
  }
  drawMap(ctx, S, center) {
    const g = this.game, p = g.player, size = g.terrain.size;
    ctx.save(); ctx.clearRect(0, 0, S, S);
    let scale = S / size, ox = 0, oz = 0;
    if (center) { const span = 1500; scale = S / span; ox = p.pos.x - span / 2; oz = p.pos.z - span / 2; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, 7); ctx.clip(); ctx.fillStyle = '#0e1a22'; ctx.fillRect(0, 0, S, S); }
    if (this.mapImage) ctx.drawImage(this.mapImage, -ox * scale, -oz * scale, size * scale, size * scale);
    ctx.font = center ? '600 10px system-ui' : '600 12px system-ui'; ctx.textAlign = 'center';
    for (const pl of PLACES) {
      if (pl.alt) continue; const x = (pl.x - ox) * scale, y = (pl.z - oz) * scale;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(10,20,28,.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, center ? 2.5 : 4, 0, 7); ctx.stroke(); ctx.fill();
      if (!center) { ctx.strokeText(pl.name, x, y - 8); ctx.fillText(pl.name, x, y - 8); }
    }
    const px = (p.pos.x - ox) * scale, py = (p.pos.z - oz) * scale;
    ctx.translate(px, py); ctx.rotate(-p.yaw + Math.PI); ctx.fillStyle = '#ff5a2a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.restore();
  }
  update(dt, frame) {
    const g = this.game, p = g.player;
    const kmh = p.vel.length() * 3.6; this.speedNum.textContent = Math.round(kmh);
    this.speedStat.textContent = g.sport.stat ? g.sport.stat(p, g.world) : '';
    if (frame % 6 === 0) {
      this.placeAlt.textContent = `${Math.round(p.pos.y).toLocaleString('en-GB')} m`;
      const pl = g.nearest; this.placeName.textContent = pl ? pl.name : 'Lauterbrunnental';
      this.drawMap(this.mini, 176, true);
    }
  }
  dispose() { this.root.remove(); }
}
