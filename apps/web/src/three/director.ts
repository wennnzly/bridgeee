/**
 * The director owns the 3D table: it turns server events into choreography (DESIGN.md §10)
 * and can rebuild the whole scene from a snapshot at any moment (sync).
 */
import * as THREE from 'three';
import {
  type Card, type ClientEvent, type Seat, type Snapshot, cardLabel, rankOf, suitOf, SUIT_SYMBOL, targets,
} from '@bridgeee/engine';
import { FELT_Y, SOFT, V3, camera, initRenderer, isTouch, light, MAX_FPS, quatTable, renderer, scene, toon, mesh } from './core';
import { BACK_MAT, CARD_H, CARD_W, TS, allCards, backMesh, disposeCard, initCardMats, makeBidCard, makeCard, type CardObj } from './cards';
import { SPECTATOR_SPOTS, buildRoom, catWake, cups, cushions, setTime, setTimeNow, turnPool, updateRoom } from './room';
import {
  type Puppet, type Rel, type Spectator, buildPuppet, buildSpectator, crown, disposePuppet, disposeSpectator, hopIn, setFan,
  updatePuppet, updateSpectator,
} from './puppets';
import { E, P, clamp, damp, flushTweens, rand, time, tween, updateTweens, wait } from './util';
import { Sound } from '../sound';
import { store } from '../lib/store';

/* ------------------------------------------------------------------ */
/* Layout (relative seats: 0 = you/South, 1 = West, 2 = North, 3 = East) */
/* ------------------------------------------------------------------ */
const TRICK = [[0, 0.115], [-0.105, 0], [0, -0.115], [0.105, 0]];
const DEALER = [[0, 0.36], [-0.36, 0], [0, -0.36], [0.36, 0]];
const STACK = [[0, 0.25], [-0.25, 0], [0, -0.25], [0.25, 0]];
const POOL = [[0, 0.3, 0], [-0.3, 0, Math.PI / 2], [0, -0.3, 0], [0.3, 0, Math.PI / 2]];
const PILE = [[0.06, 0.36, 0.016, 0, 0], [-0.36, 0.06, 0, 0.016, Math.PI / 2], [-0.06, -0.36, -0.016, 0, 0], [0.36, -0.06, 0, -0.016, Math.PI / 2]];
const BIDROW = [[-0.1, 0.25], [-0.37, -0.07], [-0.1, -0.25], [0.19, -0.07]];
const EASEL = [[-0.25, 0.3], [-0.31, -0.24], [0.24, -0.31], [0.31, 0.24]];
const EDGE = [new V3(0, 0.755, 0.4), new V3(-0.4, 0.755, 0), new V3(0, 0.755, -0.4), new V3(0.4, 0.755, 0)];

let viewSeat: Seat = 0;
const relOf = (seat: Seat) => ((((seat - viewSeat) % 4) + 4) % 4) as 0 | Rel;
const seatOfRel = (rel: number) => ((viewSeat + rel) % 4) as Seat;
const isWE = (rel: number) => rel === 1 || rel === 3;

function pileSpot(rel: number, k: number) {
  const s = PILE[rel];
  return { pos: new V3(s[0] + s[2] * k, FELT_Y + 0.0012 + k * 0.0004, s[1] + s[3] * k), yaw: s[4] };
}
function exposedSpot(rel: number, j: number, n: number) {
  const half = (n - 1) / 2;
  if (rel === 0) return new V3((j - half) * 0.03, FELT_Y + 0.002 + j * 0.0004, 0.31);
  if (rel === 2) return new V3((j - half) * 0.03, FELT_Y + 0.002 + j * 0.0004, -0.3);
  return new V3(rel === 1 ? -0.3 : 0.3, FELT_Y + 0.002 + j * 0.0004, -0.15 + (j - half) * 0.027 + 0.15);
}

/* ------------------------------------------------------------------ */
/* State                                                                */
/* ------------------------------------------------------------------ */
let mode: 'boot' | 'landing' | 'table' = 'boot';
const puppets: (Puppet | null)[] = [null, null, null, null];
let demoPuppets: Puppet[] = [];
let spectators: Spectator[] = [];
const hand = { group: new THREE.Group(), cards: [] as CardObj[] };
camera.add(hand.group);
let trickCards: { seat: Seat; card: Card; m: CardObj }[] = [];
const piles: THREE.Object3D[][] = [[], [], [], []];
const bidCards: THREE.Mesh[][] = [[], [], [], []];
const exposed: Map<Card, CardObj>[] = [new Map(), new Map(), new Map(), new Map()];
let easel: THREE.Group | null = null;
let glow: THREE.Sprite | null = null;
let yarn: THREE.Mesh | null = null;
let cineActive = false;
let firstDeal = true;
let pendingPlay: Card | null = null;
let hoverIdx = -1, selectedIdx = -1;
let pointerType = isTouch ? 'touch' : 'mouse';
let turnSince = 0, lastTurnKey = '';

export const hooks = {
  onPlay: (_card: Card) => {},
  onIllegal: (_text: string) => {},
};

/* ------------------------------------------------------------------ */
/* Camera                                                               */
/* ------------------------------------------------------------------ */
interface Pose { pos: THREE.Vector3; target: THREE.Vector3; fov: number }
const camState: Pose = { pos: new V3(), target: new V3(), fov: 50 };
const portrait = () => innerWidth / innerHeight < 0.9;
function poses() {
  return portrait() ? {
    play: { pos: new V3(0, 2.12, 1.16), target: new V3(0, 0.7, -0.12), fov: 60 },
    overhead: { pos: new V3(0, 2.6, 0.55), target: new V3(0, 0.74, -0.02), fov: 58 },
    establish: { pos: new V3(1.0, 1.9, 2.6), target: new V3(-0.1, 1.0, -0.6), fov: 64 },
  } : {
    play: { pos: new V3(0, 1.56, 1.32), target: new V3(0, 0.78, -0.28), fov: 46 },
    overhead: { pos: new V3(0, 2.15, 0.78), target: new V3(0, 0.74, -0.03), fov: 46 },
    establish: { pos: new V3(1.25, 1.8, 2.25), target: new V3(-0.15, 0.95, -0.7), fov: 50 },
  };
}
const setCam = (p: Pose) => { camState.pos.copy(p.pos); camState.target.copy(p.target); camState.fov = p.fov; };
function moveCam(p: Pose, dur: number, ease = E.inOutCubic) {
  const fp = camState.pos.clone(), ft = camState.target.clone(), ff = camState.fov;
  return tween(dur, k => { camState.pos.lerpVectors(fp, p.pos, k); camState.target.lerpVectors(ft, p.target, k); camState.fov = ff + (p.fov - ff) * k; }, { ease });
}
const parallax = new THREE.Vector2(), parallaxTarget = new THREE.Vector2();
let parallaxAmt = 0;
function updateCamera(t: number, dt: number) {
  if (mode === 'landing') {
    const a = Math.sin(t * 0.07) * 0.75 + 0.15;
    const target = new V3(0, 0.86, -0.25);
    const pos = new V3(Math.sin(a) * 2.05, 1.72 + Math.sin(t * 0.11) * 0.06, -0.25 + Math.cos(a) * 2.05);
    camState.pos.lerp(pos, 1 - Math.exp(-2 * dt)); camState.target.lerp(target, 1 - Math.exp(-2 * dt));
    camState.fov = damp(camState.fov, portrait() ? 62 : 48, 2, dt);
  }
  parallaxAmt = damp(parallaxAmt, cineActive || mode !== 'table' ? 0 : 1, 3, dt);
  parallax.x = damp(parallax.x, parallaxTarget.x, 2.5, dt); parallax.y = damp(parallax.y, parallaxTarget.y, 2.5, dt);
  camera.position.copy(camState.pos).add(new V3(parallax.x * 0.035 * parallaxAmt, parallax.y * 0.018 * parallaxAmt, 0));
  camera.lookAt(camState.target);
  if (Math.abs(camera.fov - camState.fov) > 0.01) { camera.fov = camState.fov; camera.updateProjectionMatrix(); layoutHandGroup(); }
}
function setCine(on: boolean) {
  cineActive = on;
  document.body.classList.toggle('cine', on);
  if (!on) time.scale = 1;
}

