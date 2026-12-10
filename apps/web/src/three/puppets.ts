/** Paper-puppet players (DESIGN.md §7.3): layered painted planes, animated procedurally. */
import * as THREE from 'three';
import type { Animal } from '@bridgeee/engine';
import { ANIMAL_STYLE, drawAnimalHead, drawCrown, drawTorso, inkStroke, makeCanvas } from './art';
import { RAMP_SOFT, V3, light, mesh, scene, selfMats, texFrom, toon } from './core';
import { BACK_MAT_FAN, CARD_GEO } from './cards';
import { E, P, damp, hexA, rand, tween } from './util';

export type Rel = 1 | 2 | 3;
export const SEAT_POS: Record<Rel, THREE.Vector3> = { 1: new V3(-0.7, 0, 0.03), 2: new V3(0, 0, -0.74), 3: new V3(0.7, 0, 0.03) };

export interface Puppet {
  rel: Rel; key: string; animal: Animal; bot: boolean;
  root: THREE.Group; rig: THREE.Group; headPivot: THREE.Group; head: THREE.Mesh; headMat: THREE.MeshToonMaterial; heads: THREE.Texture[];
  fan: THREE.Group; paws: THREE.Mesh; teacup: THREE.Group; anchor: THREE.Object3D; anchorLow: THREE.Object3D; crown: THREE.Mesh;
  mats: THREE.MeshToonMaterial[];
  phase: number; blinkT: number; closedT: number;
  nod: number; cheer: number; lean: number; slump: number; stand: number; standTarget: number; pop: number; shake: number;
  thinking: boolean; dozing: boolean; fanCount: number; crowned: number;
}

const texCache = new Map<string, THREE.Texture>();
function cached(key: string, make: () => HTMLCanvasElement) {
  let t = texCache.get(key);
  if (!t) { t = texFrom(make()); texCache.set(key, t); }
  return t;
}
function headTex(animal: Animal, closed: boolean, bot: boolean) {
  return cached(`head|${animal}|${closed}|${bot}`, () => { const [c, g] = makeCanvas(512, 512); drawAnimalHead(g, animal, 256, 300, 320, { closed, bobble: bot ? P.terracotta : null }); return c; });
}
function torsoTex(animal: Animal) {
  return cached(`torso|${animal}`, () => { const [c, g] = makeCanvas(512, 512); drawTorso(g, ANIMAL_STYLE[animal].torso); return c; });
}
function pawTex(animal: Animal) {
  return cached(`paw|${animal}`, () => {
    const [c, g] = makeCanvas(256, 128); const col = ANIMAL_STYLE[animal].paw;
    for (const [x, r] of [[42, -0.35], [214, 0.35]]) {
      const pw = new Path2D(); pw.ellipse(x, 66, 34, 44, r, 0, Math.PI * 2); g.fillStyle = col; g.fill(pw); inkStroke(g, 7, pw);
      g.fillStyle = hexA(P.paper, 0.35); g.beginPath(); g.ellipse(x - 8, 52, 12, 16, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = hexA(P.ink, 0.55); g.lineWidth = 4; for (const dy of [-12, 4]) { g.beginPath(); g.moveTo(x - 22, 66 + dy); g.lineTo(x - 8, 66 + dy + 2); g.stroke(); }
    }
    return c;
  });
}
function crownTex() { return cached('crown', () => { const [c, g] = makeCanvas(256, 192); drawCrown(g, 128, 168, 200); return c; }); }

function selfMat(tex: THREE.Texture) {
  const m = new THREE.MeshToonMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: light.self, gradientMap: RAMP_SOFT, alphaTest: 0.5, side: THREE.DoubleSide });
  selfMats.push(m);
  return m;
}

export function buildPuppet(rel: Rel, animal: Animal, bot: boolean, key: string): Puppet {
  const root = new THREE.Group(); root.position.copy(SEAT_POS[rel]); scene.add(root);
  root.lookAt(new V3(0, 0, 1.15)); root.rotateY(rel === 1 ? 0.22 : rel === 3 ? -0.22 : 0);
  const rig = new THREE.Group(); rig.scale.setScalar(0.8); rig.position.y = 0.2; root.add(rig);
  const mats: THREE.MeshToonMaterial[] = [];
  const torsoMat = selfMat(torsoTex(animal)); mats.push(torsoMat);
  const torso = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), torsoMat); torso.position.set(0, 0.82, 0); torso.castShadow = true; rig.add(torso);
  const heads = [headTex(animal, false, bot), headTex(animal, true, bot)];
  const headMat = selfMat(heads[0]); mats.push(headMat);
  const headPivot = new THREE.Group(); headPivot.position.set(0, 0.93, 0.012); rig.add(headPivot);
  const head = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), headMat); head.position.set(0, 0.12, 0); head.castShadow = true; headPivot.add(head);
  const crownMat = selfMat(crownTex()); mats.push(crownMat);
  const crown = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.12), crownMat); crown.position.set(0, 0.32, 0.01); crown.visible = false; headPivot.add(crown);
  const fan = new THREE.Group(); fan.position.set(0, 0.8, 0.03); fan.rotation.x = -0.15; rig.add(fan);
  const pawMat = selfMat(pawTex(animal)); mats.push(pawMat);
  const paws = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), pawMat); paws.position.set(0, 0.76, 0.05); rig.add(paws);
  const teacup = new THREE.Group(); teacup.position.set(0, 0.8, 0.06); teacup.visible = false; rig.add(teacup);
  mesh(new THREE.CylinderGeometry(0.05, 0.036, 0.07, 18), toon(P.paper), { parent: teacup, ol: 0.005 });
  mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.003, 18), toon('#8B5A3C'), { pos: [0, 0.034, 0], parent: teacup, ol: 0 });
  const anchor = new THREE.Object3D(); anchor.position.set(rel === 1 ? 0.19 : rel === 3 ? -0.19 : 0, rel === 2 ? 0.36 : 0.16, 0); headPivot.add(anchor);
  const anchorLow = new THREE.Object3D(); anchorLow.position.set(0, 0.6, 0.05); rig.add(anchorLow);
  return {
    rel, key, animal, bot, root, rig, headPivot, head, headMat, heads, fan, paws, teacup, anchor, anchorLow, crown, mats,
    phase: Math.random() * 6, blinkT: rand(1, 4), closedT: 0, nod: 0, cheer: 0, lean: 0, slump: 0, stand: 0, standTarget: 0, pop: 1, shake: 0,
    thinking: false, dozing: false, fanCount: 0, crowned: 0,
  };
}

