/** The living room, the card table, lights and the session clock (DESIGN.md §3.2–§3.3, §7.4). */
import * as THREE from 'three';
import { makeCanvas, sr, strokes } from './art';
import { FELT_Y, RAMP_SOFT, SOFT, V3, camera, light, mesh, rbox, renderer, scene, selfMats, texFrom, toon } from './core';
import { E, P, hexA, rand, shade, tween, wait } from './util';
import { Sound } from '../sound';

/* ------------------------------------------------------------------ */
/* Lights                                                               */
/* ------------------------------------------------------------------ */
export const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.5);
export const sun = new THREE.DirectionalLight(0xffffff, 2.5);
export const LAMP_POS = new V3(-1.22, 1.42, -1.05);
const lampLight = new THREE.PointLight(0xffb866, 0, 0, 2);
const tableFill = new THREE.PointLight(0xffc98b, 0, 0, 2);

let skyMat: THREE.ShaderMaterial, beamMat: THREE.ShaderMaterial, beamGeo: THREE.BufferGeometry, motes: THREE.Points;
const moteBase: { u: number; v: number; t: number; ph: number }[] = [];
let lampShadeMat: THREE.MeshToonMaterial, lampGlow: THREE.Sprite;
let cat: THREE.Group;
const curtains: THREE.Mesh[] = [];
let recordDisc: THREE.Mesh;
const steamSprites: { s: THREE.Sprite; phase: number }[] = [];
export let turnPool: THREE.Mesh;
/** Teacups by relative seat (0 = viewer/South, 1 = West, 2 = North, 3 = East). */
export const cups: THREE.Group[] = [];
/** Chair cushion materials by relative seat 1..3 (index 0 unused). */
export const cushions: (THREE.MeshToonMaterial | null)[] = [null, null, null, null];
/** Spots on the armchair where spectators sit. */
export const SPECTATOR_SPOTS = [new V3(1.3, 0.86, -0.68), new V3(1.58, 0.95, -0.42), new V3(1.05, 0.95, -0.98)];

