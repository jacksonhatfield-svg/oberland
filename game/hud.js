// Heads-up display and every screen: loading, title, pause, map and photo. Plain DOM, so it stays crisp over the canvas.
// It only shows state and calls back into `game`; main.js decides what happens.
import { SPORTS } from './sports/index.js';
import { PLACES } from './places.js';
import { clock } from './settings.js';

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

const KEYS = `
  <dl class="keys">
    <dt>WASD</dt><dd>steer and lean, or arrow keys</dd><dt>Mouse</dt><dd>look, scroll to zoom</dd><dt>Space</dt><dd>jump, hold to charge</dd><dt>Shift</dt><dd>run, tuck, boost</dd>
    <dt>E</dt><dd>grab, or open the parachute</dd><dt>Q</dt><dd>brake</dd><dt>R</dt><dd>rewind 3 seconds, hold to go back to the start</dd><dt>1 to 6</dt><dd>change sport at any moment</dd>
    <dt>M</dt><dd>map and settings</dd><dt>P</dt><dd>photo mode</dd><dt>T</dt><dd>time of day, or [ and ]</dd><dt>N</dt><dd>sound on or off</dd>
  </dl>`;
const NO_FLOW = { value: 0, multiplier: 1 };

export class Hud {
  constructor(host, game) {
    this.game = game;
    const root = (this.root = el('div', 'hud')); host.appendChild(root); root.dataset.state = 'loading';
    root.innerHTML = `
      <div class="hud-play" inert>
        <div class="hud-place plate"><b class="place-name">Lauterbrunnental</b><span class="place-alt"></span></div>
        <button class="hud-mini" type="button" aria-label="Open map and settings"><canvas width="264" height="264"></canvas><span class="plate">M · map</span></button>
        <div class="hud-speed plate"><div><b class="speed-num">0</b><span>km/h</span></div><em class="speed-stat"></em><div class="flow"><i><b></b></i><span></span></div></div>
        <div class="hud-toast plate" role="status"></div>
        <div class="hud-low"><div class="hud-tip plate"></div><div class="hud-hint plate"></div><nav class="hud-sports plate" aria-label="Sport"></nav></div>
      </div>
      <div class="hud-photo plate">Drag to look · scroll to zoom · <kbd>Enter</kbd> save picture · <kbd>P</kbd> back</div>
      <section class="hud-overlay hud-title-screen" aria-label="Title" hidden>
        <div class="title-col">
          <h2 class="hud-title">Oberland</h2>
          <p class="lede">The Lauterbrunnen valley at full size. Ski it, jump off it, fly through it.</p>
          <div class="btns"><button class="primary start-btn" type="button">Start</button><button class="secondary fresh-btn" type="button" hidden>Start from the top</button><button class="secondary map-btn" type="button">Map and settings</button></div>
          ${KEYS}
        </div>
      </section>
      <section class="hud-overlay hud-pause" aria-label="Paused" hidden>
        <div class="panel">
          <h2>Paused</h2>
          <div class="btns"><button class="primary resume-btn" type="button">Resume</button><button class="secondary map-btn" type="button">Map and settings</button><button class="secondary respawn-btn" type="button">Restart run</button><button class="secondary mute-btn" type="button"></button></div>
          ${KEYS}
        </div>
      </section>
      <section class="hud-overlay hud-map" aria-label="Map and settings" hidden>
        <div class="panel wide">
          <div class="map-col"><canvas class="map-canvas" width="1120" height="1120"></canvas></div>
          <div class="side-col">
            <button class="primary close-btn" type="button">Back to the valley</button>
            <h3>Travel to</h3><div class="places"></div>
            <h3>Conditions</h3>
            <label>Time of day <output class="time-out"></output><input class="time-in" type="range" min="5.5" max="19.25" step="0.25"></label>
            <label>Snow line <output class="snow-out"></output><input class="snow-in" type="range" min="700" max="2600" step="20"></label>
            <label>Graphics <select class="quality-in"><option value="low">Low: older laptops</option><option value="medium">Medium: MacBook Air</option><option value="high">High: fast graphics card</option></select></label>
            <p class="credit">Terrain, buildings and imagery © swisstopo. Streams, roads and lifts © OpenStreetMap contributors via Overture Maps.</p>
          </div>
        </div>
      </section>
      <div class="hud-loading" role="status"><div class="hud-title">Oberland</div><div class="hud-bar"><i></i></div><div class="hud-loadtext">Loading the valley</div></div>
      <div class="hud-message" role="alert" hidden><div><h2></h2><p></p><button class="primary" type="button"></button></div></div>`;
    const q = (s) => root.querySelector(s), click = (s, fn) => root.querySelectorAll(s).forEach((b) => b.addEventListener('click', fn));
    this.loading = q('.hud-loading'); this.play = q('.hud-play'); this.message = q('.hud-message');
    this.screens = { title: q('.hud-title-screen'), paused: q('.hud-pause'), map: q('.hud-map') };
    this.placeName = q('.place-name'); this.placeAlt = q('.place-alt'); this.speedNum = q('.speed-num'); this.speedStat = q('.speed-stat'); this.hint = q('.hud-hint'); this.tip = q('.hud-tip'); this.toastEl = q('.hud-toast');
    this.flow = q('.flow'); this.flowBar = q('.flow b'); this.flowMult = q('.flow span'); this.muteBtn = q('.mute-btn'); this.startBtn = q('.start-btn'); this.freshBtn = q('.fresh-btn');
    this.mini = q('.hud-mini canvas').getContext('2d'); this.mapCanvas = q('.map-canvas'); this.text = new Map();
    const bar = q('.hud-sports');
    this.sportBtns = SPORTS.map((s) => {
      const b = el('button', 'sport', `${icon(s.id)}<span>${s.name}</span><kbd>${s.key}</kbd>`); b.type = 'button'; b.title = s.name; b.setAttribute('aria-label', s.name);
      b.addEventListener('click', () => { game.setSport(s.id); b.blur(); }); bar.appendChild(b); return b;
    });
    const places = q('.places');
    PLACES.forEach((p) => {
      const b = el('button', 'place', `<b>${p.name}</b><span>${p.blurb}</span>`); b.type = 'button';
      b.addEventListener('click', () => { game.travel(p.id); game.play(); }); places.appendChild(b);
    });
    click('.start-btn, .resume-btn, .close-btn', () => game.play());
    click('.map-btn, .hud-mini', () => game.openMap());
    click('.fresh-btn', () => { game.travel(); game.play(); });
    click('.respawn-btn', () => { game.respawn(); game.play(); });
    click('.mute-btn', () => game.toggleMute());
    this.timeIn = q('.time-in'); this.timeOut = q('.time-out'); this.snowIn = q('.snow-in'); this.snowOut = q('.snow-out'); this.qualityIn = q('.quality-in');
    this.timeIn.addEventListener('input', () => { game.setHour(+this.timeIn.value); this.timeOut.textContent = clock(+this.timeIn.value); });
    this.snowIn.addEventListener('input', () => { game.setSnowLine(+this.snowIn.value); this.snowOut.textContent = `${this.snowIn.value} m`; });
    this.qualityIn.addEventListener('change', () => game.setQuality(this.qualityIn.value));
    this.mapCanvas.addEventListener('click', (e) => {
      const r = this.mapCanvas.getBoundingClientRect(), s = game.terrain.size;
      game.travelTo(((e.clientX - r.left) / r.width) * s, ((e.clientY - r.top) / r.height) * s); game.play();
    });
    this.hintT = 0; this.crashT = 0; this.miniT = 0; this.freeT = 0;
  }
  setProgress(f, text) { this.loading.querySelector('i').style.transform = `scaleX(${f})`; if (text) this.loading.querySelector('.hud-loadtext').textContent = text; }
  /** Lift the loading screen; the scene behind it has already been drawn. */
  reveal() { this.loading.classList.add('done'); setTimeout(() => this.loading.remove(), 700); }
  /** A full-screen message with one button. Resolves when the button is pressed. */
  ask(title, detail, button) {
    const m = this.message; m.querySelector('h2').textContent = title; m.querySelector('p').textContent = detail; const b = m.querySelector('button'); b.textContent = button || ''; b.hidden = !button; m.hidden = false; b.focus({ preventScroll: true });
    return new Promise((r) => { b.onclick = () => { m.hidden = true; r(); }; });
  }
  closeMessage() { this.message.hidden = true; }

