/** Shared helpers: palette, easing, tweens (with a global time scale for skippable cinematics). */

export const P = {
  wallCream: '#EADBC0', wallShadow: '#B89F86', floorHoney: '#B07A4A', walnut: '#7A4B2E', felt: '#6F8F68', feltDeep: '#4F6B4B',
  rug: '#B5533C', mustard: '#E0A458', leaf: '#5F7F52', skyDusk: '#8FA3C8', night: '#2F3552',
  paper: '#FBF5E6', paperShade: '#F1E6CC', ink: '#3B2F2F', inkSoft: '#6B5A52', sage: '#8AA899', terracotta: '#C8553D',
  teamUs: '#4F7F86', teamThem: '#C8553D', cardFace: '#FAF3E0', suitRed: '#C2412D', suitBlack: '#2E2A33', cardEdge: '#E6D9BC',
  ginger: '#D9894A', brass: '#C9A45C', called: '#E0A458',
};

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const damp = (a: number, b: number, l: number, dt: number) => a + (b - a) * (1 - Math.exp(-l * dt));
export function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hexRGB(hex: string) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function hexA(hex: string, a: number) { const [r, g, b] = hexRGB(hex); return `rgba(${r},${g},${b},${a})`; }
export function shade(hex: string, amt: number) {
  const c = hexRGB(hex).map(v => (amt >= 0 ? v + (255 - v) * amt : v * (1 + amt)));
  return `rgb(${c.map(v => Math.round(v)).join(',')})`;
}

export const E = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t: number) => { const c1 = 1.25, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outBackBig: (t: number) => { const c1 = 2.2, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
};

/* ------------------------------------------------------------------ */
/* Tweens                                                               */
/* ------------------------------------------------------------------ */
interface Tw { t: number; dur: number; fn: (k: number, p: number) => void; ease: (t: number) => number; res: () => void }
const tweens: Tw[] = [];
/** scale: skip-cinematic boost; speedup: catching up on queued events; base: ?fast testing flag. */
export const time = { scale: 1, speedup: 1, base: 1 };

export function tween(dur: number, fn: (k: number, p: number) => void, { ease = E.outCubic, delay = 0 } = {}): Promise<void> {
  return new Promise(res => tweens.push({ t: -delay, dur: Math.max(dur, 1e-4), fn, ease, res }));
}
export const wait = (s: number) => tween(s, () => {}, { ease: E.linear });

export function updateTweens(dt: number) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    if (tw.t < 0) continue;
    const p = Math.min(1, tw.t / tw.dur);
    tw.fn(tw.ease(p), p);
    if (p >= 1) { tweens.splice(i, 1); tw.res(); }
  }
}
/** Finish every running tween immediately (used when syncing state). */
export function flushTweens() {
  for (let guard = 0; guard < 20 && tweens.length; guard++) updateTweens(1000);
}