/* ------------------------------------------------------------------ */
/* Your hand: a camera-attached fan                                     */
/* ------------------------------------------------------------------ */
const HAND_DIST = 0.58;
const FAN_R = 0.42, HAND_Y = 0.064;
/** How much the card under a dragging finger is enlarged. */
const PEEK_SCALE = 1.45, PEEK_Z = 0.06;
/** Portrait (phones): each card shows at least this share of its width, enough for the corner index. */
const PHONE_STRIP = 0.27;
/** Portrait: widest gap between neighbouring cards, in hand units (the old 3.1° fan). */
const PHONE_MAX_GAP = FAN_R * THREE.MathUtils.degToRad(3.1);
/** Height of a lifted card's top above the hand's centre line, per unit of scale: centre offset,
 *  half a card, the hover/legal lift, and a little slack for the hover zoom. */
const HAND_TOP = HAND_Y + CARD_H / 2 + 0.027 + 0.004;
/** The hand's size and fan angle. Desktop keeps the original layout. On phones the cards are as big as
 *  the screen allows: 13 must fit across with every index showing, and a lifted card must stay below
 *  the prompt (bottom: 25vh). As cards are played, the width limit relaxes and the hand grows. */
const handFit = { s: 0.8, step: THREE.MathUtils.degToRad(4.7), y: -0.25, halfW: 0.3 };
function layoutHandGroup() {
  const halfH = HAND_DIST * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), halfW = halfH * camera.aspect;
  if (!portrait()) {
    const step = THREE.MathUtils.degToRad(4.7), n = 13, fanW = 2 * FAN_R * Math.sin(((n - 1) / 2) * step) + CARD_W + 0.02;
    handFit.s = clamp((2 * halfW * 0.9) / fanW, 0.55, 0.86); handFit.step = step;
  } else {
    const n = Math.max(hand.cards.length, 1), avail = 2 * halfW * 0.96;
    const sWide = avail / (CARD_W * (1 + (n - 1) * PHONE_STRIP));
    const sTall = (0.5 * halfH * 0.94) / HAND_TOP; // 25vh of the 2*halfH screen, with a small gap
    const s = Math.min(sWide, sTall);
    const gap = n > 1 ? Math.min(PHONE_MAX_GAP, (avail / s - CARD_W) / (n - 1)) : 0;
    handFit.s = s; handFit.step = gap / FAN_R;
  }
  hand.group.rotation.x = -0.1;
  hand.group.position.z = -HAND_DIST;
  handFit.y = -halfH; handFit.halfW = halfW;
}
function layoutHand() {
  layoutHandGroup();
  const n = hand.cards.length, step = handFit.step;
  hand.cards.forEach((m, i) => { const a = (i - (n - 1) / 2) * step; m.userData.home = { x: FAN_R * Math.sin(a), y: FAN_R * Math.cos(a) - FAN_R, z: i * 0.0012, rz: -a }; });
}
function updateHand(dt: number) {
  // ease to the fitted size, so the hand grows smoothly as cards are played instead of jumping
  const gs = damp(hand.group.scale.x, handFit.s, 8, dt);
  hand.group.scale.setScalar(gs);
  hand.group.position.y = handFit.y + HAND_Y * gs;
  const sel = selectedIdx;
  hand.cards.forEach((m, i) => {
    const h = m.userData.home; if (!h || m.userData.flying) return;
    const hov = i === hoverIdx || i === sel || m.userData.card === pendingPlay; let spread = 0;
    const focus = hoverIdx >= 0 ? hoverIdx : sel;
    if (focus >= 0 && i !== focus) { const d = i - focus; spread = (Math.sign(d) * 0.011) / Math.abs(d); }
    const peek = scrub.on && scrub.moved && i === hoverIdx; // the card under a dragging finger
    const lift = (hov ? 0.02 : 0) + (m.userData.legal ? 0.007 : 0) + (m.userData.card === pendingPlay ? 0.02 : 0) + (peek ? 0.05 : 0);
    let tx = h.x + spread - Math.sin(h.rz) * lift;
    if (peek) {
      // keep it on screen. It sits nearer the camera than the hand plane, so perspective widens it: shrink the limit to match.
      const depth = HAND_DIST - (h.z + PEEK_Z) * gs, visHalfW = handFit.halfW * (depth / HAND_DIST);
      const lim = visHalfW / gs - (PEEK_SCALE * CARD_W) / 2 - 0.006;
      tx = clamp(tx, -lim, lim);
    }
    const ty = h.y + Math.cos(h.rz) * lift, tz = h.z + (peek ? PEEK_Z : hov ? 0.03 : 0);
    m.position.set(damp(m.position.x, tx, 16, dt), damp(m.position.y, ty, 16, dt), damp(m.position.z, tz, 16, dt));
    m.rotation.set(0, 0, damp(m.rotation.z, peek ? 0 : h.rz, 16, dt)); // the peeked card turns upright
    m.scale.setScalar(damp(m.scale.x, peek ? PEEK_SCALE : hov ? 1.07 : 1, 16, dt));
  });
}
function updateCardMats(t: number) {
  for (const m of allCards) {
    const f = m.userData.front.material as THREE.MeshToonMaterial, inHand = m.parent === hand.group, dim = m.userData.dim ? 0.58 : 1;
    const g = m.userData.glow ? 0.25 + Math.sin(t * 3) * 0.12 : 0;
    f.emissiveIntensity = (inHand ? light.self + 0.38 : 0.04 + light.self * 0.22) * dim + g;
    f.color.setScalar(dim);
  }
}
function refreshLegal() {
  const s = store.get();
  const me = s.snap?.me;
  const live = !!me && !s.busy && !cineActive && me.legalPlays.length > 0;
  const legal = new Set(live ? me!.legalPlays : []);
  const partnerGlow = me?.role === 'partner' && s.snap?.board && !s.snap.board.revealed ? s.snap.board.called : null;
  hand.cards.forEach(m => {
    const ok = legal.has(m.userData.card);
    m.userData.legal = live && ok;
    m.userData.dim = live && !ok;
    m.userData.glow = m.userData.card === partnerGlow ? 1 : 0;
  });
  if (!live) { selectedIdx = -1; }
}
function buildHand(cards: Card[], from?: THREE.Vector3) {
  for (const m of hand.cards) disposeCard(m);
  hand.cards = cards.map(c => {
    const m = makeCard(c);
    hand.group.add(m);
    m.userData.front.castShadow = false; (m.children[1] as THREE.Mesh).castShadow = false;
    return m;
  });
  layoutHand();
  for (const m of hand.cards) {
    const h = m.userData.home!;
    if (from) { scene.add(m); m.position.copy(from); hand.group.attach(m); }
    else { m.position.set(h.x, h.y, h.z); m.rotation.set(0, 0, h.rz); }
  }
}
function takeFromHand(card: Card): CardObj | null {
  const i = hand.cards.findIndex(m => m.userData.card === card);
  if (i < 0) return null;
  const m = hand.cards[i];
  hand.cards.splice(i, 1);
  scene.attach(m);
  m.userData.dim = false; m.userData.legal = false; m.userData.glow = 0;
  m.userData.front.castShadow = true;
  layoutHand(); hoverIdx = selectedIdx = -1;
  return m;
}

