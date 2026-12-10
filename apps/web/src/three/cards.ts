/** Card and bid-card meshes with generated textures (DESIGN.md §6). */
import * as THREE from 'three';
import { rankOf, suitOf, type Bid } from '@bridgeee/engine';
import { drawAnimalHead, drawSuit, inkStroke, isRed, makeCanvas, speckle } from './art';
import { RAMP_SOFT, selfMats, texFrom } from './core';
import { P, hexA } from './util';

export const CARD_W = 0.064, CARD_H = 0.0896;
export const CARD_GEO = new THREE.PlaneGeometry(CARD_W, CARD_H);
export const TS = 1.4; // table cards are drawn larger than life for readability (PoC lesson)
const RL = (r: number) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' } as Record<number, string>)[r] ?? String(r);
/** Numerals on cards and bid cards (DESIGN.md §5.1). */
export const NUM_FONT = 'Figtree, ui-rounded, system-ui, sans-serif';
/** Widest corner index, in card-canvas px at 100px Figtree 800 (Q is ~79). */
const INDEX_MAX_W = 80;
const SUIT_MOTIF: Record<string, string> ={ S: P.teamUs, H: P.terracotta, D: P.mustard, C: P.sage };

function cardCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] { const [c, g] = makeCanvas(320, 448); g.scale(0.8, 0.8); return [c, g]; }
function cardStock(g: CanvasRenderingContext2D, fill: string) {
  g.save(); g.beginPath(); g.roundRect(4, 4, 392, 552, 30); g.fillStyle = fill; g.fill(); g.clip();
  speckle(g, 400, 560, 1500, '#8a7560', 0.16);
  const vg = g.createRadialGradient(200, 280, 170, 200, 280, 380); vg.addColorStop(0, 'rgba(230,217,188,0)'); vg.addColorStop(1, 'rgba(184,159,134,.38)');
  g.fillStyle = vg; g.fillRect(0, 0, 400, 560); g.restore();
  g.beginPath(); g.roundRect(4, 4, 392, 552, 30); g.strokeStyle = '#D8C8A6'; g.lineWidth = 6; g.stroke();
}
const PIPS: Record<number, number[][]> = {
  2: [[0, -0.3], [0, 0.3]], 3: [[0, -0.3], [0, 0], [0, 0.3]], 4: [[-1, -0.3], [1, -0.3], [-1, 0.3], [1, 0.3]], 5: [[-1, -0.3], [1, -0.3], [0, 0], [-1, 0.3], [1, 0.3]],
  6: [[-1, -0.3], [1, -0.3], [-1, 0], [1, 0], [-1, 0.3], [1, 0.3]], 7: [[-1, -0.3], [1, -0.3], [0, -0.15], [-1, 0], [1, 0], [-1, 0.3], [1, 0.3]],
  8: [[-1, -0.3], [1, -0.3], [0, -0.15], [-1, 0], [1, 0], [0, 0.15], [-1, 0.3], [1, 0.3]], 9: [[-1, -0.3], [1, -0.3], [-1, -0.1], [1, -0.1], [0, 0], [-1, 0.1], [1, 0.1], [-1, 0.3], [1, 0.3]],
  10: [[-1, -0.3], [1, -0.3], [0, -0.2], [-1, -0.1], [1, -0.1], [-1, 0.1], [1, 0.1], [0, 0.2], [-1, 0.3], [1, 0.3]],
};