  setState(state) {
    this.root.dataset.state = state; this.play.inert = state !== 'playing';
    for (const [k, s] of Object.entries(this.screens)) s.hidden = k !== state;
    document.activeElement?.blur?.();
    if (state === 'map') { this.redrawMap(); this.syncSettings(); }
    this.screens[state]?.querySelector('.primary')?.focus({ preventScroll: true });
  }
  /** Name the place a saved visit continues from, with a second button for the usual start. */
  setContinue(place) { this.startBtn.textContent = place ? `Continue: ${place}` : 'Start'; this.freshBtn.hidden = !place; }
  /** Menu movement from a gamepad. */
  nav(cmd) {
    const screen = this.message.hidden ? this.screens[this.game.state] : this.message; if (!screen) return;
    const els = [...screen.querySelectorAll('button, input, select')].filter((e) => !e.hidden), at = document.activeElement, i = els.indexOf(at);
    if (cmd === 'menuOk') return (i < 0 ? els[0] : at)?.click();
    const by = cmd === 'menuDown' || cmd === 'menuRight' ? 1 : -1, sideways = cmd === 'menuLeft' || cmd === 'menuRight';
    if (sideways && at?.type === 'range') { by > 0 ? at.stepUp(2) : at.stepDown(2); at.dispatchEvent(new Event('input')); return; }
    if (sideways && at?.tagName === 'SELECT') { at.selectedIndex = Math.max(0, Math.min(at.options.length - 1, at.selectedIndex + by)); at.dispatchEvent(new Event('change')); return; }
    els[(Math.max(i, by > 0 ? -1 : 0) + by + els.length) % els.length]?.focus();
  }
  redrawMap() { this.drawMap(this.mapCanvas.getContext('2d'), 1120, null); }
  syncSettings() {
    const g = this.game; this.timeIn.value = g.sky.hour; this.timeOut.textContent = clock(g.sky.hour);
    this.snowIn.value = g.terrain.snowLine; this.snowOut.textContent = `${Math.round(g.terrain.snowLine)} m`; this.qualityIn.value = g.qualityName;
  }
  setMuted(m) { this.muteBtn.textContent = m ? 'Turn sound on' : 'Turn sound off'; }
  setSport(id) { SPORTS.forEach((s, i) => { this.sportBtns[i].classList.toggle('active', s.id === id); this.sportBtns[i].setAttribute('aria-pressed', s.id === id); if (s.id === id) this.hint.textContent = s.hint; }); this.hintT = 7; }
  toast(text, ms = 2200) { if (!text) return; this.toastEl.textContent = text; this.toastEl.classList.add('show'); clearTimeout(this._tt); this._tt = setTimeout(() => this.toastEl.classList.remove('show'), ms); }
  /** Offer the rewind for a few seconds after a fall. */
  offerRewind() { this.crashT = 5; }
  setHold(f) { this.tip.style.setProperty('--hold', f); if (f > 0) this.crashT = Math.max(this.crashT, 0.3); }