/* ------------------------------------------------------------------ */
/* Flights                                                              */
/* ------------------------------------------------------------------ */
function fly(obj: THREE.Object3D, toPos: THREE.Vector3, toQuat: THREE.Quaternion, { dur = 0.45, arc = 0.06, ease = E.inOutCubic, delay = 0, rotEase = E.outBack, toScale = null as number | null } = {}) {
  obj.userData.flying = true; let fp: THREE.Vector3 | undefined, fq: THREE.Quaternion | undefined, fs = 1;
  return tween(dur, (k, p) => {
    if (!fp) { fp = obj.position.clone(); fq = obj.quaternion.clone(); fs = obj.scale.x; }
    obj.position.lerpVectors(fp, toPos, k); obj.position.y += Math.sin(Math.PI * k) * arc;
    obj.quaternion.slerpQuaternions(fq!, toQuat, rotEase(p));
    if (toScale !== null) obj.scale.setScalar(fs + (toScale - fs) * k);
  }, { ease, delay }).then(() => { obj.userData.flying = false; });
}
function puff(pos: THREE.Vector3, color = '#F1E6CC') {
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT(), color, transparent: true, opacity: 0.45, depthWrite: false }));
    const a = Math.random() * Math.PI * 2; s.position.copy(pos).add(new V3(Math.cos(a) * 0.02, 0.004, Math.sin(a) * 0.02)); s.scale.setScalar(0.015); scene.add(s);
    const v = new V3(Math.cos(a) * 0.06, 0.02, Math.sin(a) * 0.06);
    tween(0.5, k => { s.position.addScaledVector(v, 0.016); s.scale.setScalar(0.015 + 0.04 * k); s.material.opacity = 0.45 * (1 - k); }, { ease: E.linear })
      .then(() => { scene.remove(s); s.material.dispose(); });
  }
}
async function vanish(objs: THREE.Object3D[], dur = 0.35) {
  await Promise.all(objs.map((m, i) => {
    const from = m.position.clone(), s0 = m.scale.x;
    return tween(dur, k => { m.position.y = from.y + k * 0.05; m.scale.setScalar(Math.max(0.001, s0 * (1 - k))); }, { delay: i * 0.006, ease: E.inOutCubic });
  }));
  objs.forEach(o => (allCards.has(o as CardObj) ? disposeCard(o) : o.parent?.remove(o)));
}
/** Where a card leaves a seat from: the puppet's fan, or the near edge for the South seat. */
function cardSource(seat: Seat) {
  const rel = relOf(seat);
  const p = rel ? puppets[rel] : null;
  if (p) {
    const fc = (p.fan.children[p.fan.children.length - 1] as THREE.Object3D) || p.fan;
    const wp = fc.getWorldPosition(new V3());
    const wq = fc.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI));
    return { pos: wp, quat: wq, scale: fc.getWorldScale(new V3()).x || 1 };
  }
  const [x, z] = DEALER[rel];
  return { pos: new V3(x * 1.4, FELT_Y + 0.1, z * 1.4), quat: quatTable(0, true), scale: TS };
}

/* ------------------------------------------------------------------ */
/* Seats, puppets, spectators                                           */
/* ------------------------------------------------------------------ */
function occupantKey(s: Snapshot, seat: Seat) {
  const o = s.seats[seat];
  return o.kind === 'empty' ? '' : `${o.id}|${o.animal}|${o.kind}`;
}
function updateSeats(s: Snapshot, animate: boolean) {
  for (const rel of [1, 2, 3] as Rel[]) {
    const seat = seatOfRel(rel), o = s.seats[seat], key = occupantKey(s, seat);
    const cur = puppets[rel];
    if (cur && cur.key !== key) { disposePuppet(cur); puppets[rel] = null; }
    if (!puppets[rel] && key && o.animal) {
      const p = buildPuppet(rel, o.animal, o.kind === 'bot', key);
      puppets[rel] = p;
      if (animate) { hopIn(p); Sound.voice(o.animal); catWake(); }
    }
    const p = puppets[rel];
    if (p) p.dozing = o.kind === 'human' && (!o.connected || o.autoplay);
    const cm = cushions[rel];
    if (cm) {
      const b = s.board;
      const paired = b && b.revealed && !b.solo && b.contract && b.partner !== null && (seat === b.contract.bidder || seat === b.partner);
      cm.color.set(paired ? P.called : o.color ?? P.sage);
    }
  }
  // teacups
  const cupPhase = s.phase === 'lobby' || s.phase === 'between' || s.phase === 'ended';
  for (let rel = 0; rel < 4; rel++) {
    const seat = seatOfRel(rel), o = s.seats[seat];
    const want = cupPhase && o.kind !== 'empty' && o.ready && o.kind !== 'bot' ? 1 : 0;
    if (cups[rel] && cups[rel].userData.liftTarget !== want) {
      if (want && animate) Sound.clink();
      cups[rel].userData.liftTarget = want;
    }
  }
  // spectators on the armchair
  const watchers = s.players.filter(p => p.seat === null && p.connected).slice(0, SPECTATOR_SPOTS.length);
  const keys = watchers.map(w => `${w.id}|${w.animal}`);
  if (keys.join() !== spectators.map(x => x.key).join()) {
    spectators.forEach(disposeSpectator);
    spectators = watchers.map((w, i) => buildSpectator(w.animal, keys[i], SPECTATOR_SPOTS[i]));
  }
}
function reconcileFans(s: Snapshot) {
  const b = s.board;
  const dead = !b || s.phase === 'lobby' || (b.phase === 'done' && !b.result);
  for (const rel of [1, 2, 3] as Rel[]) {
    const p = puppets[rel]; if (!p) continue;
    const seat = seatOfRel(rel);
    const want = dead || !b ? 0 : b.exposed[seat] ? 0 : b.handCounts[seat];
    if (p.fanCount !== want) setFan(p, want);
  }
}
function reconcileHand(s: Snapshot) {
  const b = s.board;
  const dead = !b || s.phase === 'lobby' || (b.phase === 'done' && !b.result);
  const want = dead ? [] : s.me?.hand ?? [];
  const have = hand.cards.map(m => m.userData.card);
  if (want.length !== have.length || want.some((c, i) => c !== have[i])) {
    if (want.length === have.length && want.every(c => have.includes(c))) {
      // same cards, new order (e.g. trumps sorted first after the auction)
      const byId = new Map(hand.cards.map(m => [m.userData.card, m]));
      hand.cards = want.map(c => byId.get(c)!);
      layoutHand();
    } else buildHand(want);
  }
}