const faceCache = new Map<string, THREE.Texture>();
export function faceTexture(id: string) {
  const hit = faceCache.get(id);
  if (hit) return hit;
  const s = suitOf(id), r = rankOf(id);
  const [cv, g] = cardCanvas(); const col = isRed(s) ? P.suitRed : P.suitBlack; const lab = RL(r);
  cardStock(g, P.cardFace);
  for (const flip of [false, true]) {
    g.save(); if (flip) { g.translate(400, 560); g.rotate(Math.PI); }
    g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
    // every rank in Figtree at one size (Fraunces' flat-topped 3 read as a 5). "10" is two digits,
    // so it is condensed to the widest single rank (Q) rather than shrunk: same height and weight as the rest.
    g.font = `800 100px ${NUM_FONT}`; (g as any).letterSpacing = lab.length > 1 ? '-5px' : '0px';
    const sx = Math.min(1, INDEX_MAX_W / g.measureText(lab).width);
    g.save(); g.translate(54, 80); g.scale(sx, 1); g.fillText(lab, 0, 0); g.restore();
    (g as any).letterSpacing = '0px';
    drawSuit(g, s, 54, 152, 58, col); g.restore();
  }
  if (r <= 10) {
    for (const [cx, fy] of PIPS[r]) drawSuit(g, s, 200 + cx * 62, 280 + fy * 470, 66, col, (fy > 0.01 ? Math.PI : 0) + (Math.random() - 0.5) * 0.1);
  } else if (r === 14) {
    if (s === 'S') {
      g.strokeStyle = P.sage; g.lineWidth = 5; g.beginPath(); g.arc(200, 280, 112, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; g.save(); g.translate(200 + Math.cos(a) * 112, 280 + Math.sin(a) * 112); g.rotate(a + Math.PI / 2 + 0.6); g.fillStyle = i % 2 ? P.sage : P.leaf; g.beginPath(); g.ellipse(0, 0, 8, 19, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    }
    drawSuit(g, s, 200, 280, s === 'S' ? 150 : 175, col);
  } else {
    const m = SUIT_MOTIF[s];
    g.save(); g.beginPath(); g.roundRect(104, 66, 192, 428, 16); g.fillStyle = hexA(m, 0.16); g.fill(); g.clip();
    g.fillStyle = hexA(m, 0.28); for (let y = 82, row = 0; y < 494; y += 26, row++) for (let x = 114 + (row % 2) * 13; x < 296; x += 26) { g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill(); }
    const robe = new Path2D(); robe.moveTo(116, 500); robe.quadraticCurveTo(122, 352, 200, 338); robe.quadraticCurveTo(278, 352, 284, 500); robe.closePath();
    g.fillStyle = m; g.fill(robe); inkStroke(g, 5, robe);
    const col2 = new Path2D(); col2.moveTo(158, 350); col2.quadraticCurveTo(200, 398, 242, 350); col2.quadraticCurveTo(200, 372, 158, 350); g.fillStyle = P.paper; g.fill(col2); inkStroke(g, 4, col2);
    drawSuit(g, s, 200, 440, 50, P.paper);
    if (r === 13) drawAnimalHead(g, 'badger', 200, 252, 150, { bare: true, crown: true });
    else if (r === 12) drawAnimalHead(g, 'fox', 200, 262, 150, { bare: true, tiara: true });
    else drawAnimalHead(g, 'hedgehog', 200, 262, 150);
    g.restore();
    g.beginPath(); g.roundRect(104, 66, 192, 428, 16); g.strokeStyle = col; g.lineWidth = 4; g.stroke();
  }
  const t = texFrom(cv); faceCache.set(id, t);
  return t;
}
let backTex: THREE.Texture | null = null;
export function backTexture() {
  if (backTex) return backTex;
  const [cv, g] = cardCanvas(); cardStock(g, P.cardFace);
  g.save(); g.beginPath(); g.roundRect(24, 24, 352, 512, 20); g.fillStyle = P.feltDeep; g.fill(); g.clip();
  g.strokeStyle = hexA(P.paperShade, 0.32); g.lineWidth = 3;
  for (let k = -600; k < 800; k += 46) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 560, 560); g.stroke(); g.beginPath(); g.moveTo(k + 560, 0); g.lineTo(k, 560); g.stroke(); }
  for (let i = -2; i < 20; i++) for (let j = -2; j < 28; j++) {
    if ((i + j) % 2) continue; const x = 25 + 23 * i, y = -19 + 23 * j; if (x < 10 || x > 390 || y < 10 || y > 550) continue;
    g.fillStyle = (i + j) % 4 ? hexA(P.sage, 0.85) : hexA(P.mustard, 0.75); g.save(); g.translate(x, y); g.rotate(0.8); g.beginPath(); g.ellipse(0, 0, 3.5, 7, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  g.beginPath(); g.arc(200, 280, 74, 0, Math.PI * 2); g.fillStyle = P.paperShade; g.fill(); g.strokeStyle = P.mustard; g.lineWidth = 6; g.stroke();
  g.lineJoin = 'round';
  const body = new Path2D(); body.ellipse(208, 296, 42, 27, 0, 0, Math.PI * 2); g.fillStyle = P.ginger; g.fill(body); inkStroke(g, 4, body);
  const tail = new Path2D(); tail.moveTo(246, 300); tail.quadraticCurveTo(250, 336, 196, 326); tail.quadraticCurveTo(170, 322, 166, 312); g.strokeStyle = P.ink; g.lineWidth = 13; g.stroke(tail); g.strokeStyle = P.ginger; g.lineWidth = 7; g.stroke(tail);
  for (const ex of [-1, 1]) { const ear = new Path2D(); ear.moveTo(176 + ex * 12 - 8, 262); ear.lineTo(176 + ex * 12, 244); ear.lineTo(176 + ex * 12 + 8, 264); ear.closePath(); g.fillStyle = P.ginger; g.fill(ear); inkStroke(g, 4, ear); }
  const head = new Path2D(); head.arc(176, 278, 22, 0, Math.PI * 2); g.fillStyle = P.ginger; g.fill(head); inkStroke(g, 4, head);
  g.strokeStyle = P.ink; g.lineWidth = 3; for (const ex of [168, 184]) { g.beginPath(); g.arc(ex, 276, 5, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
  g.fillStyle = P.terracotta; g.beginPath(); g.arc(176, 285, 2.5, 0, Math.PI * 2); g.fill();
  g.restore();
  g.beginPath(); g.roundRect(24, 24, 352, 512, 20); g.strokeStyle = P.mustard; g.lineWidth = 5; g.stroke();
  g.beginPath(); g.roundRect(36, 36, 328, 488, 14); g.strokeStyle = hexA(P.paperShade, 0.5); g.lineWidth = 2; g.stroke();
  backTex = texFrom(cv);
  return backTex;
}

export let BACK_MAT: THREE.MeshToonMaterial;
export let BACK_MAT_FAN: THREE.MeshToonMaterial;
export function initCardMats() {
  const t = backTexture();
  BACK_MAT = new THREE.MeshToonMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.12, gradientMap: RAMP_SOFT, alphaTest: 0.5 });
  BACK_MAT_FAN = new THREE.MeshToonMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.4, gradientMap: RAMP_SOFT, alphaTest: 0.5, side: THREE.DoubleSide });
  selfMats.push(BACK_MAT_FAN);
}

