/** The player's anonymous identity, kept in localStorage (GAME_SPEC.md §6.2). */
import { ANIMALS, type Animal } from '@bridgeee/engine';

export interface StoredProfile { playerId: string; secret: string; name: string; animal: Animal }
const KEY = 'bridgeee.profile';

const rid = (n: number) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
};

export function loadProfile(): StoredProfile | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (p && typeof p.playerId === 'string' && typeof p.secret === 'string' && typeof p.name === 'string' && ANIMALS.includes(p.animal)) return p;
  } catch { /* ignore */ }
  return null;
}

export function saveProfile(name: string, animal: Animal): StoredProfile {
  const prev = loadProfile();
  const p: StoredProfile = { playerId: prev?.playerId ?? rid(12), secret: prev?.secret ?? rid(24), name: name.trim().slice(0, 16) || 'Guest', animal };
  localStorage.setItem(KEY, JSON.stringify(p));
  return p;
}