/* ------------------------------------------------------------------ */
/* Painted textures                                                     */
/* ------------------------------------------------------------------ */
function floorTexture() {
  const [c, g] = makeCanvas(1024, 1024); const n = 8, h = 1024 / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = shade(P.floorHoney, sr(-0.07, 0.05)); g.fillRect(0, i * h, 1024, h);
    strokes(g, 1024, h, [shade(P.floorHoney, 0.1), shade(P.floorHoney, -0.12)], 90, 160, 5, 0.22, 0);
    g.save(); g.translate(0, i * h); strokes(g, 1024, h, [shade(P.floorHoney, -0.15)], 40, 220, 2, 0.25, 0); g.restore();
    g.fillStyle = 'rgba(59,47,47,.55)'; g.fillRect(0, i * h, 1024, 4);
    const j = sr(100, 900); g.fillRect(j, i * h, 4, h); if (sr(0, 1) > 0.5) g.fillRect((j + 512) % 1024, i * h, 4, h);
  }
  return texFrom(c, { repeat: [2.4, 2.4] });
}
function wallTexture() {
  const [c, g] = makeCanvas(512, 512); g.fillStyle = P.wallCream; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 64) { g.fillStyle = 'rgba(184,159,134,.12)'; g.fillRect(x, 0, 30, 512); }
  for (let y = 24; y < 512; y += 64) for (let x = 47; x < 512; x += 64) {
    g.save(); g.translate(x, y + ((x / 64) % 2) * 32); g.fillStyle = hexA(P.sage, 0.32);
    g.beginPath(); g.ellipse(-4, 0, 3, 7, -0.6, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(4, 0, 3, 7, 0.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = hexA(P.terracotta, 0.3); g.beginPath(); g.arc(0, -8, 3, 0, Math.PI * 2); g.fill(); g.restore();
  }
  strokes(g, 512, 512, [shade(P.wallCream, 0.12), shade(P.wallCream, -0.08)], 260, 50, 10, 0.14);
  return texFrom(c, { repeat: [3, 1.6] });
}
function feltTexture() {
  const [c, g] = makeCanvas(512, 512); g.fillStyle = P.felt; g.fillRect(0, 0, 512, 512);
  strokes(g, 512, 512, [shade(P.felt, 0.1), shade(P.felt, -0.1)], 1400, 9, 1.4, 0.35);
  strokes(g, 512, 512, [shade(P.felt, 0.06), P.feltDeep], 90, 120, 26, 0.08);
  const vg = g.createRadialGradient(256, 256, 120, 256, 256, 380); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, hexA(P.feltDeep, 0.6));
  g.fillStyle = vg; g.fillRect(0, 0, 512, 512);
  return texFrom(c);
}
function rugTexture() {
  const [c, g] = makeCanvas(1024, 840); g.fillStyle = P.rug; g.fillRect(0, 0, 1024, 840);
  strokes(g, 1024, 840, [shade(P.rug, 0.1), shade(P.rug, -0.12)], 700, 30, 6, 0.25);
  g.strokeStyle = P.paperShade; g.lineWidth = 16; g.strokeRect(46, 46, 932, 748);
  g.strokeStyle = P.mustard; g.lineWidth = 6; g.strokeRect(84, 84, 856, 672);
  g.fillStyle = P.mustard;
  for (let x = 120; x < 920; x += 52) for (const y of [65, 775]) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-7, -7, 14, 14); g.restore(); }
  for (let y = 120; y < 740; y += 52) for (const x of [65, 959]) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-7, -7, 14, 14); g.restore(); }
  const rings: [number, string][] = [[300, P.paperShade], [250, P.sage], [190, P.mustard], [120, P.feltDeep], [60, P.paperShade]];
  for (const [r, col] of rings) { g.fillStyle = col; g.beginPath(); g.moveTo(512, 420 - r * 0.8); g.lineTo(512 + r, 420); g.lineTo(512, 420 + r * 0.8); g.lineTo(512 - r, 420); g.closePath(); g.fill(); }
  strokes(g, 1024, 840, ['rgba(59,47,47,.6)'], 300, 14, 2, 0.12);
  return texFrom(c);
}
function curtainTexture() {
  const [c, g] = makeCanvas(256, 512); const grd = g.createLinearGradient(0, 0, 256, 0);
  for (let i = 0; i <= 6; i++) grd.addColorStop(i / 6, i % 2 ? shade(P.mustard, -0.18) : shade(P.mustard, 0.08));
  g.fillStyle = grd; g.fillRect(0, 0, 256, 512);
  g.fillStyle = hexA(P.paper, 0.55); for (let y = 20; y < 512; y += 44) for (let x = 18 + ((y / 44) % 2) * 22; x < 256; x += 44) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  strokes(g, 256, 512, [shade(P.mustard, 0.15), shade(P.mustard, -0.2)], 140, 80, 5, 0.18, Math.PI / 2);
  return texFrom(c);
}
function paintingTexture() {
  const [c, g] = makeCanvas(320, 240); const sky = g.createLinearGradient(0, 0, 0, 240); sky.addColorStop(0, '#9DB8D6'); sky.addColorStop(1, '#F6E2BE');
  g.fillStyle = sky; g.fillRect(0, 0, 320, 240);
  g.fillStyle = '#F7D77E'; g.beginPath(); g.arc(230, 80, 26, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#8AA899'; g.beginPath(); g.moveTo(0, 170); g.quadraticCurveTo(90, 110, 180, 160); g.quadraticCurveTo(250, 130, 320, 150); g.lineTo(320, 240); g.lineTo(0, 240); g.fill();
  g.fillStyle = '#5F7F52'; g.beginPath(); g.moveTo(0, 200); g.quadraticCurveTo(120, 160, 320, 205); g.lineTo(320, 240); g.lineTo(0, 240); g.fill();
  g.fillStyle = P.terracotta; g.fillRect(70, 176, 26, 20); g.beginPath(); g.moveTo(66, 178); g.lineTo(83, 162); g.lineTo(100, 178); g.fill();
  strokes(g, 320, 240, ['rgba(255,255,255,.4)', 'rgba(59,47,47,.3)'], 260, 18, 4, 0.2);
  return texFrom(c);
}
function clockTexture() {
  const [c, g] = makeCanvas(256, 256); g.fillStyle = P.paper; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
  g.strokeStyle = P.ink; g.lineCap = 'round';
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.lineWidth = i % 3 ? 4 : 8; g.beginPath(); g.moveTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); g.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108); g.stroke(); }
  g.fillStyle = P.terracotta; g.beginPath(); g.arc(128, 128, 9, 0, Math.PI * 2); g.fill();
  return texFrom(c);
}
let clockHands: { h: THREE.Mesh; m: THREE.Mesh } | null = null;