/* ------------------------------------------------------------------ */
/* Table objects                                                        */
/* ------------------------------------------------------------------ */
function clearTableNow() {
  for (const m of hand.cards) disposeCard(m);
  hand.cards = [];
  trickCards.forEach(t => disposeCard(t.m)); trickCards = [];
  piles.forEach(p => { p.forEach(o => o.parent?.remove(o)); p.length = 0; });
  bidCards.forEach(p => { p.forEach(o => o.parent?.remove(o)); p.length = 0; });
  exposed.forEach(mp => { mp.forEach(m => disposeCard(m)); mp.clear(); });
  if (easel) { scene.remove(easel); easel.traverse(o => { if ((o as CardObj).userData?.front) disposeCard(o); }); easel = null; }
  if (glow) { scene.remove(glow); glow = null; }
  if (yarn) { scene.remove(yarn); yarn = null; }
  for (const p of puppets) if (p) setFan(p, 0);
  pendingPlay = null;
}
async function clearTableAnimated() {
  const objs: THREE.Object3D[] = [...hand.cards, ...trickCards.map(t => t.m), ...piles.flat(), ...bidCards.flat(), ...[...exposed].flatMap(mp => [...mp.values()])];
  if (easel) objs.push(easel);
  hand.cards = []; trickCards = [];
  piles.forEach(p => (p.length = 0)); bidCards.forEach(p => (p.length = 0)); exposed.forEach(mp => mp.clear());
  easel = null;
  if (yarn) { const y = yarn; yarn = null; tween(0.4, k => ((y.material as THREE.MeshToonMaterial).opacity = 1 - k)).then(() => scene.remove(y)); }
  if (glow) { scene.remove(glow); glow = null; }
  if (objs.length) { Sound.swish(); await vanish(objs); }
}
function placePile(seat: Seat, k: number, animateFrom?: CardObj[]) {
  const rel = relOf(seat), { pos, yaw } = pileSpot(rel, k);
  const m = backMesh(); m.scale.setScalar(TS);
  m.position.copy(pos); m.quaternion.copy(quatTable(yaw + rand(-0.05, 0.05)));
  scene.add(m); piles[seat].push(m);
  void animateFrom;
  return m;
}
function bidSpot(seat: Seat, k: number) {
  const rel = relOf(seat), [x, z] = BIDROW[rel];
  return new V3(x + k * 0.036, FELT_Y + 0.0015 + k * 0.0003, z);
}
function makeEasel(bidderSeat: Seat, card: Card) {
  const rel = relOf(bidderSeat), [x, z] = EASEL[rel];
  const g = new THREE.Group(); g.position.set(x, FELT_Y, z); scene.add(g);
  const brass = toon(P.brass);
  mesh(new THREE.BoxGeometry(0.07, 0.008, 0.03), brass, { pos: [0, 0.004, 0], parent: g, ol: 0.002 });
  mesh(new THREE.BoxGeometry(0.006, 0.05, 0.006), brass, { pos: [0, 0.03, -0.012], rot: [-0.35, 0, 0], parent: g, ol: 0.0015 });
  const c = makeCard(card);
  c.scale.setScalar(0.85);
  c.position.set(0, 0.045, 0.002); c.rotation.set(-0.35, 0, 0);
  // a ghostly look until the partner is revealed
  const fm = c.userData.front.material as THREE.MeshToonMaterial; fm.transparent = true; fm.opacity = 0.85;
  g.add(c);
  g.lookAt(camera.position.x, FELT_Y, camera.position.z);
  g.userData.card = c;
  return g;
}
function makeYarn(a: Seat, b: Seat) {
  const pa = EDGE[relOf(a)].clone(), pb = EDGE[relOf(b)].clone();
  // a loose thread laid across the felt, sagging up over the middle of the table
  const mid = pa.clone().lerp(pb, 0.5).multiplyScalar(0.55); mid.y = 0.83;
  const curve = new THREE.CatmullRomCurve3([pa, pa.clone().lerp(mid, 0.5).add(new V3(0, 0.035, 0)), mid, pb.clone().lerp(mid, 0.5).add(new V3(0, 0.035, 0)), pb]);
  const geo = new THREE.TubeGeometry(curve, 80, 0.0045, 6, false);
  const m = new THREE.Mesh(geo, toon(P.called, { transparent: true, emissive: new THREE.Color(P.called), emissiveIntensity: 0.35 }));
  m.castShadow = true;
  scene.add(m);
  return m;
}
function addExposed(seat: Seat, cards: Card[], fromFan: boolean) {
  const rel = relOf(seat), mp = exposed[seat];
  const src = cardSource(seat);
  const flights: Promise<void>[] = [];
  const all = [...new Set([...mp.keys(), ...cards])].filter(c => cards.includes(c));
  all.forEach((c, j) => {
    let m = mp.get(c);
    if (!m) {
      if (rel === 0 && hand.cards.some(h => h.userData.card === c)) m = takeFromHand(c)!;
      else { m = makeCard(c); m.position.copy(src.pos); m.quaternion.copy(src.quat); m.scale.setScalar(src.scale); scene.add(m); }
      mp.set(c, m);
    }
    const to = exposedSpot(rel, j, all.length);
    if (fromFan) flights.push(wait(j * 0.035).then(() => fly(m!, to, quatTable(0), { dur: 0.45, arc: 0.06, toScale: 1.15 })));
    else { m.position.copy(to); m.quaternion.copy(quatTable(0)); m.scale.setScalar(1.15); }
  });
  const p = rel ? puppets[rel] : null;
  if (p) setFan(p, 0);
  return Promise.all(flights);
}
function relayoutExposed(seat: Seat, animate = true) {
  const rel = relOf(seat), mp = exposed[seat], n = mp.size;
  let j = 0;
  for (const m of mp.values()) {
    const to = exposedSpot(rel, j++, n);
    if (animate) fly(m, to, quatTable(0), { dur: 0.25, arc: 0, rotEase: E.outCubic }); else m.position.copy(to);
  }
}

/* ------------------------------------------------------------------ */
/* Sync: rebuild everything from a snapshot, instantly                  */
/* ------------------------------------------------------------------ */
function sync(s: Snapshot) {
  flushTweens();
  setCine(false);
  store.set({ cine: null });
  if (mode !== 'table') enterTableNow();
  viewSeat = (s.mySeat ?? 0) as Seat;
  clearTableNow();
  updateSeats(s, false);
  setTimeNow(s.light);
  firstDeal = !s.board;
  const b = s.board;
  if (b && s.phase !== 'lobby') {
    const live = !(b.phase === 'done' && !b.result);
    if (live) {
      if (s.me) buildHand(s.me.hand);
      if (b.phase === 'auction' || b.phase === 'call') {
        const counts = [0, 0, 0, 0];
        for (const a of b.auction) {
          const m = makeBidCard(a.bid); m.scale.setScalar(TS);
          m.position.copy(bidSpot(a.seat, counts[a.seat]++)); m.rotation.set(-Math.PI / 2, 0, rand(-0.06, 0.06));
          scene.add(m); bidCards[a.seat].push(m);
        }
      }
      if (b.contract && b.called) easel = makeEasel(b.contract.bidder, b.called);
      for (const p of b.trick) {
        const m = makeCard(p.card);
        const tp = trickPose(relOf(p.seat), trickCards.length); m.position.copy(tp.pos); m.quaternion.copy(tp.quat); m.scale.setScalar(tp.scale);
        scene.add(m); trickCards.push({ seat: p.seat, card: p.card, m });
      }
      b.tricksWon.forEach((n, seat) => { for (let k = 0; k < n; k++) placePile(seat as Seat, k); });
      b.exposed.forEach((h, seat) => { if (h && relOf(seat as Seat) !== 0) addExposed(seat as Seat, h, false); });
      if (b.revealed && !b.solo && b.contract && b.partner !== null) {
        yarn = makeYarn(b.contract.bidder, b.partner);
        if (easel) { const fm = (easel.userData.card as CardObj).userData.front.material as THREE.MeshToonMaterial; fm.opacity = 1; }
      }
    }
  }
  reconcileFans(s);
  reconcileHand(s);
  for (const p of puppets) if (p) { p.crown.visible = false; p.standTarget = 0; }
  if (s.phase === 'ended' && s.winners) crownWinners(s, false);
  setCam(poses().play);
  applied = s;
}
let applied: Snapshot | null = null;

/* ------------------------------------------------------------------ */
/* Cinematics & choreography                                            */
/* ------------------------------------------------------------------ */
const nameOf = (s: Snapshot, seat: Seat) => (seat === s.mySeat ? 'You' : s.seats[seat].name ?? 'Someone');

