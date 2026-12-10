/** Tiny external store + React binding. One app-wide state object. */
import { useSyncExternalStore } from 'react';
import type { Animal, EmoteId, Snapshot } from '@bridgeee/engine';
import type { StoredProfile } from './profile';

/** `link` notes can be tapped and their text selected, for copying by hand. */
export interface Note { id: number; text: string; kind: 'error' | 'info' | 'link'; at: number }
export interface EmoteBubble { key: number; playerId: string; seat: number | null; text: string; at: number }
export type Cine =
  | { kind: 'contract'; level: number; strain: string; bidder: string; called: string; role: string; roleKind: 'bidder' | 'partner' | 'defender' | 'spectator' }
  | { kind: 'partner'; name: string; animal: Animal; card: string; solo: boolean; you: boolean; bidderName: string }
  | { kind: 'wash'; name: string; points: number }
  | { kind: 'allPassed' }
  | { kind: 'callIt'; name: string; correct: boolean };

export interface AppState {
  screen: 'landing' | 'join' | 'table';
  profile: StoredProfile | null;
  profileOpen: boolean;
  conn: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';
  snap: Snapshot | null;
  cine: Cine | null;
  notes: Note[];
  emotes: EmoteBubble[];
  busy: boolean;
  scorepadOpen: boolean;
  reviewOpen: boolean;
  settingsOpen: boolean;
  crowning: boolean;
  detective: Record<string, boolean>;
  confetti: number;
  pendingCode: string | null;
  /** The last code we tried to join, kept when the table wasn't found. */
  triedCode: string | null;
  /** Seat whose face-up hand (after a rejected claim) is open in the card view. */
  faceUpSeat: number | null;
  selectedCard: string | null;
  illegalNote: { text: string; at: number } | null;
  lastEmote: Partial<Record<EmoteId, number>>;
}

function createStore<T extends object>(init: T) {
  let state = init;
  const ls = new Set<() => void>();
  return {
    get: () => state,
    set(patch: Partial<T> | ((s: T) => Partial<T>)) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...p };
      ls.forEach(l => l());
    },
    subscribe(l: () => void) { ls.add(l); return () => { ls.delete(l); }; },
  };
}

export const store = createStore<AppState>({
  screen: 'landing', profile: null, profileOpen: false, conn: 'idle', snap: null, cine: null, notes: [], emotes: [], busy: false,
  scorepadOpen: false, reviewOpen: false, settingsOpen: false, crowning: false, detective: {}, confetti: 0, pendingCode: null, triedCode: null, faceUpSeat: null,
  selectedCard: null, illegalNote: null, lastEmote: {},
});

export function useStore<R>(sel: (s: AppState) => R): R {
  return useSyncExternalStore(store.subscribe, () => sel(store.get()));
}

let noteId = 0;
export function note(text: string, kind: Note['kind'] = 'info', ms = 4200) {
  const n: Note = { id: ++noteId, text, kind, at: Date.now() };
  store.set(s => ({ notes: [...s.notes.slice(-2), n] }));
  setTimeout(() => store.set(s => ({ notes: s.notes.filter(x => x.id !== n.id) })), ms);
}