/* ------------------------------------------------------------------ */
/* Build                                                                */
/* ------------------------------------------------------------------ */
export function buildRoom() {
  scene.add(hemi);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -2.8, right: 2.8, top: 2.8, bottom: -2.8, near: 0.5, far: 12 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  sun.target.position.set(0, 0.74, 0); scene.add(sun, sun.target);
  lampLight.position.copy(LAMP_POS); scene.add(lampLight);
  tableFill.position.set(-0.4, 1.9, 0.2); scene.add(tableFill);

  const W_Z = -1.5, T = 0.12, X0 = -1.9, X1 = 1.9, H = 2.7, WX = 0.75, WY0 = 0.95, WY1 = 2.05;
  mesh(new THREE.PlaneGeometry(4.6, 4.8), toon('#ffffff', { map: floorTexture() }), { pos: [0, 0, 0.35], rot: [-Math.PI / 2, 0, 0], cast: false, ol: 0 });
  const wallMat = toon('#ffffff', { map: wallTexture() });
  const wallBox = (x0: number, x1: number, y0: number, y1: number) => mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, T), wallMat, { pos: [(x0 + x1) / 2, (y0 + y1) / 2, W_Z - T / 2], ol: 0 });
  wallBox(X0 - T, -WX, 0, H); wallBox(WX, X1 + T, 0, H); wallBox(-WX, WX, 0, WY0); wallBox(-WX, WX, WY1, H);
  mesh(new THREE.BoxGeometry(T, H, 3.6), wallMat, { pos: [X0 - T / 2, H / 2, 0.3], ol: 0 });
  mesh(new THREE.BoxGeometry(T, H, 3.6), wallMat, { pos: [X1 + T / 2, H / 2, 0.3], ol: 0 });
  const trim = toon(shade(P.walnut, 0.15));
  mesh(new THREE.BoxGeometry(3.8, 0.1, 0.03), trim, { pos: [0, 0.05, W_Z + 0.015], ol: 0.004 });
  mesh(new THREE.BoxGeometry(0.03, 0.1, 3.4), trim, { pos: [X0 + 0.015, 0.05, 0.2], ol: 0.004 });
  mesh(new THREE.BoxGeometry(0.03, 0.1, 3.4), trim, { pos: [X1 - 0.015, 0.05, 0.2], ol: 0.004 });
  const frame = toon(P.paper);
  mesh(new THREE.BoxGeometry(1.78, 0.05, 0.28), frame, { pos: [0, WY0 - 0.01, W_Z + 0.06] });
  mesh(new THREE.BoxGeometry(0.07, WY1 - WY0, 0.16), frame, { pos: [-WX + 0.02, (WY0 + WY1) / 2, W_Z - 0.02] });
  mesh(new THREE.BoxGeometry(0.07, WY1 - WY0, 0.16), frame, { pos: [WX - 0.02, (WY0 + WY1) / 2, W_Z - 0.02] });
  mesh(new THREE.BoxGeometry(1.64, 0.07, 0.16), frame, { pos: [0, WY1 - 0.01, W_Z - 0.02] });
  mesh(new THREE.BoxGeometry(0.035, WY1 - WY0, 0.05), frame, { pos: [0, (WY0 + WY1) / 2, W_Z - 0.04], ol: 0.003 });
  for (const x of [-0.37, 0.37]) mesh(new THREE.BoxGeometry(0.025, WY1 - WY0, 0.04), frame, { pos: [x, (WY0 + WY1) / 2, W_Z - 0.04], ol: 0.003 });
  mesh(new THREE.BoxGeometry(1.5, 0.03, 0.05), frame, { pos: [0, 1.56, W_Z - 0.04], ol: 0.003 });

  skyMat = new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, discPos: { value: new THREE.Vector2() }, discColor: { value: new THREE.Color() }, discSize: { value: 0.05 }, stars: { value: 0 }, hill1: { value: new THREE.Color() }, hill2: { value: new THREE.Color() }, time: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 top, bot, discColor, hill1, hill2; uniform vec2 discPos; uniform float discSize, stars, time; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 uv = vUv; vec3 c = mix(bot, top, smoothstep(0.1, 0.95, uv.y));
        float d = length((uv - discPos) * vec2(1.5, 1.0));
        c += discColor * 0.35 * smoothstep(discSize * 5.0, 0.0, d) * step(0.001, discSize);
        c = mix(c, discColor, smoothstep(discSize, discSize * 0.82, d));
        vec2 gs = uv * vec2(90.0, 56.0); vec2 cell = floor(gs); float h = hash(cell);
        vec2 off = vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5; float sd = length(fract(gs) - 0.5 - off * 0.5);
        float star = step(0.955, h) * smoothstep(0.16, 0.04, sd) * (0.55 + 0.45 * sin(time * 1.7 + h * 60.0));
        c += stars * star * vec3(1.0, 0.95, 0.82);
        float cl = smoothstep(0.55, 0.85, sin(uv.x * 7.0 + uv.y * 4.0 + time * 0.02) * 0.5 + 0.5) * smoothstep(0.55, 0.65, uv.y) * smoothstep(0.82, 0.72, uv.y);
        c = mix(c, mix(c, vec3(1.0, 0.96, 0.9), 0.6), cl * (1.0 - stars));
        float hA = 0.30 + 0.05 * sin(uv.x * 6.0 + 1.3) + 0.025 * sin(uv.x * 15.0 + 0.4);
        float hB = 0.21 + 0.04 * sin(uv.x * 4.0 + 3.1) + 0.02 * sin(uv.x * 21.0);
        c = mix(c, hill1, smoothstep(hA + 0.004, hA - 0.004, uv.y));
        c = mix(c, hill2, smoothstep(hB + 0.004, hB - 0.004, uv.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  mesh(new THREE.PlaneGeometry(2.6, 1.6), skyMat, { pos: [0, 1.5, -1.78], cast: false, recv: false, ol: 0 });

  const curtainMat = toon('#ffffff', { map: curtainTexture() });
  for (const sx of [-1, 1]) { const c = mesh(rbox(0.34, 1.42, 0.05, 0.02), curtainMat, { pos: [sx * 0.93, 1.48, W_Z + 0.1], ol: 0.005 }); c.userData.sx = sx; curtains.push(c); }
  const brass = toon(P.brass);
  mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.4, 10), brass, { pos: [0, 2.2, W_Z + 0.1], rot: [0, 0, Math.PI / 2], ol: 0.004 });
  for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(0.03, 12, 10), brass, { pos: [sx * 1.21, 2.2, W_Z + 0.1], ol: 0.004 });
  const pot = toon(P.terracotta), leafA = toon(P.leaf), leafB = toon(shade(P.leaf, 0.2));
  mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.12, 16), pot, { pos: [-0.48, 1.0, W_Z + 0.07] });
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; mesh(new THREE.SphereGeometry(0.05, 10, 8), i % 2 ? leafA : leafB, { pos: [-0.48 + Math.cos(a) * 0.05, 1.1 + sr(0, 0.08), W_Z + 0.07 + Math.sin(a) * 0.04], scale: [0.7, 1.6, 0.7], rot: [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4], ol: 0.004 }); }
  mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.07, 14), toon(P.paperShade), { pos: [-0.2, 0.98, W_Z + 0.08] });
  for (let i = 0; i < 4; i++) mesh(new THREE.SphereGeometry(0.025, 8, 6), leafB, { pos: [-0.2 + sr(-0.025, 0.025), 1.03, W_Z + 0.08 + sr(-0.02, 0.02)], scale: [1, 0.7, 1], ol: 0.003 });

  // the cat on the sill
  cat = new THREE.Group(); cat.position.set(0.4, 0.97, W_Z + 0.08); cat.rotation.y = -0.25; scene.add(cat);
  const catMat = toon(P.ginger), catBody = mesh(new THREE.SphereGeometry(0.1, 20, 14), catMat, { pos: [0, 0.055, 0], scale: [1.45, 0.62, 0.9], parent: cat, ol: 0.006 });
  cat.userData.body = catBody;
  const catHead = new THREE.Group(); catHead.position.set(-0.13, 0.06, 0.04); cat.add(catHead); cat.userData.head = catHead;
  mesh(new THREE.SphereGeometry(0.058, 16, 12), catMat, { scale: [1, 0.88, 0.95], parent: catHead, ol: 0.005 });
  for (const sx of [-1, 1]) mesh(new THREE.ConeGeometry(0.022, 0.045, 4), catMat, { pos: [sx * 0.03, 0.05, 0], rot: [0, 0, -sx * 0.3], parent: catHead, ol: 0.003 });
  cat.userData.tail = mesh(new THREE.TorusGeometry(0.12, 0.018, 8, 22, Math.PI * 0.9), catMat, { pos: [0.02, 0.02, 0.03], rot: [Math.PI / 2, 0, 0.3], parent: cat, ol: 0.004 });

  // wall clock (real time!) + painting
  const clock = new THREE.Group(); clock.position.set(-1.3, 1.85, W_Z + 0.03); scene.add(clock);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 32), toon(P.walnut), { rot: [Math.PI / 2, 0, 0], parent: clock, ol: 0.005 });
  mesh(new THREE.CircleGeometry(0.125, 32), new THREE.MeshToonMaterial({ map: clockTexture(), gradientMap: RAMP_SOFT }), { pos: [0, 0, 0.021], parent: clock, cast: false, ol: 0 });
  const handMat = new THREE.MeshBasicMaterial({ color: P.ink });
  const hg = new THREE.PlaneGeometry(0.012, 0.06); hg.translate(0, 0.03, 0);
  const mg = new THREE.PlaneGeometry(0.008, 0.095); mg.translate(0, 0.047, 0);
  clockHands = { h: mesh(hg, handMat, { pos: [0, 0, 0.023], parent: clock, cast: false, ol: 0 }), m: mesh(mg, handMat, { pos: [0, 0, 0.024], parent: clock, cast: false, ol: 0 }) };
  mesh(new THREE.BoxGeometry(0.56, 0.44, 0.04), toon(P.mustard), { pos: [1.32, 1.62, W_Z + 0.02] });
  mesh(new THREE.PlaneGeometry(0.48, 0.36), new THREE.MeshToonMaterial({ map: paintingTexture(), gradientMap: RAMP_SOFT }), { pos: [1.32, 1.62, W_Z + 0.041], cast: false, ol: 0 });

  // bookshelf (left wall) + record player
  const shelf = new THREE.Group(); shelf.position.set(X0 + 0.17, 0, -0.75); shelf.rotation.y = Math.PI / 2; scene.add(shelf);
  const wood = toon(P.walnut);
  mesh(new THREE.BoxGeometry(1.0, 1.66, 0.02), toon(shade(P.walnut, -0.2)), { pos: [0, 0.83, -0.15], parent: shelf, ol: 0 });
  for (const x of [-0.5, 0.5]) mesh(new THREE.BoxGeometry(0.04, 1.7, 0.32), wood, { pos: [x, 0.85, 0], parent: shelf });
  const bookCols = [P.terracotta, P.mustard, P.sage, P.teamUs, P.inkSoft, P.paperShade, P.leaf, P.rug, '#9C7A5A'];
  const bookMats = bookCols.map(c => toon(c));
  for (const y of [0.04, 0.44, 0.84, 1.24, 1.68]) {
    mesh(new THREE.BoxGeometry(1.0, 0.03, 0.32), wood, { pos: [0, y, 0], parent: shelf });
    if (y > 1.6) continue;
    let x = -0.47;
    while (x < 0.44) {
      const w = sr(0.025, 0.05), h = sr(0.22, 0.33), lean = sr(0, 1) > 0.9 ? 0.25 : 0;
      if (sr(0, 1) > 0.88) { x += 0.06; continue; }
      mesh(new THREE.BoxGeometry(w, h, 0.22), bookMats[(sr(0, 1) * bookMats.length) | 0], { pos: [x + w / 2 + (lean ? 0.04 : 0), y + 0.015 + h / 2 - (lean ? 0.015 : 0), 0.02], rot: [0, 0, -lean], parent: shelf, ol: 0.003 });
      x += w + 0.004 + (lean ? 0.06 : 0);
    }
  }
  mesh(new THREE.BoxGeometry(0.4, 0.08, 0.32), toon(P.terracotta), { pos: [0.15, 1.74, 0], parent: shelf });
  recordDisc = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.01, 28), toon(P.ink), { pos: [0.13, 1.785, 0], parent: shelf, ol: 0 });
  mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 16), toon(P.mustard), { pos: [0, 0.002, 0], parent: recordDisc, ol: 0 });
  mesh(new THREE.BoxGeometry(0.012, 0.012, 0.2), toon(P.brass), { pos: [0.32, 1.8, 0.03], rot: [0, 0.4, 0], parent: shelf, ol: 0.002 });
  mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.1, 14), pot, { pos: [-0.3, 1.74, 0], parent: shelf });
  for (let i = 0; i < 6; i++) mesh(new THREE.SphereGeometry(0.04, 8, 6), i % 2 ? leafA : leafB, { pos: [-0.3 + sr(-0.06, 0.06), 1.81 - i * 0.05, sr(0, 0.1)], scale: [0.8, 1.3, 0.8], parent: shelf, ol: 0.003 });

  // floor lamp
  mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.03, 24), toon(P.ink), { pos: [LAMP_POS.x, 0.015, LAMP_POS.z] });
  mesh(new THREE.CylinderGeometry(0.013, 0.013, 1.36, 10), brass, { pos: [LAMP_POS.x, 0.7, LAMP_POS.z], ol: 0.004 });
  lampShadeMat = new THREE.MeshToonMaterial({ color: P.mustard, gradientMap: RAMP_SOFT, emissive: new THREE.Color('#FFB866'), emissiveIntensity: 0.1, side: THREE.DoubleSide });
  mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.27, 28, 1, true), lampShadeMat, { pos: [LAMP_POS.x, LAMP_POS.y + 0.04, LAMP_POS.z], ol: 0.006 });
  lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT(), color: '#FFC46B', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  lampGlow.position.copy(LAMP_POS).add(new V3(0, -0.04, 0)); lampGlow.scale.setScalar(1.1); scene.add(lampGlow);

  // armchair (spectators sit here) + side table with teapot
  const chair = new THREE.Group(); chair.position.set(1.35, 0, -0.75); chair.rotation.y = -0.75; scene.add(chair);
  const uph = toon(P.terracotta);
  mesh(rbox(0.78, 0.2, 0.72, 0.06), uph, { pos: [0, 0.38, 0], parent: chair });
  mesh(rbox(0.78, 0.66, 0.2, 0.08), uph, { pos: [0, 0.78, -0.3], parent: chair });
  for (const sx of [-1, 1]) mesh(rbox(0.17, 0.38, 0.72, 0.07), uph, { pos: [sx * 0.38, 0.55, 0], parent: chair });
  mesh(rbox(0.48, 0.13, 0.44, 0.05), toon(P.mustard), { pos: [0, 0.53, 0.02], parent: chair });
  mesh(rbox(0.05, 0.55, 0.5, 0.02), toon(P.sage), { pos: [0.47, 0.6, 0.02], rot: [0, 0, 0.05], parent: chair });
  for (const [x, z] of [[-0.32, -0.3], [0.32, -0.3], [-0.32, 0.3], [0.32, 0.3]]) mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.28, 8), wood, { pos: [x, 0.14, z], parent: chair, ol: 0.003 });
  const st = new THREE.Group(); st.position.set(1.62, 0, -0.05); scene.add(st);
  mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 28), wood, { pos: [0, 0.58, 0], parent: st });
  mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.58, 10), wood, { pos: [0, 0.29, 0], parent: st, ol: 0.003 });
  mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.02, 20), wood, { pos: [0, 0.01, 0], parent: st, ol: 0.003 });
  const teapot = toon(P.teamUs);
  mesh(new THREE.SphereGeometry(0.075, 20, 14), teapot, { pos: [0, 0.655, 0], scale: [1, 0.82, 1], parent: st });
  mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.09, 8), teapot, { pos: [-0.09, 0.67, 0], rot: [0, 0, 0.9], parent: st, ol: 0.003 });
  mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 14), teapot, { pos: [0.08, 0.665, 0], parent: st, ol: 0.003 });
  mesh(new THREE.SphereGeometry(0.025, 10, 8), toon(P.paperShade), { pos: [0, 0.72, 0], parent: st, ol: 0.003 });

  buildTable();
  buildBeam();
}