async function dealCinematic(s: Snapshot, first: boolean) {
  const b = s.board!;
  setCine(true);
  const ps = poses();
  if (first) { setCam(ps.establish); await wait(0.5); }
  const camP = moveCam(ps.overhead, first ? 2.4 : 1.3);
  const drel = relOf(b.dealer);
  const [dx, dz] = DEALER[drel], ds = new V3(dx, FELT_Y + 0.002, dz), along = isWE(drel) ? new V3(0, 0, 1) : new V3(1, 0, 0);
  const yaw0 = isWE(drel) ? Math.PI / 2 : 0;
  const deck: THREE.Mesh[] = [];
  for (let i = 0; i < 16; i++) { const m = backMesh(); m.scale.setScalar(TS); m.position.copy(ds).add(new V3(0, i * 0.0006, 0)); m.quaternion.copy(quatTable(yaw0)); scene.add(m); deck.push(m); }
  const dp = drel ? puppets[drel] : null;
  if (dp) dp.lean = 1;
  await wait(first ? 1.1 : 0.4); Sound.riffle();
  for (let r = 0; r < 2; r++) {
    await tween(0.2, k => deck.forEach((m, i) => { const side = i % 2 ? 1 : -1; m.position.copy(ds).addScaledVector(along, side * 0.045 * k).add(new V3(0, i * 0.0006 + Math.sin(k * Math.PI) * 0.01, 0)); }));
    await tween(0.2, k => deck.forEach((m, i) => { const side = i % 2 ? 1 : -1; m.position.copy(ds).addScaledVector(along, side * 0.045 * (1 - k)).add(new V3(0, i * 0.0006, 0)); }), { ease: E.outBack });
  }
  await camP; deck.forEach(m => scene.remove(m));
  const stacks: THREE.Mesh[][] = [[], [], [], []];
  let seat = ((b.dealer + 1) % 4) as Seat;
  const flights: Promise<void>[] = [];
  for (let i = 0; i < 52; i++, seat = ((seat + 1) % 4) as Seat) {
    const st = seat, m = backMesh(); m.scale.setScalar(TS); m.position.copy(ds); m.quaternion.copy(quatTable(yaw0)); m.visible = false; scene.add(m);
    const k = stacks[st].length; stacks[st].push(m); const [sx, sz] = STACK[relOf(st)];
    const to = new V3(sx + rand(-0.004, 0.004), FELT_Y + 0.001 + k * 0.0005, sz + rand(-0.004, 0.004));
    const yaw = (isWE(relOf(st)) ? Math.PI / 2 : 0) + rand(-0.12, 0.12);
    flights.push(wait(i * 0.026).then(() => { m.visible = true; if (i % 2 === 0) Sound.slide(); return fly(m, to, quatTable(yaw), { dur: 0.3, arc: 0.05, ease: E.outCubic, rotEase: E.outCubic }); }));
  }
  await Promise.all(flights);
  const back = moveCam(ps.play, 1.2);
  const jobs: Promise<unknown>[] = [back];
  for (let st = 0; st < 4; st++) {
    const rel = relOf(st as Seat);
    if (rel === 0) jobs.push(pickUpHand(stacks[st], s.me?.hand ?? null));
    else jobs.push(pickUpPuppet(rel as Rel, stacks[st]));
  }
  await Promise.all(jobs);
  setCine(false);
}
async function pickUpHand(stack: THREE.Mesh[], cards: Card[] | null) {
  const top = stack[stack.length - 1], wp = top.getWorldPosition(new V3());
  if (!cards) { await vanish(stack); return; }
  stack.forEach(m => scene.remove(m));
  buildHand([]);
  const created = cards.map(c => {
    const m = makeCard(c); m.position.copy(wp); m.quaternion.copy(quatTable(0, true)); m.scale.setScalar(TS); scene.add(m); hand.group.attach(m);
    m.userData.front.castShadow = false; (m.children[1] as THREE.Mesh).castShadow = false; return m;
  });
  hand.cards = created; layoutHand(); Sound.fwip();
  await Promise.all(created.map((m, i) => {
    const h = m.userData.home!;
    return fly(m, new V3(h.x, h.y, h.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, h.rz)), { dur: 0.55, arc: 0.03, delay: 0.25 + i * 0.045, rotEase: E.outCubic, toScale: 1 });
  }));
}
async function pickUpPuppet(rel: Rel, stack: THREE.Mesh[]) {
  const p = puppets[rel];
  if (!p) { await vanish(stack); return; }
  const wp = p.fan.getWorldPosition(new V3());
  await Promise.all(stack.map((m, i) => {
    let from: THREE.Vector3 | undefined;
    return tween(0.42, k => { from ??= m.position.clone(); m.position.lerpVectors(from, wp, k); m.position.y += Math.sin(Math.PI * k) * 0.05; m.scale.setScalar(TS * (1 - 0.7 * k)); }, { delay: 0.15 + i * 0.008 });
  }));
  stack.forEach(m => scene.remove(m));
  setFan(p, 13, true);
}

function roleLine(s: Snapshot) {
  const b = s.board!, k = b.contract!, tg = targets(k.level), bidder = s.seats[k.bidder].name ?? 'The bidder';
  const role = s.me?.role;
  if (role === 'bidder') return { text: `Make ${tg.bid} tricks with your secret partner`, kind: 'bidder' as const };
  if (role === 'partner') return { text: `Psst, that’s you. Help ${bidder} make ${tg.bid}.`, kind: 'partner' as const };
  if (role === 'defender') return { text: `You’re defending. Take ${tg.def} tricks to stop it.`, kind: 'defender' as const };
  return { text: `${bidder} needs ${tg.bid} tricks`, kind: 'spectator' as const };
}

async function contractReveal(s: Snapshot) {
  const b = s.board!, k = b.contract!;
  setCine(true);
  const allBids = bidCards.flat(); bidCards.forEach(x => (x.length = 0));
  if (allBids.length) {
    Sound.swish();
    await Promise.all(allBids.map((m, i) => fly(m, new V3(0, FELT_Y + 0.003 + i * 0.0003, 0), quatTable(rand(-0.3, 0.3)), { dur: 0.35, arc: 0.03, delay: i * 0.02 })));
    vanish(allBids, 0.25);
  }
  const rl = roleLine(s);
  store.set({ cine: { kind: 'contract', level: k.level, strain: k.strain, bidder: nameOf(s, k.bidder), called: b.called!, role: rl.text, roleKind: rl.kind } });
  Sound.chord();
  const ps = poses();
  const brel = relOf(k.bidder);
  const focus = brel ? puppets[brel]!.anchor.getWorldPosition(new V3()) : new V3(0, 0.9, 0.3);
  const push = { pos: ps.play.pos.clone().lerp(focus, 0.22).add(new V3(0, 0.05, 0)), target: ps.play.target.clone().lerp(focus, 0.55), fov: ps.play.fov - 4 };
  const cam = moveCam(push, 2.6, E.inOutSine);
  if (brel && puppets[brel]) puppets[brel]!.nod = 1;
  await Promise.all([cam, wait(3.0)]);
  store.set({ cine: null });
  easel = makeEasel(k.bidder, b.called!);
  easel.scale.setScalar(0.01);
  const e = easel;
  tween(0.5, t => e.scale.setScalar(0.01 + t * 0.99), { ease: E.outBackBig });
  await moveCam(ps.play, 0.9);
  setCine(false);
}

/** Trick cards stand partway up toward your camera so they read face-on, not foreshortened flat on the felt.
 *  The angle comes from your camera (steeper on phones), the bottom edge rests on the felt, and the
 *  compass positions stay, so you can still see who played what. */
const TRICK_TILT = 0.75; // fraction of the way from lying flat to facing the camera square-on
/** Trick cards are drawn larger than other table cards, most on phones where the table is further away;
 *  their compass spots spread by the same factor so they don't overlap. */
const trickSize = () => (portrait() ? 1.45 : 1.12);
function trickPose(rel: number, i: number) {
  const k = trickSize(), scale = TS * k;
  const tx = TRICK[rel][0] * k, tz = TRICK[rel][1] * k;
  const cam = poses().play.pos;
  const elev = Math.atan2(cam.y - FELT_Y, cam.z - tz);          // how high the camera sits, seen from this card
  const tilt = TRICK_TILT * (Math.PI / 2 - elev);
  const lift = (CARD_H * scale / 2) * Math.sin(tilt);             // keep the bottom edge on the felt
  const pos = new V3(tx, FELT_Y + 0.0012 + i * 0.0005 + lift, tz);
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + tilt, 0, rand(-0.05, 0.05)));
  return { pos, quat, scale };
}

