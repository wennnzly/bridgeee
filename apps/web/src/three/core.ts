/** Renderer, scene, camera and the toon/outline material helpers (DESIGN.md §3.1, §7.5). */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeCanvas } from './art';
import { P, hexA } from './util';

export const V3 = THREE.Vector3;
export const isTouch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
/** `?hq` restores the old uncapped settings (2x pixels on desktop, render every display frame) for comparison. */
const HQ = typeof location !== 'undefined' && new URLSearchParams(location.search).has('hq');
/** Frame-rate cap: 120/144 Hz screens otherwise redraw the whole room 2-2.4x as often for no visible gain. 0 = uncapped. */
export const MAX_FPS = HQ ? 0 : 60;
/** Pixel-density cap: 1.5x is hard to tell from 2x in this painterly style and draws ~44% fewer pixels. */
export const MAX_DPR = HQ && !isTouch ? 2 : 1.5;

export let renderer: THREE.WebGLRenderer;
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 40);
scene.add(camera);
let maxAniso = 4;

export function initRenderer(canvas: HTMLCanvasElement) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: new URLSearchParams(location.search).has('shots') });
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_DPR));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  maxAniso = renderer.capabilities.getMaxAnisotropy();
  scene.background = new THREE.Color(P.wallShadow);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

/* ------------------------------------------------------------------ */
/* Toon materials + inverted-hull outlines                              */
/* ------------------------------------------------------------------ */
function makeRamp(steps: number[]) {
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  const t = new THREE.DataTexture(data, steps.length, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
export const RAMP = makeRamp([45, 160, 255]);
export const RAMP_SOFT = makeRamp([150, 215, 255]);
export const toon = (color: THREE.ColorRepresentation, extra: THREE.MeshToonMaterialParameters = {}) =>
  new THREE.MeshToonMaterial({ color, gradientMap: RAMP, ...extra });
const OUTLINE_MAT = new THREE.MeshBasicMaterial({ color: P.ink, side: THREE.BackSide });

export function addOutline(m: THREE.Mesh, th: number) {
  const geo = m.geometry; geo.computeBoundingBox();
  const s = new V3(), c = new V3(); geo.boundingBox!.getSize(s); geo.boundingBox!.getCenter(c);
  const o = new THREE.Mesh(geo, OUTLINE_MAT);
  const sc = new V3(s.x > 1e-4 ? (s.x + 2 * th) / s.x : 1, s.y > 1e-4 ? (s.y + 2 * th) / s.y : 1, s.z > 1e-4 ? (s.z + 2 * th) / s.z : 1);
  o.scale.copy(sc); o.position.set(c.x * (1 - sc.x), c.y * (1 - sc.y), c.z * (1 - sc.z));
  o.castShadow = o.receiveShadow = false; m.add(o);
  return o;
}

export interface MeshOpts { pos?: number[]; rot?: number[]; scale?: number[] | null; cast?: boolean; recv?: boolean; ol?: number; parent?: THREE.Object3D }
export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, { pos = [0, 0, 0], rot = [0, 0, 0], scale = null, cast = true, recv = true, ol = 0.006, parent = scene }: MeshOpts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]); m.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  m.castShadow = cast; m.receiveShadow = recv;
  if (ol) addOutline(m, ol);
  parent.add(m);
  return m;
}
export const rbox = (w: number, h: number, d: number, r = 0.02, seg = 3) =>
  new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));

export function texFrom(c: HTMLCanvasElement, { repeat = null as number[] | null } = {}) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
export function softDot(color = '#ffffff') {
  const [c, g] = makeCanvas(64, 64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, hexA(color, 1)); gr.addColorStop(0.4, hexA(color, 0.5)); gr.addColorStop(1, hexA(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return texFrom(c);
}
let _soft: THREE.Texture | null = null;
export const SOFT = () => (_soft ??= softDot());

/** Self-illumination level for painted cutouts (puppets, fans, hand cards), driven by time of day. */
export const light = { self: 0.38 };
export const selfMats: THREE.MeshToonMaterial[] = [];

export const quatTable = (yaw = 0, faceDown = false) => new THREE.Quaternion().setFromEuler(new THREE.Euler(faceDown ? Math.PI / 2 : -Math.PI / 2, 0, yaw));
export const FELT_Y = 0.7406;
