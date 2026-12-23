// Sizes every screen agrees on, worked out once per resize. The drawings are 1440 × 900; `u` scales them to the window.
export function measure(w, h) {
  const small = w < 860 || h < 480, u = Math.max(0.62, Math.min(1.5, w / 1440, h / 900)), edge = small ? 12 : Math.round(Math.max(44, 48 * u)), foot = small ? 12 : Math.round(Math.max(46, 56 * u)) /* room for the figures */;
  return { w, h, u, small, sheet: { x: edge, y: edge, w: w - edge * 2, h: h - edge - foot } };
}
/** The part of the valley behind the loading and title screens: always inside REGION of contours.js. */
export function titleView(box, region) { const s = Math.max(box.w / region.w, box.h / region.d), cx = region.x + region.w / 2, cz = region.z + region.d / 2; return { cx, cz, s, x0: cx - box.w / 2 / s, z0: cz - box.h / 2 / s }; }
