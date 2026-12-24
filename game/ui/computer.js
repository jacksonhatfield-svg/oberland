// Phones and tablets have nothing to ride with, so they are told so before anything heavy is fetched, and offered the link to take to a computer. This file
// must not import the engine. `askComputer(host)` gives null on a computer, otherwise a promise that resolves if the player goes on regardless.
import { arm, el } from './dom.js';
import { load, save } from '../settings.js';

const PHONE = 600; // shorter side of the screen, in CSS pixels
const is = (query) => matchMedia(query).matches;

export function askComputer(host) {
  const phone = is('(pointer: coarse)') && Math.min(screen.width, screen.height) < PHONE, tablet = is('(pointer: coarse)') && !phone && !is('(any-pointer: fine)'); // with a mouse or trackpad there is a keyboard too
  if ((!phone && !tablet) || new URLSearchParams(location.search).has('auto') || load('small-screen')) return null;
  return new Promise((go) => {
    const url = location.origin + location.pathname, said = el('p', 'said'), copied = () => { said.textContent = 'Link copied'; }; said.setAttribute('role', 'status');
    const mail = () => { location.href = `mailto:?subject=Oberland&body=${encodeURIComponent(url)}`; };
    const send = arm('Send yourself the link', () => { if (navigator.share) navigator.share({ title: 'Oberland', url }).catch((e) => { if (e.name !== 'AbortError') mail(); }); else mail(); }, { size: 'l', cls: 'primary' });
    const copy = el('button', 'link', 'Copy the link'); copy.type = 'button'; copy.hidden = !navigator.clipboard; copy.addEventListener('click', () => navigator.clipboard.writeText(url).then(copied, mail));
    const img = el('img'); img.src = '/opengraph-image.jpg'; img.width = 1200; img.height = 630; img.alt = 'A skier above the Lauterbrunnen valley';
    const on = el('button', 'link', 'Try anyway'); on.type = 'button'; const anyway = el('p', 'anyway', 'With a keyboard or a gamepad connected it may run here. ', on); anyway.hidden = phone;
    const root = el('div', 'ui computer paper', img, el('main', '', el('h2', '', 'Best on a computer'), el('p', '', 'Oberland is played with a keyboard or a gamepad, and it needs a bigger screen than this one. Open the link on a laptop or desktop.'), send, el('p', 'or', copy, said), anyway));
    const pad = () => { anyway.hidden = false; }; addEventListener('gamepadconnected', pad);
    on.addEventListener('click', () => { removeEventListener('gamepadconnected', pad); root.remove(); save('small-screen', 'yes'); go(); });
    host.querySelector('.computer')?.remove(); host.append(root);
  });
}