async function playCard(s: Snapshot, seat: Seat, card: Card, broke: boolean) {
  const rel = relOf(seat);
  let m: CardObj | null = null;
  if (rel === 0) m = takeFromHand(card);
  if (!m && exposed[seat].has(card)) { m = exposed[seat].get(card)!; exposed[seat].delete(card); relayoutExposed(seat); }
  if (!m) {
    const src = cardSource(seat);
    m = makeCard(card); m.position.copy(src.pos); m.quaternion.copy(src.quat); m.scale.setScalar(src.scale); scene.add(m);
    const p = rel ? puppets[rel] : null;
    if (p) { setFan(p, Math.max(0, p.fanCount - 1)); p.lean = 1; }
  }
  if (pendingPlay === card) pendingPlay = null;
  const tp = trickPose(rel, trickCards.length), to = tp.pos;
  trickCards.push({ seat, card, m });
  await fly(m, to, tp.quat, { dur: 0.42, arc: 0.07, toScale: tp.scale });
  Sound.thud(); puff(to);
  if (broke) { puff(to, P.mustard); Sound.click(); }
  void s;
}

async function resolveTrick(seat: Seat) {
  await wait(0.6);
  const cards = trickCards; trickCards = [];
  await Promise.all(cards.map(({ m }, i) => {
    const from = m.position.clone(), to = from.clone().multiplyScalar(0.4); to.y = FELT_Y + 0.0015 + i * 0.0005;
    return tween(0.22, k => m.position.lerpVectors(from, to, k), { ease: E.inOutCubic });
  }));
  Sound.swish();
  const k = piles[seat].length, { pos, yaw } = pileSpot(relOf(seat), k);
  await Promise.all(cards.map(({ m }, i) => fly(m, new V3(pos.x, FELT_Y + 0.001 + i * 0.0004 + k * 0.0004, pos.z), quatTable(yaw + rand(-0.05, 0.05), true), { dur: 0.45, arc: 0.05, delay: i * 0.03, rotEase: E.outCubic })));
  cards.forEach(({ m }) => disposeCard(m));
  placePile(seat, k);
  const p = relOf(seat) ? puppets[relOf(seat)] : null;
  if (p) p.nod = 1;
}

async function partnerReveal(s: Snapshot, bidder: Seat, partner: Seat, solo: boolean) {
  const b = s.board!;
  setCine(true);
  // glow on the called card wherever it is
  const tc = trickCards.find(t => t.card === b.called);
  const at = tc ? tc.m.position.clone() : EDGE[relOf(partner)].clone();
  glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT(), color: P.called, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.copy(at).add(new V3(0, 0.01, 0)); glow.scale.setScalar(0.3); scene.add(glow);
  const gl = glow;
  tween(0.5, k => (gl.material.opacity = k * 0.9));
  if (tc) tc.m.userData.glow = 1;
  const you = partner === s.mySeat;
  store.set({ cine: { kind: 'partner', name: nameOf(s, partner), animal: s.seats[partner].animal ?? 'fox', card: b.called!, solo, you, bidderName: nameOf(s, bidder) } });
  Sound.reveal();
  const ps = poses();
  const pa = EDGE[relOf(bidder)], pb = EDGE[relOf(partner)];
  const mid = pa.clone().lerp(pb, 0.5);
  const push = { pos: ps.play.pos.clone().lerp(mid, 0.2).add(new V3(0, 0.06, 0)), target: ps.play.target.clone().lerp(mid, 0.45), fov: ps.play.fov - 3 };
  const cam = moveCam(push, 1.6, E.inOutSine);
  if (!solo) {
    yarn = makeYarn(bidder, partner);
    const geo = yarn.geometry as THREE.TubeGeometry; const total = geo.index ? geo.index.count : 0;
    geo.setDrawRange(0, 0);
    tween(1.3, k => geo.setDrawRange(0, Math.floor(total * k)), { ease: E.inOutCubic, delay: 0.3 });
  }
  for (const seat of [bidder, partner]) { const r = relOf(seat); if (r && puppets[r]) puppets[r]!.nod = 1; }
  if (easel) { const fm = (easel.userData.card as CardObj).userData.front.material as THREE.MeshToonMaterial; tween(0.6, k => (fm.opacity = 0.85 + 0.15 * k)); (easel.userData.card as CardObj).userData.glow = 1; }
  updateSeats(s, false);
  await Promise.all([cam, wait(2.4)]);
  store.set({ cine: null });
  tween(0.5, k => (gl.material.opacity = 0.9 * (1 - k))).then(() => { scene.remove(gl); if (glow === gl) glow = null; });
  if (tc) tc.m.userData.glow = 0;
  await moveCam(ps.play, 0.8);
  setCine(false);
}

async function boardEnd(s: Snapshot, hands: Card[][]) {
  const b = s.board!, r = b.result!;
  // remaining cards go face-up
  const jobs: Promise<unknown>[] = [];
  hands.forEach((h, seat) => {
    if (!h.length || relOf(seat as Seat) === 0) return;
    jobs.push(wait(seat * 0.12).then(() => { Sound.fwip(); return addExposed(seat as Seat, h, true); }));
  });
  await Promise.all(jobs);
  const bidSide = new Set([r.contract.bidder, r.partner]);
  for (let seat = 0; seat < 4; seat++) {
    const rel = relOf(seat as Seat), p = rel ? puppets[rel] : null;
    if (!p) continue;
    const onBid = bidSide.has(seat as Seat);
    if (onBid === r.made) p.cheer = 1; else p.slump = 1.6;
  }
  const big = r.made && r.contract.level >= 6;
  const mine = s.mySeat !== null && bidSide.has(s.mySeat) === r.made;
  if (big || mine) { Sound.flourish(); store.set(st => ({ confetti: st.confetti + 1 })); }
  if (!r.made && r.defSideTricks - r.defTarget >= 3) {
    const p = relOf(r.contract.bidder) ? puppets[relOf(r.contract.bidder)] : null;
    if (p) p.shake = 1;
  }
  await wait(0.8);
}

function crownWinners(s: Snapshot, animate: boolean) {
  const ids = new Set(s.winners ?? []);
  const jobs: Promise<unknown>[] = [];
  for (let seat = 0; seat < 4; seat++) {
    const o = s.seats[seat];
    if (!o.id || !ids.has(o.id)) continue;
    const rel = relOf(seat as Seat), p = rel ? puppets[rel] : null;
    if (!p) continue;
    if (animate) jobs.push(crown(p)); else { p.crown.visible = true; p.crowned = 1; p.standTarget = 1; }
  }
  return Promise.all(jobs);
}

async function sessionEnd(s: Snapshot) {
  setCine(true);
  await wait(0.6);
  const ids = new Set(s.winners ?? []);
  const winnerRel = [1, 2, 3].find(rel => { const o = s.seats[seatOfRel(rel)]; return o.id && ids.has(o.id); });
  const ps = poses();
  if (winnerRel) {
    const f = puppets[winnerRel]!.anchor.getWorldPosition(new V3());
    await moveCam({ pos: ps.play.pos.clone().lerp(f, 0.3).add(new V3(0, 0.06, 0)), target: ps.play.target.clone().lerp(f, 0.65), fov: ps.play.fov - 6 }, 1.6, E.inOutSine);
  }
  Sound.flourish();
  await crownWinners(s, true);
  for (let rel = 1; rel <= 3; rel++) { const p = puppets[rel]; const o = s.seats[seatOfRel(rel)]; if (p && !(o.id && ids.has(o.id))) p.cheer = 1; }
  store.set(st => ({ crowning: true, confetti: st.confetti + 1 }));
  await wait(1.2);
  await moveCam(ps.play, 1.2);
  setCine(false);
}