export interface CardObj extends THREE.Group {
  userData: { card: string; front: THREE.Mesh; home?: { x: number; y: number; z: number; rz: number }; flying?: boolean; legal?: boolean; dim?: boolean; selected?: boolean; glow?: number };
}
export const allCards = new Set<CardObj>();
export function makeCard(id: string): CardObj {
  const grp = new THREE.Group() as CardObj; const tex = faceTexture(id);
  const fm = new THREE.MeshToonMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.12, gradientMap: RAMP_SOFT, alphaTest: 0.5 });
  const f = new THREE.Mesh(CARD_GEO, fm); f.position.z = 0.0003; f.castShadow = true; f.receiveShadow = true;
  const b = new THREE.Mesh(CARD_GEO, BACK_MAT); b.rotation.y = Math.PI; b.position.z = -0.0003; b.castShadow = true; b.receiveShadow = true;
  grp.add(f, b); grp.userData = { card: id, front: f }; f.userData.group = grp; allCards.add(grp);
  return grp;
}
export function disposeCard(grp: THREE.Object3D) {
  grp.parent?.remove(grp);
  const f = (grp as CardObj).userData?.front;
  if (f) (f.material as THREE.Material).dispose();
  allCards.delete(grp as CardObj);
}
export function backMesh() { const m = new THREE.Mesh(CARD_GEO, BACK_MAT); m.castShadow = true; m.receiveShadow = true; return m; }

/* ------------------------------------------------------------------ */
/* Bid cards (bidding-box style, 1 : 2.2)                               */
/* ------------------------------------------------------------------ */
export const BID_W = 0.03, BID_H = 0.066;
const BID_GEO = new THREE.PlaneGeometry(BID_W, BID_H);
const bidCache = new Map<string, THREE.Texture>();
export function bidTexture(b: Bid | null) {
  const key = b ? `${b.level}${b.strain}` : 'P';
  const hit = bidCache.get(key);
  if (hit) return hit;
  const [c, g] = makeCanvas(160, 352);
  g.beginPath(); g.roundRect(3, 3, 154, 346, 16);
  g.fillStyle = b ? P.cardFace : P.sage; g.fill();
  speckle(g, 160, 352, 400, '#8a7560', 0.14);
  g.strokeStyle = b ? '#D8C8A6' : '#6E8C7E'; g.lineWidth = 5; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (!b) {
    g.save(); g.translate(80, 176); g.rotate(-Math.PI / 2);
    g.fillStyle = P.paper; g.font = '800 78px Fraunces, Georgia, serif'; g.fillText('Pass', 0, 4); g.restore();
  } else {
    const red = b.strain === 'H' || b.strain === 'D';
    g.fillStyle = P.ink; g.font = `800 124px ${NUM_FONT}`; g.fillText(String(b.level), 80, 100);
    if (b.strain === 'NT') { g.font = `800 68px ${NUM_FONT}`; g.fillStyle = P.ink; g.fillText('NT', 80, 236); }
    else drawSuit(g, b.strain, 80, 236, 104, red ? P.suitRed : P.suitBlack);
  }
  const t = texFrom(c); bidCache.set(key, t);
  return t;
}
export function makeBidCard(b: Bid | null) {
  const t = bidTexture(b);
  const m = new THREE.Mesh(BID_GEO, new THREE.MeshToonMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.1, gradientMap: RAMP_SOFT, alphaTest: 0.5, side: THREE.DoubleSide }));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