function cup(x: number, z: number, rot: number) {
  const g = new THREE.Group(); g.position.set(x, 0.74, z); g.rotation.y = rot; scene.add(g);
  const porc = toon(P.paper);
  mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.008, 24), porc, { pos: [0, 0.004, 0], parent: g, ol: 0.003 });
  const body = new THREE.Group(); g.add(body); g.userData.body = body;
  mesh(new THREE.CylinderGeometry(0.033, 0.024, 0.046, 20), porc, { pos: [0, 0.031, 0], parent: body, ol: 0.003 });
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.002, 20), toon('#8B5A3C'), { pos: [0, 0.051, 0], parent: body, ol: 0 });
  mesh(new THREE.TorusGeometry(0.013, 0.004, 6, 12), porc, { pos: [0.037, 0.032, 0], parent: body, ol: 0.002 });
  mesh(new THREE.TorusGeometry(0.0335, 0.0025, 6, 24), toon(P.terracotta), { pos: [0, 0.045, 0], rot: [Math.PI / 2, 0, 0], parent: body, ol: 0 });
  for (let i = 0; i < 2; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT(), color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
    s.position.set(0, 0.07, 0); s.scale.setScalar(0.04); body.add(s); steamSprites.push({ s, phase: Math.random() * 3 + i * 1.5 });
  }
  g.userData.lift = 0; g.userData.liftTarget = 0;
  return g;
}

