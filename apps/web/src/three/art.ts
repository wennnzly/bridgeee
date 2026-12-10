/**
 * Procedural, original art drawn on 2D canvases: suit shapes, the animal cast,
 * accessories, torsos. Used by 3D textures AND by DOM portraits (DESIGN.md §6, §7.3).
 */
import type { Animal } from '@bridgeee/engine';
import { P, hexA, shade, mulberry32 } from './util';

type G = CanvasRenderingContext2D;

/* ------------------------------------------------------------------ */
/* Suits                                                                */
/* ------------------------------------------------------------------ */
const circ = (cx: number, cy: number, r: number) => `M${cx - r},${cy} A${r},${r} 0 1,0 ${cx + r},${cy} A${r},${r} 0 1,0 ${cx - r},${cy} Z`;
export const SUIT_PATHS: Record<string, string[]> = {
  H: ['M0,0.42 C-0.18,0.27 -0.47,0.06 -0.47,-0.17 C-0.47,-0.36 -0.33,-0.46 -0.2,-0.46 C-0.09,-0.46 -0.02,-0.39 0,-0.3 C0.02,-0.39 0.09,-0.46 0.2,-0.46 C0.33,-0.46 0.47,-0.36 0.47,-0.17 C0.47,0.06 0.18,0.27 0,0.42 Z'],
  D: ['M0,-0.48 C0.1,-0.3 0.24,-0.14 0.38,0 C0.24,0.14 0.1,0.3 0,0.48 C-0.1,0.3 -0.24,0.14 -0.38,0 C-0.24,-0.14 -0.1,-0.3 0,-0.48 Z'],
  S: ['M0,-0.47 C0.18,-0.3 0.46,-0.12 0.46,0.1 C0.46,0.26 0.34,0.34 0.22,0.34 C0.13,0.34 0.06,0.3 0.03,0.24 C0.05,0.34 0.1,0.42 0.17,0.47 L-0.17,0.47 C-0.1,0.42 -0.05,0.34 -0.03,0.24 C-0.06,0.3 -0.13,0.34 -0.22,0.34 C-0.34,0.34 -0.46,0.26 -0.46,0.1 C-0.46,-0.12 -0.18,-0.3 0,-0.47 Z'],
  C: [circ(0, -0.22, 0.2), circ(-0.22, 0.07, 0.2), circ(0.22, 0.07, 0.2), 'M-0.12,-0.06 L0.12,-0.06 L0.1,0.16 L-0.1,0.16 Z', 'M-0.04,0.1 C-0.04,0.3 -0.1,0.4 -0.17,0.47 L0.17,0.47 C0.1,0.4 0.04,0.3 0.04,0.1 Z'],
};
let SUIT_P2D: Record<string, Path2D[]> | null = null;
const p2d = () => (SUIT_P2D ??= Object.fromEntries(Object.entries(SUIT_PATHS).map(([k, v]) => [k, v.map(d => new Path2D(d))])));
export const isRed = (s: string) => s === 'H' || s === 'D';
export function drawSuit(g: G, s: string, x: number, y: number, size: number, color: string, rot = 0) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(size, size); g.fillStyle = color; p2d()[s].forEach(p => g.fill(p)); g.restore();
}

