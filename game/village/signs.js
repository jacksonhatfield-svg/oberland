// Painted signs: one canvas for all of them, drawn again once the game's lettering has arrived.
import * as THREE from 'three';
import { patchLit } from '../lighting.js';
import { glow, GLOW_GLSL } from './light.js';
import { NAMES } from './plan.js';

const W = 1024, H = 512, RECT = { bar: [0, 0, 768, 128], shop: [0, 128, 768, 96], punsch: [0, 224, 384, 96], way: [0, 324, 768, 144], open: [384, 224, 126, 60], marmot: [768, 0, 256, 256], menu: [768, 256, 170, 254] };
const FONT = '"Oberland Plate", "Helvetica Neue", Arial, sans-serif', SERIF = '"Oberland Sheet", Georgia, serif';

/** Asleep on its paws, with a glass beside it. Drawn in a box of 200 by 130. */
function marmot(g, x, y, s, fur, dark, light) {
  g.save(); g.translate(x, y); g.scale(s, s); const blob = (cx, cy, rx, ry, a, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(cx, cy, rx, ry, a, 0, 7); g.fill(); };
  blob(24, 98, 26, 11, 0.35, dark); blob(84, 78, 62, 42, -0.05, fur); blob(66, 92, 40, 26, 0, dark); blob(70, 86, 38, 26, 0, fur); blob(140, 90, 33, 25, 0.12, fur); blob(124, 67, 9, 9, 0, dark); blob(125, 68, 5, 5, 0, light); blob(154, 98, 20, 13, 0.1, light); blob(170, 92, 6, 4.5, 0, dark); blob(118, 113, 24, 8, 0, fur); blob(150, 115, 22, 7, 0, dark);
  g.strokeStyle = dark; g.lineWidth = 3.2; g.lineCap = 'round'; g.beginPath(); g.arc(143, 83, 7, 0.3, 2.7); g.stroke(); g.beginPath(); g.moveTo(170, 97); g.quadraticCurveTo(164, 105, 156, 102); g.stroke(); g.restore();
}
function paint(cv) {
  const g = cv.getContext('2d'); g.clearRect(0, 0, W, H); const box = (n, fill, line, inset = 6) => { const [x, y, w, h] = RECT[n]; g.fillStyle = fill; g.fillRect(x, y, w, h); if (line) { g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2); } return [x, y, w, h]; };
  const text = (t, x, y, px, fill, font = FONT, weight = 700, align = 'center', max) => { g.fillStyle = fill; g.font = `${weight} ${px}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y, max); };
  { const [x, y, w, h] = box('bar', '#3a2415', '#c99a4a', 8); marmot(g, x + 26, y + 14, 0.78, '#a06a38', '#4a2a16', '#ecd3a8'); text(NAMES.bar, x + w / 2 + 82, y + h / 2 + 3, 66, '#f2ddb0', SERIF, 400, 'center', 530); }
  { const [x, y, w, h] = box('shop', '#1f3a2c', null); g.fillStyle = '#d8a024'; g.fillRect(x, y + h - 9, w, 4); g.fillRect(x, y + 5, w, 4); text(NAMES.shop, x + 250, y + h / 2 + 2, 58, '#f4ead0', FONT, 700, 'center', 440); text('Ski und Board', x + w - 32, y + h / 2 + 3, 33, '#d8a024', FONT, 400, 'right', 230); }
  { const [x, y, w, h] = box('way', '#3a2415', '#c99a4a', 8); marmot(g, x + 22, y + 20, 0.78, '#a06a38', '#4a2a16', '#ecd3a8'); text(NAMES.bar, x + 390, y + h / 2 + 3, 62, '#f2ddb0', SERIF, 400, 'center', 440); g.strokeStyle = '#d8a024'; g.lineWidth = 11; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(x + 636, y + h / 2); g.lineTo(x + 728, y + h / 2); g.moveTo(x + 700, y + h / 2 - 30); g.lineTo(x + 731, y + h / 2); g.lineTo(x + 700, y + h / 2 + 30); g.stroke(); }
  { const [x, y, w, h] = box('punsch', '#8f2219', '#efe2c4', 6); text('Heisser Punsch', x + w / 2, y + h / 2 + 2, 45, '#f6ead0', FONT, 700, 'center', 340); }
  { const [x, y, w, h] = box('open', '#f4ead0', '#8f2219', 4); text('Offen', x + w / 2, y + h / 2 + 1, 32, '#8f2219'); }
  { const [x, y, w, h] = box('marmot', '#e9d9b4', '#6b3a1a', 9); marmot(g, x + 22, y + 58, 0.98, '#9a6433', '#4a2a16', '#f6e6c4'); for (const [a, b, c] of [[178, 78, 22], [196, 56, 28], [218, 34, 34]]) text('z', x + a, y + b, c, '#6b3a1a', SERIF, 400); g.fillStyle = '#d9921f'; g.fillRect(x + 104, y + 190, 30, 38); g.fillStyle = '#fffaf0'; g.fillRect(x + 101, y + 181, 36, 12); g.strokeStyle = '#6b3a1a'; g.lineWidth = 4; g.strokeRect(x + 102, y + 181, 34, 48); g.beginPath(); g.arc(x + 137, y + 208, 11, -1.4, 1.4); g.stroke(); }
  { const [x, y, w, h] = box('menu', '#23282a', '#8a5a30', 5); text('Heute', x + w / 2, y + 34, 34, '#f4ead0', SERIF, 400); ['Bier', 'Glühwein', 'Punsch', 'Kakao', 'Suppe', 'Käseschnitte'].forEach((t, i) => text(t, x + w / 2, y + 74 + i * 29, 21, i % 2 ? '#e6c98a' : '#dfe6e6', FONT, 400)); }
}

/** One mesh for a site's signs, lit by the same lamps as everything round it. */
let shared = null;
export function signMesh(signs, lamps) {
  if (!shared) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; paint(cv); shared = new THREE.CanvasTexture(cv); shared.colorSpace = THREE.SRGBColorSpace; shared.anisotropy = 8; const t = shared; Promise.all(['700 60px "Oberland Plate"', '400 60px "Oberland Plate"', '400 60px "Oberland Sheet"'].map((f) => document.fonts.load(f, 'Zü'))).then(() => { paint(cv); t.needsUpdate = true; }, () => {}); }
  const pos = [], nor = [], uv = [], idx = [];
  for (const [name, x, y, z, w, h, yaw] of signs) { const c = Math.cos(yaw), s = Math.sin(yaw), [rx, ry, rw, rh] = RECT[name], b = pos.length / 3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + i * w / 2 * c, y + j * h / 2, z - i * w / 2 * s); nor.push(s, 0, c); uv.push((rx + 1 + (i + 1) / 2 * (rw - 2)) / W, 1 - (ry + 1 + (1 - j) / 2 * (rh - 2)) / H); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, patchLit(new THREE.MeshStandardMaterial({ map: shared, roughness: 0.75 }), { key: 'village-sign', uniforms: { ...glow, uLamp: { value: lamps } }, fragmentPars: GLOW_GLSL, fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * lampLight( vWPos, unit( vWNrm ) );' })); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; return mesh;
}