function buildTable() {
  const wood = toon(P.walnut);
  mesh(rbox(0.98, 0.05, 0.98, 0.022), wood, { pos: [0, 0.715, 0] });
  mesh(new THREE.PlaneGeometry(0.86, 0.86), new THREE.MeshToonMaterial({ map: feltTexture(), gradientMap: RAMP_SOFT }), { pos: [0, FELT_Y, 0], rot: [-Math.PI / 2, 0, 0], cast: false, ol: 0 });
  mesh(new THREE.BoxGeometry(0.9, 0.07, 0.9), wood, { pos: [0, 0.655, 0] });
  for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.64, 10), wood, { pos: [x, 0.32, z], ol: 0.004 });
  mesh(new THREE.PlaneGeometry(2.4, 1.97), toon('#ffffff', { map: rugTexture() }), { pos: [0, 0.003, -0.05], rot: [-Math.PI / 2, 0, 0], cast: false, ol: 0 });
  // turn-light pool
  const [pc, pg] = makeCanvas(256, 256); const gr = pg.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,214,140,.9)'); gr.addColorStop(0.5, 'rgba(255,196,107,.35)'); gr.addColorStop(1, 'rgba(255,196,107,0)'); pg.fillStyle = gr; pg.fillRect(0, 0, 256, 256);
  turnPool = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.3), new THREE.MeshBasicMaterial({ map: texFrom(pc), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  turnPool.rotation.x = -Math.PI / 2; turnPool.position.set(0, FELT_Y + 0.0006, 0.3); scene.add(turnPool);
  // a teacup for each seat, at that player's right hand
  cups[0] = cup(0.36, 0.36, 0.4); cups[1] = cup(-0.36, 0.35, 3); cups[2] = cup(-0.37, -0.36, 2); cups[3] = cup(0.37, -0.34, 1);
  // chairs for the three visible seats (West, North, East)
  const chairMat = toon(shade(P.walnut, 0.05));
  const spots: [number, number, number, number][] = [[1, -0.8, 0.03, Math.PI / 2], [2, 0, -0.82, 0], [3, 0.8, 0.03, -Math.PI / 2]];
  for (const [rel, x, z, ry] of spots) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    mesh(rbox(0.46, 0.05, 0.44, 0.015), chairMat, { pos: [0, 0.46, 0], parent: g });
    mesh(rbox(0.46, 0.5, 0.04, 0.015), chairMat, { pos: [0, 0.74, -0.2], parent: g });
    const cm = toon(P.sage);
    cushions[rel] = cm;
    mesh(rbox(0.36, 0.14, 0.05, 0.03), cm, { pos: [0, 0.86, -0.17], parent: g, ol: 0.003 });
    mesh(rbox(0.38, 0.04, 0.36, 0.015), cm, { pos: [0, 0.5, 0.01], parent: g, ol: 0.003 });
    for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) mesh(new THREE.CylinderGeometry(0.018, 0.015, 0.46, 8), chairMat, { pos: [lx, 0.23, lz], parent: g, ol: 0.003 });
  }
}