/* ------------------------------------------------------------------ */
/* Canvas helpers                                                       */
/* ------------------------------------------------------------------ */
export function makeCanvas(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
const srand = mulberry32(11);
export const sr = (a: number, b: number) => a + srand() * (b - a);
export function strokes(g: G, w: number, h: number, colors: string[], count: number, len: number, wid: number, alpha = 0.18, angle: number | null = null) {
  g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    g.globalAlpha = alpha * sr(0.5, 1); g.strokeStyle = colors[(srand() * colors.length) | 0]; g.lineWidth = wid * sr(0.6, 1.4);
    const x = sr(0, w), y = sr(0, h), a = angle ?? sr(0, Math.PI * 2), l = len * sr(0.5, 1.3);
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.3) * l * 0.5, y + Math.sin(a + 0.3) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 1;
}
export function speckle(g: G, w: number, h: number, n: number, color: string, alpha: number) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) { g.globalAlpha = alpha * Math.random(); g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6); }
  g.globalAlpha = 1;
}
export function inkStroke(g: G, w: number, path?: Path2D) {
  g.strokeStyle = P.ink; g.lineWidth = w; g.lineJoin = 'round'; g.lineCap = 'round';
  path ? g.stroke(path) : g.stroke();
}
function blush(g: G, x: number, y: number, r: number) { g.fillStyle = 'rgba(200,85,61,0.3)'; g.beginPath(); g.ellipse(x, y, r, r * 0.7, 0, 0, Math.PI * 2); g.fill(); }
function eye(g: G, x: number, y: number, r: number, closed?: boolean, col = P.ink) {
  if (closed) { g.strokeStyle = col; g.lineWidth = r * 0.55; g.lineCap = 'round'; g.beginPath(); g.arc(x, y - r * 0.5, r * 0.95, 0.18 * Math.PI, 0.82 * Math.PI); g.stroke(); return; }
  g.fillStyle = col; g.beginPath(); g.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = P.paper; g.beginPath(); g.arc(x - r * 0.28, y - r * 0.38, r * 0.33, 0, Math.PI * 2); g.fill();
}
function whiskers(g: G, cx: number, cy: number, s: number, lw: number) {
  g.strokeStyle = hexA(P.ink, 0.55); g.lineWidth = lw * 0.6; g.lineCap = 'round';
  for (const sx of [-1, 1]) for (const dy of [-0.02, 0.03]) {
    g.beginPath(); g.moveTo(cx + sx * s * 0.12, cy + s * dy); g.quadraticCurveTo(cx + sx * s * 0.25, cy + s * (dy - 0.02), cx + sx * s * 0.34, cy + s * (dy + 0.01)); g.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* Accessories                                                          */
/* ------------------------------------------------------------------ */
export function drawCrown(g: G, cx: number, by: number, w: number) {
  const h = w * 0.55, p = new Path2D();
  p.moveTo(cx - w / 2, by); p.lineTo(cx - w / 2, by - h * 0.45); p.lineTo(cx - w / 4, by - h * 0.15); p.lineTo(cx, by - h); p.lineTo(cx + w / 4, by - h * 0.15); p.lineTo(cx + w / 2, by - h * 0.45); p.lineTo(cx + w / 2, by); p.closePath();
  g.fillStyle = P.mustard; g.fill(p); inkStroke(g, w * 0.045, p);
  g.fillStyle = P.terracotta;
  [[-w / 2, -h * 0.45], [0, -h], [w / 2, -h * 0.45]].forEach(([dx, dy]) => { g.beginPath(); g.arc(cx + dx, by + dy, w * 0.06, 0, Math.PI * 2); g.fill(); });
}
function drawTiara(g: G, cx: number, by: number, w: number) {
  const p = new Path2D(); p.moveTo(cx - w / 2, by); p.quadraticCurveTo(cx, by - w * 0.18, cx + w / 2, by);
  p.lineTo(cx + w * 0.3, by - w * 0.05); p.lineTo(cx + w * 0.15, by - w * 0.3); p.lineTo(cx, by - w * 0.16); p.lineTo(cx - w * 0.15, by - w * 0.3); p.lineTo(cx - w * 0.3, by - w * 0.05); p.closePath();
  g.fillStyle = P.mustard; g.fill(p); inkStroke(g, w * 0.045, p);
  g.fillStyle = P.sage; g.beginPath(); g.arc(cx, by - w * 0.07, w * 0.06, 0, Math.PI * 2); g.fill();
}
/** Knitted bobble hat: every bot wears one (DESIGN.md §7.3). */
export function drawBobble(g: G, cx: number, by: number, w: number, color: string) {
  const lw = w * 0.035;
  const dome = new Path2D();
  dome.moveTo(cx - w / 2, by); dome.bezierCurveTo(cx - w / 2, by - w * 0.62, cx + w / 2, by - w * 0.62, cx + w / 2, by); dome.closePath();
  g.fillStyle = color; g.fill(dome);
  g.save(); g.clip(dome); g.strokeStyle = hexA(P.ink, 0.18); g.lineWidth = lw * 0.8;
  for (let x = cx - w / 2; x < cx + w / 2; x += w * 0.09) { g.beginPath(); g.moveTo(x, by); g.lineTo(cx + (x - cx) * 0.4, by - w * 0.5); g.stroke(); }
  g.fillStyle = hexA(P.paper, 0.55); for (let x = cx - w * 0.42; x < cx + w / 2; x += w * 0.14) { g.beginPath(); g.arc(x, by - w * 0.22, w * 0.025, 0, Math.PI * 2); g.fill(); }
  g.restore(); inkStroke(g, lw, dome);
  const band = new Path2D(); band.roundRect(cx - w * 0.54, by - w * 0.1, w * 1.08, w * 0.17, w * 0.06);
  g.fillStyle = P.paper; g.fill(band); inkStroke(g, lw, band);
  g.strokeStyle = hexA(P.ink, 0.25); g.lineWidth = lw * 0.6;
  for (let x = cx - w * 0.48; x < cx + w * 0.5; x += w * 0.06) { g.beginPath(); g.moveTo(x, by - w * 0.08); g.lineTo(x, by + w * 0.05); g.stroke(); }
  g.fillStyle = P.paper; g.beginPath(); g.arc(cx, by - w * 0.5, w * 0.13, 0, Math.PI * 2); g.fill(); inkStroke(g, lw);
  g.strokeStyle = hexA(P.ink, 0.25); g.lineWidth = lw * 0.6;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.beginPath(); g.moveTo(cx, by - w * 0.5); g.lineTo(cx + Math.cos(a) * w * 0.1, by - w * 0.5 + Math.sin(a) * w * 0.1); g.stroke(); }
}
function drawSpecs(g: G, cx: number, cy: number, s: number, gap = 0.19, r = 0.1) {
  g.strokeStyle = '#B8863F'; g.lineWidth = s * 0.02;
  for (const sx of [-1, 1]) { g.beginPath(); g.arc(cx + sx * s * gap, cy, s * r, 0, Math.PI * 2); g.stroke(); }
  g.beginPath(); g.moveTo(cx - s * (gap - r), cy - s * 0.02); g.quadraticCurveTo(cx, cy - s * 0.07, cx + s * (gap - r), cy - s * 0.02); g.stroke();
}

/* ------------------------------------------------------------------ */
/* Animals                                                              */
/* ------------------------------------------------------------------ */
export interface HeadOpts { closed?: boolean; specs?: boolean; crown?: boolean; tiara?: boolean; cap?: string | null; bobble?: string | null }

function drawBadger(g: G, cx: number, cy: number, s: number, o: HeadOpts) {
  const lw = s * 0.028;
  for (const sx of [-1, 1]) {
    g.beginPath(); g.ellipse(cx + sx * s * 0.33, cy - s * 0.34, s * 0.11, s * 0.1, 0, 0, Math.PI * 2); g.fillStyle = P.inkSoft; g.fill(); inkStroke(g, lw);
    g.beginPath(); g.ellipse(cx + sx * s * 0.33, cy - s * 0.34, s * 0.05, s * 0.045, 0, 0, Math.PI * 2); g.fillStyle = P.paperShade; g.fill();
  }
  const head = new Path2D(); head.ellipse(cx, cy, s * 0.42, s * 0.45, 0, 0, Math.PI * 2);
  g.fillStyle = '#F4ECDD'; g.fill(head);
  g.save(); g.clip(head); g.fillStyle = P.ink;
  for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(cx + sx * s * 0.2, cy - s * 0.12, s * 0.12, s * 0.42, sx * 0.22, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = 'rgba(107,90,82,0.16)'; g.beginPath(); g.ellipse(cx, cy + s * 0.38, s * 0.42, s * 0.15, 0, 0, Math.PI * 2); g.fill();
  g.restore(); inkStroke(g, lw, head);
  for (const sx of [-1, 1]) {
    const ex = cx + sx * s * 0.19, ey = cy - s * 0.02;
    if (o.closed) { g.strokeStyle = '#F4ECDD'; g.lineWidth = s * 0.024; g.lineCap = 'round'; g.beginPath(); g.arc(ex, ey - s * 0.02, s * 0.045, 0.18 * Math.PI, 0.82 * Math.PI); g.stroke(); }
    else { g.fillStyle = '#F4ECDD'; g.beginPath(); g.arc(ex, ey, s * 0.052, 0, Math.PI * 2); g.fill(); g.fillStyle = P.ink; g.beginPath(); g.arc(ex, ey + s * 0.006, s * 0.032, 0, Math.PI * 2); g.fill(); g.fillStyle = P.paper; g.beginPath(); g.arc(ex - s * 0.01, ey - s * 0.008, s * 0.01, 0, Math.PI * 2); g.fill(); }
  }
  g.fillStyle = P.ink; g.beginPath(); g.ellipse(cx, cy + s * 0.27, s * 0.075, s * 0.05, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(cx, cy + s * 0.31); g.lineTo(cx, cy + s * 0.35); g.moveTo(cx - s * 0.06, cy + s * 0.37); g.quadraticCurveTo(cx - s * 0.02, cy + s * 0.41, cx, cy + s * 0.35); g.quadraticCurveTo(cx + s * 0.02, cy + s * 0.41, cx + s * 0.06, cy + s * 0.37); inkStroke(g, lw * 0.8);
  blush(g, cx - s * 0.27, cy + s * 0.2, s * 0.06); blush(g, cx + s * 0.27, cy + s * 0.2, s * 0.06);
  if (o.specs) drawSpecs(g, cx, cy - s * 0.02, s);
  if (o.crown) drawCrown(g, cx, cy - s * 0.36, s * 0.46);
}

function drawFox(g: G, cx: number, cy: number, s: number, o: HeadOpts) {
  const lw = s * 0.028, fur = '#CF6B3F';
  for (const sx of [-1, 1]) {
    const ear = new Path2D(); ear.moveTo(cx + sx * s * 0.1, cy - s * 0.26); ear.quadraticCurveTo(cx + sx * s * 0.26, cy - s * 0.7, cx + sx * s * 0.4, cy - s * 0.64); ear.quadraticCurveTo(cx + sx * s * 0.46, cy - s * 0.36, cx + sx * s * 0.4, cy - s * 0.14); ear.closePath();
    g.fillStyle = fur; g.fill(ear); inkStroke(g, lw, ear);
    const inner = new Path2D(); inner.moveTo(cx + sx * s * 0.2, cy - s * 0.3); inner.quadraticCurveTo(cx + sx * s * 0.29, cy - s * 0.58, cx + sx * s * 0.37, cy - s * 0.56); inner.quadraticCurveTo(cx + sx * s * 0.4, cy - s * 0.4, cx + sx * s * 0.36, cy - s * 0.24); inner.closePath();
    g.fillStyle = 'rgba(59,47,47,0.75)'; g.fill(inner);
  }
  const head = new Path2D(); head.moveTo(cx, cy - s * 0.36);
  head.bezierCurveTo(cx + s * 0.3, cy - s * 0.36, cx + s * 0.42, cy - s * 0.1, cx + s * 0.52, cy + s * 0.14);
  head.bezierCurveTo(cx + s * 0.36, cy + s * 0.2, cx + s * 0.2, cy + s * 0.38, cx, cy + s * 0.42);
  head.bezierCurveTo(cx - s * 0.2, cy + s * 0.38, cx - s * 0.36, cy + s * 0.2, cx - s * 0.52, cy + s * 0.14);
  head.bezierCurveTo(cx - s * 0.42, cy - s * 0.1, cx - s * 0.3, cy - s * 0.36, cx, cy - s * 0.36); head.closePath();
  g.fillStyle = fur; g.fill(head);
  g.save(); g.clip(head); g.fillStyle = '#FBF2E2'; g.beginPath();
  g.moveTo(cx - s * 0.56, cy + s * 0.08); g.quadraticCurveTo(cx - s * 0.22, cy, cx, cy + s * 0.12); g.quadraticCurveTo(cx + s * 0.22, cy, cx + s * 0.56, cy + s * 0.08); g.lineTo(cx + s * 0.56, cy + s * 0.6); g.lineTo(cx - s * 0.56, cy + s * 0.6); g.closePath(); g.fill();
  g.restore(); inkStroke(g, lw, head);
  eye(g, cx - s * 0.17, cy - s * 0.05, s * 0.048, o.closed); eye(g, cx + s * 0.17, cy - s * 0.05, s * 0.048, o.closed);
  g.fillStyle = P.ink; g.beginPath(); g.ellipse(cx, cy + s * 0.24, s * 0.065, s * 0.045, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(cx - s * 0.05, cy + s * 0.33); g.quadraticCurveTo(cx, cy + s * 0.37, cx + s * 0.05, cy + s * 0.33); inkStroke(g, lw * 0.8);
  blush(g, cx - s * 0.27, cy + s * 0.14, s * 0.055); blush(g, cx + s * 0.27, cy + s * 0.14, s * 0.055);
  if (o.cap) {
    const cap = new Path2D(); cap.moveTo(cx - s * 0.33, cy - s * 0.2); cap.bezierCurveTo(cx - s * 0.32, cy - s * 0.48, cx + s * 0.3, cy - s * 0.5, cx + s * 0.34, cy - s * 0.22);
    cap.quadraticCurveTo(cx + s * 0.5, cy - s * 0.2, cx + s * 0.52, cy - s * 0.14); cap.quadraticCurveTo(cx + s * 0.1, cy - s * 0.12, cx - s * 0.33, cy - s * 0.2); cap.closePath();
    g.fillStyle = o.cap; g.fill(cap); inkStroke(g, lw, cap);
  }
  if (o.tiara) drawTiara(g, cx, cy - s * 0.3, s * 0.42);
}

function drawHedgehog(g: G, cx: number, cy: number, s: number, o: HeadOpts) {
  const lw = s * 0.028, n = 24, spikes = new Path2D();
  for (let i = 0; i <= n; i++) {
    const a0 = Math.PI * 0.82 + (i / n) * Math.PI * 1.36, a1 = a0 + ((Math.PI * 1.36) / n) * 0.5;
    const tip: [number, number] = [cx + Math.cos(a0) * s * 0.54, cy + 0.04 * s + Math.sin(a0) * s * 0.52], val: [number, number] = [cx + Math.cos(a1) * s * 0.4, cy + 0.04 * s + Math.sin(a1) * s * 0.38];
    i === 0 ? spikes.moveTo(...tip) : spikes.lineTo(...tip); if (i < n) spikes.lineTo(...val);
  }
  spikes.closePath(); g.fillStyle = '#6B5A52'; g.fill(spikes); inkStroke(g, lw, spikes);
  const face = new Path2D(); face.ellipse(cx, cy + s * 0.08, s * 0.34, s * 0.31, 0, 0, Math.PI * 2);
  g.fillStyle = '#EBD3AE'; g.fill(face); inkStroke(g, lw, face);
  const snout = new Path2D(); snout.ellipse(cx, cy + s * 0.22, s * 0.14, s * 0.11, 0, 0, Math.PI * 2); g.fillStyle = '#F3E0BF'; g.fill(snout); inkStroke(g, lw * 0.8, snout);
  g.fillStyle = P.ink; g.beginPath(); g.arc(cx, cy + s * 0.2, s * 0.05, 0, Math.PI * 2); g.fill();
  eye(g, cx - s * 0.14, cy + s * 0.02, s * 0.042, o.closed); eye(g, cx + s * 0.14, cy + s * 0.02, s * 0.042, o.closed);
  blush(g, cx - s * 0.23, cy + s * 0.16, s * 0.05); blush(g, cx + s * 0.23, cy + s * 0.16, s * 0.05);
  if (o.cap) {
    const cap = new Path2D(); cap.moveTo(cx - s * 0.3, cy - s * 0.12); cap.bezierCurveTo(cx - s * 0.28, cy - s * 0.44, cx + s * 0.28, cy - s * 0.44, cx + s * 0.3, cy - s * 0.12); cap.closePath();
    g.fillStyle = o.cap; g.fill(cap); inkStroke(g, lw, cap);
    const f = new Path2D(); f.moveTo(cx + s * 0.18, cy - s * 0.32); f.quadraticCurveTo(cx + s * 0.46, cy - s * 0.62, cx + s * 0.5, cy - s * 0.44); f.quadraticCurveTo(cx + s * 0.38, cy - s * 0.36, cx + s * 0.18, cy - s * 0.32);
    g.fillStyle = P.terracotta; g.fill(f); inkStroke(g, lw * 0.7, f);
  }
}

function drawOwl(g: G, cx: number, cy: number, s: number, o: HeadOpts) {
  const lw = s * 0.028, fur = '#9A6A45';
  for (const sx of [-1, 1]) {
    const t = new Path2D(); t.moveTo(cx + sx * s * 0.16, cy - s * 0.36); t.lineTo(cx + sx * s * 0.44, cy - s * 0.6); t.lineTo(cx + sx * s * 0.4, cy - s * 0.22); t.closePath();
    g.fillStyle = fur; g.fill(t); inkStroke(g, lw, t);
  }
  const head = new Path2D(); head.ellipse(cx, cy, s * 0.46, s * 0.43, 0, 0, Math.PI * 2); g.fillStyle = fur; g.fill(head);
  g.save(); g.clip(head); g.strokeStyle = 'rgba(59,47,47,.18)'; g.lineWidth = lw * 0.7;
  for (let i = 0; i < 9; i++) { const x = cx - s * 0.4 + i * s * 0.1; g.beginPath(); g.moveTo(x - s * 0.03, cy - s * 0.38); g.lineTo(x, cy - s * 0.33); g.lineTo(x + s * 0.03, cy - s * 0.38); g.stroke(); }
  g.restore(); inkStroke(g, lw, head);
  const disc = new Path2D(); disc.arc(cx - s * 0.18, cy - s * 0.01, s * 0.2, 0, Math.PI * 2); disc.arc(cx + s * 0.18, cy - s * 0.01, s * 0.2, 0, Math.PI * 2);
  g.fillStyle = '#F1E6CC'; g.fill(disc);
  for (const sx of [-1, 1]) {
    const ex = cx + sx * s * 0.18, ey = cy - s * 0.01;
    g.beginPath(); g.arc(ex, ey, s * 0.2, 0, Math.PI * 2); inkStroke(g, lw * 0.7);
    if (o.closed) { g.strokeStyle = P.ink; g.lineWidth = s * 0.03; g.beginPath(); g.arc(ex, ey - s * 0.04, s * 0.09, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
    else { g.fillStyle = P.mustard; g.beginPath(); g.arc(ex, ey, s * 0.12, 0, Math.PI * 2); g.fill(); g.fillStyle = P.ink; g.beginPath(); g.arc(ex, ey, s * 0.075, 0, Math.PI * 2); g.fill(); g.fillStyle = P.paper; g.beginPath(); g.arc(ex - s * 0.025, ey - s * 0.03, s * 0.025, 0, Math.PI * 2); g.fill(); }
  }
  const beak = new Path2D(); beak.moveTo(cx - s * 0.055, cy + s * 0.14); beak.lineTo(cx + s * 0.055, cy + s * 0.14); beak.lineTo(cx, cy + s * 0.27); beak.closePath();
  g.fillStyle = P.mustard; g.fill(beak); inkStroke(g, lw * 0.8, beak);
  blush(g, cx - s * 0.34, cy + s * 0.2, s * 0.05); blush(g, cx + s * 0.34, cy + s * 0.2, s * 0.05);
}

function drawRabbit(g: G, cx: number, cy: number, s: number, o: HeadOpts) {
  const lw = s * 0.028, fur = '#E9DED0';
  for (const sx of [-1, 1]) {
    const ear = new Path2D(); ear.ellipse(cx + sx * s * 0.15, cy - s * 0.58, s * 0.1, s * 0.3, sx * 0.14, 0, Math.PI * 2);
    g.fillStyle = fur; g.fill(ear); inkStroke(g, lw, ear);
    const inner = new Path2D(); inner.ellipse(cx + sx * s * 0.15, cy - s * 0.56, s * 0.045, s * 0.2, sx * 0.14, 0, Math.PI * 2);
    g.fillStyle = '#E7A9A0'; g.fill(inner);
  }
  const head = new Path2D(); head.ellipse(cx, cy, s * 0.4, s * 0.38, 0, 0, Math.PI * 2);
  g.fillStyle = fur; g.fill(head);
  g.save(); g.clip(head); g.fillStyle = '#F8F1E6'; g.beginPath(); g.ellipse(cx, cy + s * 0.22, s * 0.26, s * 0.2, 0, 0, Math.PI * 2); g.fill(); g.restore();
  inkStroke(g, lw, head);
  eye(g, cx - s * 0.16, cy - s * 0.04, s * 0.05, o.closed); eye(g, cx + s * 0.16, cy - s * 0.04, s * 0.05, o.closed);
  g.fillStyle = '#D9867A'; g.beginPath(); g.moveTo(cx - s * 0.05, cy + s * 0.12); g.lineTo(cx + s * 0.05, cy + s * 0.12); g.lineTo(cx, cy + s * 0.18); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(cx, cy + s * 0.18); g.lineTo(cx, cy + s * 0.22); g.moveTo(cx - s * 0.06, cy + s * 0.24); g.quadraticCurveTo(cx - s * 0.02, cy + s * 0.27, cx, cy + s * 0.22); g.quadraticCurveTo(cx + s * 0.02, cy + s * 0.27, cx + s * 0.06, cy + s * 0.24); inkStroke(g, lw * 0.75);
  g.fillStyle = P.paper; g.fillRect(cx - s * 0.035, cy + s * 0.25, s * 0.07, s * 0.06); g.strokeStyle = P.ink; g.lineWidth = lw * 0.6; g.strokeRect(cx - s * 0.035, cy + s * 0.25, s * 0.07, s * 0.06);
  whiskers(g, cx, cy + s * 0.18, s, lw);
  blush(g, cx - s * 0.25, cy + s * 0.12, s * 0.055); blush(g, cx + s * 0.25, cy + s * 0.12, s * 0.055);
}

function drawTortoise(g: G, cx: number, cy: number, s: number, o: HeadOpts) {
  const lw = s * 0.028, skin = '#9DB07A';
  // shell collar behind the head
  const shell = new Path2D(); shell.ellipse(cx, cy + s * 0.34, s * 0.5, s * 0.2, 0, Math.PI, 0);
  g.fillStyle = '#8C6A3F'; g.fill(shell); inkStroke(g, lw, shell);
  g.save(); g.clip(shell); g.strokeStyle = hexA(P.mustard, 0.7); g.lineWidth = lw * 0.8;
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(cx + i * s * 0.2, cy + s * 0.34); g.lineTo(cx + i * s * 0.16, cy + s * 0.16); g.stroke(); }
  g.restore();
  const head = new Path2D(); head.ellipse(cx, cy, s * 0.38, s * 0.36, 0, 0, Math.PI * 2);
  g.fillStyle = skin; g.fill(head);
  g.save(); g.clip(head);
  g.fillStyle = hexA('#5F7F52', 0.45); for (const [dx, dy, r] of [[-0.18, -0.22, 0.06], [0.1, -0.26, 0.05], [0.24, -0.1, 0.04], [-0.28, -0.05, 0.035]]) { g.beginPath(); g.arc(cx + dx * s, cy + dy * s, r * s, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#C9D4A5'; g.beginPath(); g.ellipse(cx, cy + s * 0.22, s * 0.28, s * 0.16, 0, 0, Math.PI * 2); g.fill();
  g.restore(); inkStroke(g, lw, head);
  eye(g, cx - s * 0.15, cy - s * 0.02, s * 0.05, o.closed); eye(g, cx + s * 0.15, cy - s * 0.02, s * 0.05, o.closed);
  g.beginPath(); g.moveTo(cx - s * 0.12, cy + s * 0.18); g.quadraticCurveTo(cx, cy + s * 0.27, cx + s * 0.12, cy + s * 0.18); inkStroke(g, lw * 0.85);
  g.fillStyle = P.ink; for (const sx of [-1, 1]) { g.beginPath(); g.arc(cx + sx * s * 0.035, cy + s * 0.1, s * 0.014, 0, Math.PI * 2); g.fill(); }
  blush(g, cx - s * 0.24, cy + s * 0.12, s * 0.055); blush(g, cx + s * 0.24, cy + s * 0.12, s * 0.055);
  if (o.specs) drawSpecs(g, cx, cy - s * 0.02, s, 0.15, 0.09);
}

function drawMole(g: G, cx: number, cy: number, s: number, o: HeadOpts) {
  const lw = s * 0.028, fur = '#5E4D47';
  const head = new Path2D(); head.ellipse(cx, cy, s * 0.42, s * 0.4, 0, 0, Math.PI * 2);
  g.fillStyle = fur; g.fill(head);
  g.save(); g.clip(head); g.strokeStyle = hexA('#8E7A70', 0.5); g.lineWidth = lw * 0.6;
  for (let i = 0; i < 40; i++) { const a = sr(0, Math.PI * 2), r = sr(0.1, 0.38) * s; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * 0.02, y + s * 0.03); g.stroke(); }
  g.fillStyle = hexA('#8E7A70', 0.6); g.beginPath(); g.ellipse(cx, cy + s * 0.22, s * 0.22, s * 0.16, 0, 0, Math.PI * 2); g.fill();
  g.restore(); inkStroke(g, lw, head);
  // tiny eyes (moles squint)
  for (const sx of [-1, 1]) {
    const ex = cx + sx * s * 0.15, ey = cy - s * 0.04;
    if (o.closed) { g.strokeStyle = P.paperShade; g.lineWidth = s * 0.02; g.lineCap = 'round'; g.beginPath(); g.moveTo(ex - s * 0.03, ey); g.lineTo(ex + s * 0.03, ey); g.stroke(); }
    else { g.fillStyle = '#1E1818'; g.beginPath(); g.arc(ex, ey, s * 0.03, 0, Math.PI * 2); g.fill(); g.fillStyle = P.paper; g.beginPath(); g.arc(ex - s * 0.008, ey - s * 0.01, s * 0.009, 0, Math.PI * 2); g.fill(); }
  }
  const nose = new Path2D(); nose.ellipse(cx, cy + s * 0.16, s * 0.1, s * 0.075, 0, 0, Math.PI * 2);
  g.fillStyle = '#E8A2A0'; g.fill(nose); inkStroke(g, lw * 0.8, nose);
  g.fillStyle = hexA(P.paper, 0.6); g.beginPath(); g.arc(cx - s * 0.03, cy + s * 0.14, s * 0.02, 0, Math.PI * 2); g.fill();
  whiskers(g, cx, cy + s * 0.2, s, lw);
  blush(g, cx - s * 0.26, cy + s * 0.1, s * 0.05); blush(g, cx + s * 0.26, cy + s * 0.1, s * 0.05);
  if (o.specs) drawSpecs(g, cx, cy - s * 0.04, s, 0.15, 0.085);
}

function drawOtter(g: G, cx: number, cy: number, s: number, o: HeadOpts) {
  const lw = s * 0.028, fur = '#8A6142';
  for (const sx of [-1, 1]) {
    const ear = new Path2D(); ear.ellipse(cx + sx * s * 0.36, cy - s * 0.18, s * 0.07, s * 0.07, 0, 0, Math.PI * 2);
    g.fillStyle = fur; g.fill(ear); inkStroke(g, lw, ear);
  }
  const head = new Path2D(); head.ellipse(cx, cy, s * 0.4, s * 0.38, 0, 0, Math.PI * 2);
  g.fillStyle = fur; g.fill(head);
  g.save(); g.clip(head);
  g.fillStyle = '#EAD3B0'; g.beginPath(); g.ellipse(cx, cy + s * 0.24, s * 0.34, s * 0.22, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = hexA('#EAD3B0', 0.6); for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(cx + sx * s * 0.16, cy - s * 0.13, s * 0.08, s * 0.045, 0, 0, Math.PI * 2); g.fill(); }
  g.restore(); inkStroke(g, lw, head);
  eye(g, cx - s * 0.16, cy - s * 0.03, s * 0.048, o.closed); eye(g, cx + s * 0.16, cy - s * 0.03, s * 0.048, o.closed);
  const nose = new Path2D(); nose.ellipse(cx, cy + s * 0.12, s * 0.08, s * 0.055, 0, 0, Math.PI * 2);
  g.fillStyle = P.ink; g.fill(nose);
  g.beginPath(); g.moveTo(cx, cy + s * 0.17); g.lineTo(cx, cy + s * 0.21); g.moveTo(cx - s * 0.07, cy + s * 0.24); g.quadraticCurveTo(cx - s * 0.02, cy + s * 0.28, cx, cy + s * 0.21); g.quadraticCurveTo(cx + s * 0.02, cy + s * 0.28, cx + s * 0.07, cy + s * 0.24); inkStroke(g, lw * 0.8);
  g.fillStyle = hexA(P.ink, 0.5); for (const sx of [-1, 1]) for (const [dx, dy] of [[0.09, 0.2], [0.13, 0.17], [0.12, 0.23]]) { g.beginPath(); g.arc(cx + sx * s * dx, cy + s * dy, s * 0.008, 0, Math.PI * 2); g.fill(); }
  blush(g, cx - s * 0.26, cy + s * 0.12, s * 0.05); blush(g, cx + s * 0.26, cy + s * 0.12, s * 0.05);
}

const DRAW: Record<Animal, (g: G, cx: number, cy: number, s: number, o: HeadOpts) => void> = {
  badger: drawBadger, fox: drawFox, hedgehog: drawHedgehog, owl: drawOwl, rabbit: drawRabbit, tortoise: drawTortoise, mole: drawMole, otter: drawOtter,
};
/** Top of each head (in units of s above cy) for hats and crowns. */
const HEAD_TOP: Record<Animal, number> = { badger: 0.4, fox: 0.32, hedgehog: 0.4, owl: 0.38, rabbit: 0.33, tortoise: 0.32, mole: 0.36, otter: 0.34 };

export interface TorsoOpts { color: string; pattern?: 'rib' | 'stripes' | 'cable'; color2?: string; cardigan?: boolean; scarf?: string }
export interface AnimalStyle { label: string; head: HeadOpts; torso: TorsoOpts; paw: string; blurb: string }
export const ANIMAL_STYLE: Record<Animal, AnimalStyle> = {
  badger: { label: 'Badger', head: { specs: true }, torso: { color: P.terracotta, pattern: 'rib', cardigan: true }, paw: '#A39389', blurb: 'steady, sensible' },
  fox: { label: 'Fox', head: { cap: P.sage }, torso: { color: P.paperShade, pattern: 'stripes', color2: P.sage }, paw: '#E08A57', blurb: 'quick and cunning' },
  hedgehog: { label: 'Hedgehog', head: { cap: P.mustard }, torso: { color: P.sage, pattern: 'cable', scarf: P.terracotta }, paw: '#D9B48A', blurb: 'small but prickly' },
  owl: { label: 'Owl', head: {}, torso: { color: P.mustard, pattern: 'rib', scarf: P.teamUs }, paw: '#C49A6C', blurb: 'counts every card' },
  rabbit: { label: 'Rabbit', head: {}, torso: { color: P.skyDusk, pattern: 'stripes', color2: P.paper }, paw: '#E9DED0', blurb: 'bids boldly' },
  tortoise: { label: 'Tortoise', head: { specs: true }, torso: { color: P.mustard, pattern: 'rib', cardigan: true }, paw: '#9DB07A', blurb: 'never hurries' },
  mole: { label: 'Mole', head: {}, torso: { color: P.teamUs, pattern: 'cable', scarf: P.paperShade }, paw: '#E8A2A0', blurb: 'digs for tricks' },
  otter: { label: 'Otter', head: {}, torso: { color: P.paperShade, pattern: 'stripes', color2: P.terracotta }, paw: '#8A6142', blurb: 'playful partner' },
};

export interface DrawHeadOpts { closed?: boolean; bobble?: string | null; crown?: boolean; bare?: boolean; tiara?: boolean }
export function drawAnimalHead(g: G, animal: Animal, cx: number, cy: number, s: number, o: DrawHeadOpts = {}) {
  const st = ANIMAL_STYLE[animal];
  const head: HeadOpts = o.bare ? { closed: o.closed, tiara: o.tiara } : { ...st.head, closed: o.closed, tiara: o.tiara };
  if (o.bobble) head.cap = null; // hat replaces any cap
  DRAW[animal](g, cx, cy, s, head);
  const top = cy - HEAD_TOP[animal] * s;
  if (o.bobble) drawBobble(g, cx, top + s * 0.1, s * 0.56, o.bobble);
  if (o.crown) drawCrown(g, cx, top + s * 0.02, s * 0.42);
}

export function drawTorso(g: G, o: TorsoOpts) {
  const p = new Path2D(); p.moveTo(56, 512); p.bezierCurveTo(60, 400, 58, 300, 72, 240); p.bezierCurveTo(84, 170, 130, 140, 190, 130); p.lineTo(322, 130); p.bezierCurveTo(382, 140, 428, 170, 440, 240); p.bezierCurveTo(454, 300, 452, 400, 456, 512); p.closePath();
  g.fillStyle = o.color; g.fill(p); g.save(); g.clip(p);
  if (o.pattern === 'stripes') { g.fillStyle = o.color2!; for (let y = 176; y < 512; y += 58) g.fillRect(0, y, 512, 24); }
  if (o.pattern === 'rib') { g.strokeStyle = 'rgba(59,47,47,0.13)'; g.lineWidth = 4; for (let x = 64; x < 460; x += 17) { g.beginPath(); g.moveTo(x, 130); g.lineTo(256 + (x - 256) * 1.08, 512); g.stroke(); } }
  if (o.pattern === 'cable') {
    g.strokeStyle = 'rgba(59,47,47,0.16)'; g.lineWidth = 5;
    for (const x of [150, 256, 362]) for (let y = 150; y < 512; y += 36) { g.beginPath(); g.moveTo(x - 14, y); g.quadraticCurveTo(x, y + 18, x + 14, y); g.moveTo(x - 14, y + 18); g.quadraticCurveTo(x, y + 36, x + 14, y + 18); g.stroke(); }
  }
  strokes(g, 512, 512, [shade(o.color, 0.08), shade(o.color, -0.08)], 220, 30, 7, 0.22);
  for (const sx of [-1, 1]) {
    const sp = new Path2D(); sp.moveTo(256 + sx * 176, 190); sp.bezierCurveTo(256 + sx * 226, 270, 256 + sx * 196, 330, 256 + sx * 104, 352); sp.lineTo(256 + sx * 66, 318); sp.bezierCurveTo(256 + sx * 136, 300, 256 + sx * 152, 262, 256 + sx * 128, 226); sp.closePath();
    g.fillStyle = shade(o.color, -0.08); g.fill(sp); g.strokeStyle = P.ink; g.lineWidth = 7; g.stroke(sp);
  }
  g.restore(); g.strokeStyle = P.ink; g.lineWidth = 11; g.lineJoin = 'round'; g.stroke(p);
  if (o.cardigan) {
    const v = new Path2D(); v.moveTo(212, 132); v.lineTo(256, 250); v.lineTo(300, 132); v.closePath(); g.fillStyle = P.paperShade; g.fill(v);
    g.strokeStyle = P.ink; g.lineWidth = 6; g.beginPath(); g.moveTo(212, 132); g.lineTo(256, 250); g.lineTo(300, 132); g.stroke();
    g.beginPath(); g.moveTo(256, 250); g.lineTo(256, 512); g.stroke();
    for (const y of [380, 440]) { g.fillStyle = P.mustard; g.beginPath(); g.arc(272, y, 9, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.stroke(); }
  }
  if (o.scarf) {
    const band = new Path2D(); band.roundRect(150, 106, 212, 54, 27); g.fillStyle = o.scarf; g.fill(band); g.strokeStyle = P.ink; g.lineWidth = 7; g.stroke(band);
    const t = new Path2D(); t.moveTo(296, 142); t.lineTo(344, 148); t.lineTo(338, 296); t.lineTo(298, 290); t.closePath(); g.fill(t); g.stroke(t);
    g.strokeStyle = hexA(P.paper, 0.65); g.lineWidth = 6; for (const y of [190, 236]) { g.beginPath(); g.moveTo(300, y); g.lineTo(340, y + 3); g.stroke(); }
  }
}

/* ------------------------------------------------------------------ */
/* DOM portraits (cached data URLs)                                     */
/* ------------------------------------------------------------------ */
const portraitCache = new Map<string, string>();
export function portraitURL(animal: Animal, o: { bobble?: string | null; crown?: boolean; closed?: boolean } = {}): string {
  const key = `${animal}|${o.bobble ?? ''}|${o.crown ? 1 : 0}|${o.closed ? 1 : 0}`;
  const hit = portraitCache.get(key);
  if (hit) return hit;
  const [c, g] = makeCanvas(192, 192);
  drawAnimalHead(g, animal, 96, animal === 'rabbit' ? 122 : 108, animal === 'rabbit' ? 128 : 140, o);
  const url = c.toDataURL('image/png');
  portraitCache.set(key, url);
  return url;
}