/* ------------------------------------------------------------------ */
/* Event dispatch                                                       */
/* ------------------------------------------------------------------ */
async function handle(ev: ClientEvent, prev: Snapshot | null, next: Snapshot) {
  if (mode !== 'table') { await enterTable(); }
  const newView = (next.mySeat ?? 0) as Seat;
  if (newView !== viewSeat) { sync(next); return; }
  switch (ev.t) {
    case 'sync': sync(next); return;
    case 'room': case 'between': break;
    case 'sessionStart': {
      firstDeal = true;
      store.set({ crowning: false });
      for (const p of puppets) if (p) { p.crown.visible = false; p.crowned = 0; p.standTarget = 0; }
      break;
    }
    case 'emote': {
      const o = ev.seat !== null ? next.seats[ev.seat] : null;
      const animal = o?.animal ?? next.players.find(p => p.id === ev.playerId)?.animal;
      if (animal) Sound.voice(animal);
      const rel = ev.seat !== null ? relOf(ev.seat) : null;
      if (rel && puppets[rel]) puppets[rel]!.nod = 1;
      break;
    }
    case 'dealt': {
      store.set({ crowning: false, reviewOpen: false });
      await clearTableAnimated();
      for (const p of puppets) if (p) { p.crown.visible = false; p.standTarget = 0; }
      updateSeats(next, true);
      const first = firstDeal; firstDeal = false;
      setTime(next.light, first ? 1.5 : 3);
      await dealCinematic(next, first);
      break;
    }
    case 'washed': {
      setCine(true);
      const who = ev.seat;
      store.set({ cine: { kind: 'wash', name: nameOf(next, who), points: 0 } });
      Sound.sigh();
      const p = relOf(who) ? puppets[relOf(who)] : null;
      if (p) p.shake = 1;
      const jobs: Promise<unknown>[] = [];
      ev.hands.forEach((h, seat) => jobs.push(wait(seat * 0.1).then(() => addExposed(seat as Seat, h, true))));
      await Promise.all(jobs);
      await wait(2.0);
      store.set({ cine: null });
      await clearTableAnimated();
      setCine(false);
      break;
    }
    case 'allPassed': {
      store.set({ cine: { kind: 'allPassed' } });
      await wait(1.4);
      store.set({ cine: null });
      await clearTableAnimated();
      break;
    }
    case 'bid': {
      const k = bidCards[ev.seat].length, m = makeBidCard(ev.bid);
      const rel = relOf(ev.seat);
      const src = rel ? cardSource(ev.seat).pos : new V3(0, FELT_Y + 0.15, 0.5);
      m.position.copy(src); m.scale.setScalar(TS * 0.6); scene.add(m); bidCards[ev.seat].push(m);
      const p = rel ? puppets[rel] : null;
      if (p) p.lean = 1;
      await fly(m, bidSpot(ev.seat, k), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, rand(-0.06, 0.06))), { dur: 0.38, arc: 0.05, toScale: TS });
      Sound.bidTap();
      break;
    }
    case 'auctionEnd': await wait(0.25); break;
    case 'called': await contractReveal(next); break;
    case 'played': await playCard(next, ev.seat, ev.card, ev.broke); break;
    case 'trickWon': await resolveTrick(ev.seat); break;
    case 'partnerRevealed': await partnerReveal(next, ev.bidder, ev.partner, ev.solo); break;
    case 'claim': {
      if (relOf(ev.seat) !== 0) { Sound.fwip(); await addExposed(ev.seat, ev.hand, true); }
      break;
    }
    case 'claimResult': break;
    case 'callIt': {
      store.set({ cine: { kind: 'callIt', name: nameOf(next, ev.seat), correct: ev.correct } });
      await wait(1.6);
      store.set({ cine: null });
      break;
    }
    case 'boardEnd': await boardEnd(next, ev.hands); break;
    case 'sessionEnd': await sessionEnd(next); break;
  }
  updateSeats(next, ev.t === 'room' || ev.t === 'between');
  reconcileFans(next);
  reconcileHand(next);
  reconcileTable(next);
  applied = next;
  void prev;
}

/** Safety net: if the visible table ever disagrees with the snapshot, snap it into place. */
function reconcileTable(s: Snapshot) {
  const b = s.board;
  if (!b || s.phase === 'lobby' || (b.phase === 'done' && !b.result)) return;
  const trickOk = trickCards.length === b.trick.length && trickCards.every((t, i) => t.card === b.trick[i].card);
  const pilesOk = b.tricksWon.every((n, seat) => piles[seat].length === n);
  if (!trickOk || !pilesOk) {
    console.warn('reconciling table');
    trickCards.forEach(t => disposeCard(t.m)); trickCards = [];
    for (const p of b.trick) {
      const m = makeCard(p.card);
      const tp = trickPose(relOf(p.seat), trickCards.length); m.position.copy(tp.pos); m.quaternion.copy(tp.quat); m.scale.setScalar(tp.scale);
      scene.add(m); trickCards.push({ seat: p.seat, card: p.card, m });
    }
    piles.forEach((p, seat) => { p.forEach(o => o.parent?.remove(o)); p.length = 0; for (let k = 0; k < b.tricksWon[seat]; k++) placePile(seat as Seat, k); });
  }
}

/* ------------------------------------------------------------------ */
/* Modes                                                                */
/* ------------------------------------------------------------------ */
function buildDemo() {
  demoPuppets.forEach(disposePuppet);
  demoPuppets = [
    buildPuppet(1, 'badger', false, 'demo1'), buildPuppet(2, 'owl', false, 'demo2'), buildPuppet(3, 'fox', false, 'demo3'),
  ];
  demoPuppets.forEach(p => setFan(p, 13));
}
function toLanding() {
  flushTweens();
  setCine(false);
  clearTableNow();
  for (let r = 1; r <= 3; r++) { if (puppets[r]) disposePuppet(puppets[r]!); puppets[r] = null; }
  spectators.forEach(disposeSpectator); spectators = [];
  cups.forEach(c => c && (c.userData.liftTarget = 0));
  cushions.forEach(c => c?.color.set(P.sage));
  buildDemo();
  mode = 'landing';
  setTime(1, 2);
  applied = null;
}
function enterTableNow() {
  demoPuppets.forEach(disposePuppet); demoPuppets = [];
  mode = 'table';
  setCam(poses().play);
}
async function enterTable() {
  demoPuppets.forEach(disposePuppet); demoPuppets = [];
  mode = 'table';
  setCine(true);
  await moveCam(poses().play, 1.5, E.inOutCubic);
  setCine(false);
}

/* ------------------------------------------------------------------ */
/* Input                                                                */
/* ------------------------------------------------------------------ */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(-9, -9);
function pickHand() {
  if (!hand.cards.length) return -1;
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(hand.cards.map(m => m.userData.front), false);
  return hits.length ? hand.cards.indexOf(hits[0].object.userData.group) : -1;
}
/** Touch scrubbing: press on your hand and slide; the card under your finger pops up, enlarged and raised
 *  above your thumb. Letting go selects it (never plays it); tap it again to play. */
const scrub = { on: false, moved: false, x0: 0, y0: 0, id: -1 };
const SCRUB_SLOP = 8; // px before a press counts as a drag rather than a tap
/** While dragging, the enlarged card rises into the prompt's space; fade the prompt so it doesn't cover it. */
function setScrubbing(on: boolean) { document.body.classList.toggle('scrubbing', on); }
/** The card whose resting spot is nearest the finger, left to right. Uses positions, not hit tests,
 *  so the enlarged card can't stay stuck under the finger. */