/* ------------------------------------------------------------------ */
/* Light beam + dust motes                                              */
/* ------------------------------------------------------------------ */
const WIN_CORNERS = [[-0.69, 0.97], [0.69, 0.97], [0.69, 2.02], [-0.69, 2.02]];
function buildBeam() {
  beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3));
  beamGeo.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array([1, 1, 1, 1, 0, 0, 0, 0]), 1));
  beamGeo.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  beamMat = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color() }, opacity: { value: 0.1 } },
    vertexShader: `attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying float vA; void main(){ gl_FragColor = vec4(color, vA * vA * opacity); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(beamGeo, beamMat); m.frustumCulled = false; scene.add(m);
  const n = 140, pos = new Float32Array(n * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  motes = new THREE.Points(g, new THREE.PointsMaterial({ map: SOFT(), color: '#FFE9C0', size: 0.014, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
  motes.frustumCulled = false; scene.add(motes);
  for (let i = 0; i < n; i++) moteBase.push({ u: Math.random(), v: Math.random(), t: rand(0.15, 0.9), ph: Math.random() * 10 });
}
const sunDir = new V3();
function updateBeam() {
  sunDir.subVectors(sun.target.position, sun.position).normalize();
  const arr = beamGeo.attributes.position.array as Float32Array;
  WIN_CORNERS.forEach(([x, y], i) => {
    arr.set([x, y, -1.5], i * 3);
    const t = Math.min(4, (y - 0.1) / Math.max(0.05, -sunDir.y));
    arr.set([x + sunDir.x * t, y + sunDir.y * t, -1.5 + sunDir.z * t], (i + 4) * 3);
  });
  beamGeo.attributes.position.needsUpdate = true; beamGeo.computeBoundingSphere();
}
function updateMotes(t: number) {
  const arr = motes.geometry.attributes.position.array as Float32Array;
  moteBase.forEach((m, i) => {
    const x = -0.69 + m.u * 1.38, y = 0.97 + m.v * 1.05, len = Math.min(4, (y - 0.1) / Math.max(0.05, -sunDir.y)) * m.t;
    arr[i * 3] = x + sunDir.x * len + Math.sin(t * 0.3 + m.ph) * 0.03;
    arr[i * 3 + 1] = y + sunDir.y * len + Math.sin(t * 0.23 + m.ph * 2) * 0.03;
    arr[i * 3 + 2] = -1.5 + sunDir.z * len + Math.cos(t * 0.27 + m.ph) * 0.03;
  });
  motes.geometry.attributes.position.needsUpdate = true;
}

/* ------------------------------------------------------------------ */
/* Session clock (time of day)                                          */
/* ------------------------------------------------------------------ */
export const TIMES = [
  { name: 'Afternoon', sunPos: [0.9, 2.9, -3.4], sunColor: '#FFE2B0', sunI: 3.2, hemiSky: '#FFF3DF', hemiGround: '#A7B0D0', hemiI: 2.1, lamp: 0, skyTop: '#7FB6DE', skyBot: '#F5E6C4', disc: [0.7, 0.74], discColor: '#FFF4CF', discSize: 0.06, stars: 0, hill1: '#86A372', hill2: '#5F7F52', motes: 0.9, beam: 0.1, self: 0.38, bg: '#B89F86', exp: 1.0 },
  { name: 'Golden hour', sunPos: [1.7, 1.95, -3.6], sunColor: '#FFB36B', sunI: 3.4, hemiSky: '#FFDDB5', hemiGround: '#9890BE', hemiI: 1.8, lamp: 0, skyTop: '#E59A70', skyBot: '#FFD99C', disc: [0.8, 0.36], discColor: '#FFE6A8', discSize: 0.08, stars: 0, hill1: '#A07C5C', hill2: '#6E5A4A', motes: 1, beam: 0.17, self: 0.36, bg: '#A88870', exp: 1.0 },
  { name: 'Dusk', sunPos: [1.8, 1.6, -3.6], sunColor: '#C9A3C8', sunI: 0.7, hemiSky: '#D2B4CC', hemiGround: '#5A5F8A', hemiI: 1.0, lamp: 1, skyTop: '#4E5A8C', skyBot: '#E7A79B', disc: [0.9, 0.12], discColor: '#FFC7A0', discSize: 0, stars: 0.3, hill1: '#5A5470', hill2: '#3F3D58', motes: 0.15, beam: 0.03, self: 0.3, bg: '#6E6070', exp: 0.93 },
  { name: 'Night', sunPos: [-1.1, 2.8, -3.4], sunColor: '#8C9DD0', sunI: 0.8, hemiSky: '#6A6F9A', hemiGround: '#2F3552', hemiI: 0.42, lamp: 1, skyTop: '#1B2040', skyBot: '#353B62', disc: [0.26, 0.76], discColor: '#F3EEDB', discSize: 0.045, stars: 1, hill1: '#262B45', hill2: '#1D2138', motes: 0, beam: 0.035, self: 0.22, bg: '#2A2638', exp: 0.82 },
];
type Params = ReturnType<typeof paramsFrom>;
const paramsFrom = (d: (typeof TIMES)[number]) => ({
  sunPos: new V3(...(d.sunPos as [number, number, number])), sunColor: new THREE.Color(d.sunColor), sunI: d.sunI, hemiSky: new THREE.Color(d.hemiSky), hemiGround: new THREE.Color(d.hemiGround), hemiI: d.hemiI,
  skyTop: new THREE.Color(d.skyTop), skyBot: new THREE.Color(d.skyBot), disc: new THREE.Vector2(d.disc[0], d.disc[1]), discColor: new THREE.Color(d.discColor), discSize: d.discSize, stars: d.stars,
  hill1: new THREE.Color(d.hill1), hill2: new THREE.Color(d.hill2), motes: d.motes, beam: d.beam, self: d.self, bg: new THREE.Color(d.bg), exp: d.exp,
});
function lerpParams(a: Params, b: Params, k: number): Params {
  const o: any = {};
  for (const key in a) { const va = (a as any)[key], vb = (b as any)[key]; o[key] = typeof va === 'number' ? va + (vb - va) * k : va.clone().lerp(vb, k); }
  return o;
}
let curParams: Params | null = null, lampLevel = 0, timeToken = 0;
export const clockState = { idx: -1 };
function applyParams(p: Params) {
  curParams = p;
  sun.position.copy(p.sunPos); sun.color.copy(p.sunColor); sun.intensity = p.sunI;
  hemi.color.copy(p.hemiSky); hemi.groundColor.copy(p.hemiGround); hemi.intensity = p.hemiI;
  const u = skyMat.uniforms; u.top.value.copy(p.skyTop); u.bot.value.copy(p.skyBot); u.discPos.value.copy(p.disc); u.discColor.value.copy(p.discColor); u.discSize.value = p.discSize; u.stars.value = p.stars; u.hill1.value.copy(p.hill1); u.hill2.value.copy(p.hill2);
  beamMat.uniforms.color.value.copy(p.sunColor); beamMat.uniforms.opacity.value = p.beam; (motes.material as THREE.PointsMaterial).opacity = 0.85 * p.motes; motes.visible = p.motes > 0.01;
  light.self = p.self; selfMats.forEach(m => (m.emissiveIntensity = light.self));
  (scene.background as THREE.Color).copy(p.bg); renderer.toneMappingExposure = p.exp; updateBeam();
}
function setLamp(l: number) {
  lampLevel = l; lampLight.intensity = l * 6.5; tableFill.intensity = l * 1.4;
  lampShadeMat.emissiveIntensity = 0.08 + l * 1.25; (lampGlow.material as THREE.SpriteMaterial).opacity = l * 0.55;
}
async function lampOnSequence(delay: number) {
  await wait(delay); Sound.click();
  for (const [d, l] of [[0.06, 0.7], [0.08, 0.05], [0.07, 0.9], [0.1, 0.25]]) { setLamp(l); await wait(d); }
  cat.userData.wake = 1;
  await tween(0.7, k => setLamp(0.25 + 0.75 * k));
}
export function setTimeNow(idx: number) {
  timeToken++;
  clockState.idx = idx;
  applyParams(paramsFrom(TIMES[idx]));
  setLamp(TIMES[idx].lamp);
}
export function setTime(idx: number, dur = 2.5) {
  if (idx === clockState.idx) return Promise.resolve();
  if (!curParams) { setTimeNow(idx); return Promise.resolve(); }
  const token = ++timeToken; const from = curParams, to = paramsFrom(TIMES[idx]);
  const lampFrom = lampLevel, lampTo = TIMES[idx].lamp; clockState.idx = idx;
  const lampP = lampTo > lampFrom + 0.01 ? lampOnSequence(dur * 0.45) : tween(dur, k => { if (token === timeToken) setLamp(lampFrom + (lampTo - lampFrom) * k); });
  return Promise.all([tween(dur, k => { if (token === timeToken) applyParams(lerpParams(from, to, k)); }, { ease: E.inOutSine }), lampP]).then(() => {});
}

/* ------------------------------------------------------------------ */
/* Ambient life                                                         */
/* ------------------------------------------------------------------ */
export function catWake() { if (cat) cat.userData.wake = 1; }
export function updateRoom(t: number, dt: number) {
  const c = cat.userData;
  c.body.scale.y = 0.62 * (1 + Math.sin(t * 1.5) * 0.04); c.tail.rotation.z = 0.3 + Math.sin(t * 0.7) * 0.12;
  c.wake = Math.max(0, (c.wake || 0) - dt * 0.4); c.head.rotation.z = -Math.sin(Math.min(1, c.wake) * Math.PI) * 0.45;
  steamSprites.forEach(({ s, phase }) => {
    const k = ((t * 0.35 + phase) % 1.6) / 1.6;
    s.position.y = 0.06 + k * 0.14; s.position.x = Math.sin(t + phase * 3) * 0.008; s.scale.setScalar(0.025 + k * 0.05);
    (s.material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI) * (0.1 + lampLevel * 0.12);
  });
  curtains.forEach(m => (m.rotation.z = Math.sin(t * 0.6 + m.userData.sx) * 0.012));
  recordDisc.rotation.y += dt * 3.5; skyMat.uniforms.time.value = t;
  if (motes.visible) updateMotes(t);
  // teacups lift when their player is ready
  for (const g of cups) {
    if (!g) continue;
    g.userData.lift += (g.userData.liftTarget - g.userData.lift) * (1 - Math.exp(-8 * dt));
    const body = g.userData.body as THREE.Group, l = g.userData.lift;
    body.position.y = l * 0.06; body.rotation.z = l * 0.25 * Math.sin(t * 2 + g.position.x * 10) * 0.3 + l * 0.12;
  }
  if (clockHands) {
    const d = new Date(), m = d.getMinutes() + d.getSeconds() / 60, h = (d.getHours() % 12) + m / 60;
    clockHands.m.rotation.z = -(m / 60) * Math.PI * 2; clockHands.h.rotation.z = -(h / 12) * Math.PI * 2;
  }
  void camera;
}
