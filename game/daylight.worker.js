// Works out the light for the next moment of a moving clock without holding up the page.
import { daylight } from './daylight.js';
self.onmessage = ({ data }) => { const d = daylight(data); self.postMessage(d, [d.lut.buffer]); };