  /** Shaded relief map from the aerial image and the heights. */
  buildMapImage(data, terrain) {
    const S = 560, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
    x.drawImage(data.albedo, 0, 0, S, S); const im = x.getImageData(0, 0, S, S), d = im.data, k = terrain.size / S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const wx = (i + 0.5) * k, wz = (j + 0.5) * k, h = terrain.height(wx, wz), hx = terrain.height(wx + k, wz) - h, hz = terrain.height(wx, wz + k) - h;
      const sh = Math.max(0.25, Math.min(1.5, 0.95 + (-hx * -0.7 + -hz * -0.7) / k * 0.55)), snow = Math.max(0, Math.min(1, (h - terrain.snowLine) / 200)), o = (j * S + i) * 4;
      for (let cc = 0; cc < 3; cc++) d[o + cc] = Math.min(255, (d[o + cc] * (1 - snow) + 186 * snow) * sh * 1.25);
    }
    x.putImageData(im, 0, 0); this.mapImage = c;
  }
  /** Draw a place name on whichever side of its dot is free; leave it out if all four are taken. */
  _label(ctx, text, x, y, k, taken) {
    const w = ctx.measureText(text).width / 2 + 3 * k, h = 7.5 * k;
    for (const [dx, dy] of [[0, -13 * k], [0, 14 * k], [w + 7 * k, 0], [-w - 7 * k, 0]]) {
      const cx = x + dx, cy = y + dy; if (taken.some((t) => Math.abs(t[0] - cx) < t[2] + w && Math.abs(t[1] - cy) < t[3] + h)) continue;
      taken.push([cx, cy, w, h]); ctx.strokeText(text, cx, cy + 4 * k); ctx.fillText(text, cx, cy + 4 * k); return;
    }
  }
  drawMap(ctx, S, center) {
    const g = this.game, p = g.player, size = g.terrain.size;
    ctx.save(); ctx.clearRect(0, 0, S, S);
    let scale = S / size, ox = 0, oz = 0;
    if (center) { const span = 1500; scale = S / span; ox = p.pos.x - span / 2; oz = p.pos.z - span / 2; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, 7); ctx.clip(); ctx.fillStyle = '#0e1a22'; ctx.fillRect(0, 0, S, S); }
    if (this.mapImage) ctx.drawImage(this.mapImage, -ox * scale, -oz * scale, size * scale, size * scale);
    const k = S / (center ? 132 : 560); // canvas pixels per drawn pixel
    ctx.font = `600 ${12 * k}px system-ui`; ctx.textAlign = 'center';
    const taken = PLACES.map((pl) => [(pl.x - ox) * scale, (pl.z - oz) * scale, 5 * k, 5 * k]);
    for (const pl of PLACES) {
      if (pl.alt) continue; const x = (pl.x - ox) * scale, y = (pl.z - oz) * scale;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(10,20,28,.85)'; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.arc(x, y, (center ? 2.5 : 4) * k, 0, 7); ctx.stroke(); ctx.fill();
      if (!center) this._label(ctx, pl.name, x, y, k, taken);
    }
    const px = (p.pos.x - ox) * scale, py = (p.pos.z - oz) * scale;
    ctx.translate(px, py); ctx.rotate(-p.yaw + Math.PI); ctx.scale(k, k); ctx.fillStyle = '#ff5a2a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.restore();
  }
  /** Write text only when it changed: touching the DOM every frame costs layout. */
  _put(node, text) { if (this.text.get(node) !== text) { this.text.set(node, text); node.textContent = text; } }
  update(dt) {
    const g = this.game, p = g.player, flow = g.world.flow || NO_FLOW;
    this._put(this.speedNum, Math.round(p.vel.length() * 3.6)); this._put(this.speedStat, g.sport.stat ? g.sport.stat(p, g.world) : '');
    const fill = Math.round(Math.max(0, Math.min(100, flow.value || 0))), mult = flow.multiplier || 1;
    if (fill !== this._fill) { this._fill = fill; this.flowBar.style.transform = `scaleX(${fill / 100})`; }
    this.flow.classList.toggle('on', fill > 0 || mult > 1); this.flow.classList.toggle('boost', (p.vis.boost || 0) > 0.1); this._put(this.flowMult, mult > 1 ? `×${+mult.toFixed(1)}` : 'flow');
    this.hintT -= dt; this.hint.classList.toggle('show', this.hintT > 0);
    this.crashT -= dt; this.freeT = g.input.locked || g.input.usingPad ? 0 : this.freeT + dt; const pad = g.input.usingPad;
    this._put(this.tip, this.crashT > 0 ? `${pad ? 'Back' : 'R'} to rewind, hold to restart` : 'Click the view to look around with the mouse');
    this.tip.classList.toggle('show', this.crashT > 0 || (this.freeT > 1 && this.hintT <= 0 && !g.scripted));
    if ((this.miniT -= dt) > 0) return; this.miniT = 0.1;
    this._put(this.placeAlt, `${Math.round(p.pos.y).toLocaleString('en-GB')} m`); this._put(this.placeName, g.nearest?.name || 'Lauterbrunnental');
    this.drawMap(this.mini, 264, true);
  }
  showStats(text) { if (!this.stats) { this.stats = el('pre', 'hud-stats'); this.root.appendChild(this.stats); } this._put(this.stats, text); }
  dispose() { clearTimeout(this._tt); this.root.remove(); }
}
