// The player's settings: one place to read and write them, kept between visits. `game.settings` is an instance of this.
//   game.settings.get('shake')            current value
//   game.settings.set('shake', 40)        change it, save it, and emit 'setting' { name, value } on game.events
import { load, save } from '../settings.js';

const DEFAULTS = {
  volume: 80, // 0-100
  music: 60, // 0-100: its share of the volume
  lookSpeed: 50, // 0-100, where 50 is the speed the camera was tuned for
  invertLook: false,
  shake: 100, // 0-100
  weather: 'clear', // 'clear', 'changing', 'snow' or 'fog'
  ghost: true, // your best run rides beside you on a timed line
  clock: true, // the sun moves while you ride
  units: 'km/h', // or 'mph'
  plateSize: 'normal', // 'small', 'normal' or 'large'
  plates: true, // plates while riding
  minimap: 'turn', // 'turn': the way you look is up, 'north' or 'off'
  intro: true, // the film before the title
  frameRate: false,
};
const DETAIL = ['low', 'medium', 'high'];
const saved = (name) => { const text = load(`set.${name}`), was = DEFAULTS[name]; if (text == null) return was; if (typeof was === 'boolean') return text === 'true'; if (typeof was === 'number') { const n = Number(text); return n >= 0 && n <= 100 ? n : was; } return text; };

export class Prefs {
  constructor(game) {
    this.game = game; this.values = {}; for (const name of Object.keys(DEFAULTS)) this.values[name] = saved(name);
    if (!['km/h', 'mph'].includes(this.values.units)) this.values.units = 'km/h'; if (!['small', 'normal', 'large'].includes(this.values.plateSize)) this.values.plateSize = 'normal'; if (!['clear', 'changing', 'snow', 'fog'].includes(this.values.weather)) this.values.weather = 'clear'; if (!['turn', 'north', 'off'].includes(this.values.minimap)) this.values.minimap = 'turn';
  }
  /** Time of day, snow line and detail belong to the game itself; the rest are kept here. */
  get(name) { const g = this.game; return name === 'hour' ? g.sky?.hour ?? 10.5 : name === 'snowLine' ? g.terrain?.snowLine ?? 1560 : name === 'detail' ? g.qualityName : this.values[name]; }
  set(name, value) {
    const g = this.game;
    if (name === 'hour') g.setHour(value); else if (name === 'snowLine') g.setSnowLine(value); else if (name === 'detail') { if (DETAIL.includes(value)) g.setQuality(value); }
    else { if (this.values[name] === value) return; this.values[name] = value; save(`set.${name}`, value); }
    g.events.emit('setting', { name, value });
  }
}