export function disposePuppet(p: Puppet) {
  scene.remove(p.root);
  for (const m of p.mats) { const i = selfMats.indexOf(m); if (i >= 0) selfMats.splice(i, 1); m.dispose(); }
}

export function hopIn(p: Puppet) {
  p.pop = 0;
  return tween(0.55, k => { p.pop = k; }, { ease: E.outBackBig });
}

export function setFan(p: Puppet, n: number, pop = false) {
  const k = Math.min(n, 10);
  while (p.fan.children.length) p.fan.remove(p.fan.children[0]);
  p.fanCount = n;
  for (let i = 0; i < k; i++) {
    const a = (i - (k - 1) / 2) * 0.16, m = new THREE.Mesh(CARD_GEO, BACK_MAT_FAN);
    m.position.set(Math.sin(a) * 0.1, Math.cos(a) * 0.1 - 0.1, i * 0.0012); m.rotation.z = -a; m.scale.setScalar(pop ? 0.01 : 1.5); m.castShadow = true; p.fan.add(m);
    if (pop) tween(0.35, e => m.scale.setScalar(0.01 + 1.49 * e), { ease: E.outBack, delay: i * 0.025 });
  }
}

export function crown(p: Puppet) {
  p.crown.visible = true;
  p.standTarget = 1;
  return tween(0.9, k => { p.crowned = k; }, { ease: E.outBackBig });
}

export function updatePuppet(p: Puppet, t: number, dt: number) {
  p.blinkT -= dt;
  if (p.blinkT < 0) { p.closedT = 0.13; p.blinkT = rand(2.5, 6); }
  const closed = p.dozing || p.closedT > 0; p.closedT -= dt;
  const tex = p.heads[closed ? 1 : 0];
  if (p.headMat.map !== tex) { p.headMat.map = tex; p.headMat.emissiveMap = tex; }
  p.nod = Math.max(0, p.nod - dt * 1.6); p.cheer = Math.max(0, p.cheer - dt * 0.55); p.lean = Math.max(0, p.lean - dt * 2.5);
  p.slump = Math.max(0, p.slump - dt * 0.35); p.shake = Math.max(0, p.shake - dt * 1.4);
  p.stand = damp(p.stand, p.standTarget, 4, dt);
  const s = 0.8 * Math.max(0.001, p.pop);
  p.rig.scale.setScalar(s);
  p.rig.position.y = 0.2 - (1 - p.pop) * 0.2 + Math.sin(t * 1.7 + p.phase) * 0.004 + Math.abs(Math.sin(p.cheer * Math.PI * 4)) * 0.05 * p.cheer + p.stand * 0.18 - Math.min(1, p.slump) * 0.03;
  p.rig.rotation.x = Math.sin(p.lean * Math.PI) * 0.05;
  const tilt = Math.sin(t * 0.8 + p.phase) * 0.05 + (p.thinking ? 0.14 + Math.sin(t * 2.4) * 0.03 : 0) + Math.sin(p.shake * Math.PI * 6) * 0.12 * p.shake;
  p.headPivot.rotation.z = damp(p.headPivot.rotation.z, tilt, 6, dt);
  const doze = p.dozing ? 0.35 + Math.sin(t * 0.9) * 0.05 : 0;
  p.headPivot.rotation.x = damp(p.headPivot.rotation.x, Math.sin(p.nod * Math.PI * 2) * 0.25 * p.nod + Math.min(1, p.slump) * 0.3 + doze, 10, dt);
  if (p.crown.visible) {
    const k = p.crowned;
    p.crown.position.y = 0.32 + (1 - k) * 0.5;
    p.crown.rotation.z = Math.sin(t * 1.3) * 0.06;
  }
}

/* ------------------------------------------------------------------ */
/* Spectators: little heads peeking over the armchair                   */
/* ------------------------------------------------------------------ */
export interface Spectator { key: string; sprite: THREE.Mesh; mat: THREE.MeshToonMaterial; phase: number }
export function buildSpectator(animal: Animal, key: string, pos: THREE.Vector3): Spectator {
  const mat = selfMat(headTex(animal, false, false));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), mat);
  m.position.copy(pos); m.lookAt(new V3(0, pos.y, 1.6)); scene.add(m);
  return { key, sprite: m, mat, phase: Math.random() * 6 };
}
export function disposeSpectator(s: Spectator) {
  scene.remove(s.sprite);
  const i = selfMats.indexOf(s.mat); if (i >= 0) selfMats.splice(i, 1);
  s.mat.dispose();
}
export function updateSpectator(s: Spectator, t: number, base: THREE.Vector3) {
  s.sprite.position.y = base.y + Math.sin(t * 1.4 + s.phase) * 0.006;
  s.sprite.rotation.z = Math.sin(t * 0.7 + s.phase) * 0.06;
}