const projP = new V3();
function pickHandByX(clientX: number) {
  let best = -1, bestD = Infinity;
  hand.cards.forEach((m, i) => {
    const h = m.userData.home; if (!h) return;
    projP.set(h.x, h.y, h.z); hand.group.localToWorld(projP); projP.project(camera);
    const d = Math.abs((projP.x * 0.5 + 0.5) * innerWidth - clientX);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
function illegalReason(card: Card): string | null {
  const s = store.get().snap; const b = s?.board; const me = s?.me;
  if (!b || !me || !me.legalPlays.length) return null;
  if (me.legalPlays.includes(card)) return null;
  if (b.trick.length) return `Must follow ${SUIT_SYMBOL[suitOf(b.trick[0].card)]}`;
  const trump = b.contract && b.contract.strain !== 'NT' ? b.contract.strain : null;
  if (trump && suitOf(card) === trump && !b.trumpsBroken) return 'Trumps aren’t broken yet';
  return 'You can’t play that now';
}
function canPlayNow() {
  const s = store.get();
  return !!s.snap?.me?.legalPlays.length && !s.busy && !cineActive && !pendingPlay;
}
function attachInput(canvas: HTMLCanvasElement) {
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || cineActive || mode !== 'table') return;
    pointerType = e.pointerType; ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (pickHand() < 0) return;
    Object.assign(scrub, { on: true, moved: false, x0: e.clientX, y0: e.clientY, id: e.pointerId });
    setScrubbing(false);
    try { canvas.setPointerCapture(e.pointerId); } catch { /* not supported */ }
  });
  canvas.addEventListener('pointercancel', e => { if (scrub.on && e.pointerId === scrub.id) { scrub.on = false; hoverIdx = -1; setScrubbing(false); } });
  canvas.addEventListener('pointermove', e => {
    pointerType = e.pointerType; ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    parallaxTarget.set(ndc.x, ndc.y);
    if (scrub.on && e.pointerId === scrub.id) {
      if (!scrub.moved && Math.hypot(e.clientX - scrub.x0, e.clientY - scrub.y0) > SCRUB_SLOP) { scrub.moved = true; setScrubbing(true); }
      if (scrub.moved) {
        const i = pickHandByX(e.clientX);
        if (i >= 0 && i !== hoverIdx) { hoverIdx = i; Sound.tap(); }
      }
      return;
    }
    if (pointerType === 'mouse') {
      hoverIdx = cineActive ? -1 : pickHand();
      canvas.style.cursor = hoverIdx >= 0 && hand.cards[hoverIdx]?.userData.legal ? 'pointer' : 'default';
    }
  });
  canvas.addEventListener('pointerleave', () => { if (pointerType === 'mouse') hoverIdx = -1; });
  window.addEventListener('pointerdown', () => { Sound.init(); if (cineActive) time.scale = 8; });
  canvas.addEventListener('pointerup', e => {
    if (scrub.on && e.pointerId === scrub.id) {
      scrub.on = false; setScrubbing(false);
      if (scrub.moved) {
        // a drag only chooses a card; tap it again to play. A card you can't play says why instead.
        const i = hoverIdx; hoverIdx = -1;
        const why = i >= 0 ? illegalReason(hand.cards[i].userData.card) : null;
        if (why) { hooks.onIllegal(why); selectedIdx = -1; }
        else if (i >= 0) selectedIdx = i;
        return;
      }
    }
    if (cineActive || mode !== 'table') return;
    pointerType = e.pointerType; ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    const idx = pickHand();
    if (idx < 0) { selectedIdx = -1; if (pointerType !== 'mouse') hoverIdx = -1; return; }
    const card = hand.cards[idx].userData.card;
    const why = illegalReason(card);
    if (why) { hooks.onIllegal(why); Sound.tap(); return; }
    if (!canPlayNow()) { selectedIdx = idx; return; }
    if (pointerType === 'mouse' || idx === selectedIdx) {
      pendingPlay = card; selectedIdx = -1;
      hooks.onPlay(card);
      setTimeout(() => { if (pendingPlay === card) pendingPlay = null; }, 4000);
    } else { selectedIdx = hoverIdx = idx; Sound.tap(); }
  });
}
/** Keyboard / automation: play a card by id (same checks as a click). */
function playById(card: Card) {
  if (!canPlayNow() || illegalReason(card)) return false;
  pendingPlay = card; hooks.onPlay(card);
  return true;
}

/* ------------------------------------------------------------------ */
/* Frame loop                                                           */
/* ------------------------------------------------------------------ */
const projV = new V3();
function anchorScreen(rel: number, low = false): { x: number; y: number } | null {
  const p = puppets[rel] ?? (mode === 'landing' ? demoPuppets[rel - 1] : null);
  if (!p) return null;
  (low ? p.anchorLow : p.anchor).getWorldPosition(projV); projV.project(camera);
  return { x: (projV.x * 0.5 + 0.5) * innerWidth, y: (-projV.y * 0.5 + 0.5) * innerHeight };
}
function updateTurn(t: number, dt: number) {
  const s = store.get().snap;
  const b = s?.board;
  const busy = store.get().busy;
  const turnSeat = b && !cineActive && mode === 'table' && s!.phase === 'playing' && b.turn !== null && !(busy && false) ? b.turn : null;
  const key = `${b?.number}|${turnSeat}|${b?.auction.length}|${b?.trick.length}`;
  if (key !== lastTurnKey) { lastTurnKey = key; turnSince = t; }
  for (let rel = 1; rel <= 3; rel++) {
    const p = puppets[rel]; if (!p) continue;
    p.thinking = turnSeat !== null && relOf(turnSeat) === rel && t - turnSince > 0.8;
  }
  if (turnSeat !== null) {
    const [x, z, r] = POOL[relOf(turnSeat)];
    turnPool.position.x = damp(turnPool.position.x, x, 7, dt); turnPool.position.z = damp(turnPool.position.z, z, 7, dt); turnPool.rotation.z = r;
  }
  const mat = turnPool.material as THREE.MeshBasicMaterial;
  mat.opacity = damp(mat.opacity, turnSeat !== null ? 0.42 + Math.sin(t * 2.2) * 0.08 : 0, 5, dt);
}
const clock = new THREE.Clock(); let elapsed = 0;
const FRAME_MS = MAX_FPS ? 1000 / MAX_FPS : 0;
let lastFrame = -Infinity;
function frame(now = performance.now()) {
  if (FRAME_MS) {
    // skip display frames until a 60 fps slot is due; 2ms slack absorbs vsync jitter
    const gap = now - lastFrame;
    if (gap < FRAME_MS - 2) { requestAnimationFrame(frame); return; }
    lastFrame = gap < FRAME_MS * 2 ? lastFrame + FRAME_MS : now;
  }
  const rdt = Math.min(clock.getDelta(), 0.05); elapsed += rdt;
  updateTweens(rdt * time.scale * time.speedup * time.base);
  updateCamera(elapsed, rdt);
  refreshLegal();
  updateHand(rdt);
  updateCardMats(elapsed);
  updateRoom(elapsed, rdt);
  for (const p of puppets) if (p) updatePuppet(p, elapsed, rdt);
  for (const p of demoPuppets) { p.thinking = Math.sin(elapsed * 0.3 + p.rel * 2) > 0.7; updatePuppet(p, elapsed, rdt); }
  spectators.forEach((sp, i) => updateSpectator(sp, elapsed, SPECTATOR_SPOTS[i]));
  updateTurn(elapsed, rdt);
  if (glow) glow.scale.setScalar(0.3 + Math.sin(elapsed * 4) * 0.03);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
function onResize() {
  renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight;
  if (!cineActive && mode === 'table') setCam(poses().play);
  camera.fov = camState.fov; camera.updateProjectionMatrix(); layoutHandGroup(); layoutHand();
}

function init(canvas: HTMLCanvasElement) {
  initRenderer(canvas);
  initCardMats();
  buildRoom();
  setTimeNow(1);
  buildDemo();
  mode = 'landing';
  const a = Math.sin(0) * 0.75 + 0.15;
  setCam({ pos: new V3(Math.sin(a) * 2.05, 1.72, -0.25 + Math.cos(a) * 2.05), target: new V3(0, 0.86, -0.25), fov: portrait() ? 62 : 48 });
  camera.fov = camState.fov; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); layoutHandGroup();
  attachInput(canvas);
  addEventListener('resize', onResize);
  frame();
  void BACK_MAT; void rankOf; void cardLabel;
}

export const director = {
  init, sync, handle, toLanding, anchorScreen, playById,
  get cine() { return cineActive; },
  get mode() { return mode; },
  relOf: (seat: number) => relOf(seat as Seat),
  seatOfRel,
  get applied() { return applied; },
};
