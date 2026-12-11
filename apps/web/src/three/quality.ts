/** Graphics tier (DESIGN.md §7.6): "smooth" draws fewer pixels and cheaper shadows so phones keep up;
 *  "pretty" is the full look. Phones start on smooth, computers on pretty; the choice is remembered.
 *  Applied after the renderer is made, so core.ts keeps its defaults. */
import * as THREE from 'three';
import { MAX_DPR, isTouch, renderer, scene } from './core';
import { sun } from './room';

export type Quality = 'smooth' | 'pretty';
const KEY = 'bridgeee.quality';

export function loadQuality(): Quality {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'smooth' || v === 'pretty') return v;
  } catch { /* private mode */ }
  return isTouch ? 'smooth' : 'pretty';
}

let current: Quality | null = null;
export const quality = () => current ?? loadQuality();

export function applyQuality(q: Quality, save = false) {
  if (save) try { localStorage.setItem(KEY, q); } catch { /* private mode */ }
  if (q === current) return;
  const smooth = q === 'smooth';
  // pretty uses the renderer's own cap (1.5x, or 2x on desktop with ?hq) so the two can't disagree
  renderer.setPixelRatio(Math.min(devicePixelRatio, smooth ? 1.25 : MAX_DPR));
  renderer.setSize(innerWidth, innerHeight, false);
  // soft (PCFSoft) shadows sample many times per pixel; plain PCF with a smaller map is much cheaper
  renderer.shadowMap.type = smooth ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  const size = smooth ? 1024 : 2048;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose(); sun.shadow.map = null;
  }
  // the shadow type is baked into each material's shader, so have them rebuilt
  if (current !== null) scene.traverse(o => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
  });
  current = q;
}
