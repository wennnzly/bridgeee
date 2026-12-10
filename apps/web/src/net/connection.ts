/**
 * Connection to a table: WebSocket for online rooms, in-page Room for practice.
 * Server snapshots arrive with an event; the director animates each event, then the
 * snapshot is committed to the store so the HUD always matches the 3D scene.
 */
import { ClientMsg, Room, ServerMsg, normalizeCode, type Settings } from '@bridgeee/engine';
import { store, note } from '../lib/store';
import type { StoredProfile } from '../lib/profile';
import { director } from '../three/director';
import { time } from '../three/util';

interface Transport { send(m: ClientMsg): void; close(): void }
type Snap = Extract<ServerMsg, { type: 'snap' }>;

let transport: Transport | null = null;
const queue: Snap[] = [];
let pumping = false;
let lastSeq = 0;
/** The code we're trying to join, for the "not found" note. */
let joining: string | null = null;

function onMessage(m: ServerMsg) {
  if (m.type === 'snap') {
    if (m.ev.t === 'sync') { queue.length = 0; lastSeq = m.seq; }
    else if (m.seq !== lastSeq + 1 && lastSeq) { /* gap: the next sync will fix it */ }
    lastSeq = m.seq;
    queue.push(m);
    pump();
    return;
  }
  if (m.type === 'error') {
    if (m.code === 'notFound') {
      const code = joining;
      leave(false);
      history.replaceState(null, '', '/');
      store.set({ screen: 'join', triedCode: code });
      note(code
        ? `No table called ${code}. Check the letters, or the table may have closed.`
        : 'We couldn’t find that table. It may have closed.', 'error', 7000);
      return;
    }
    note(m.message, m.code === 'internal' ? 'error' : 'info');
    return;
  }
  if (m.type === 'closed') {
    if (m.reason !== 'left') note(m.reason === 'idle' ? 'The table closed after a quiet spell.' : 'The table has closed.', 'info', 6000);
    leave(false);
  }
}

async function pump() {
  if (pumping) return;
  pumping = true;
  store.set({ busy: true });
  while (queue.length) {
    const m = queue.shift()!;
    if (store.get().screen !== 'table') store.set({ screen: 'table' });
    time.speedup = queue.length > 4 ? 4 : queue.length > 1 ? 1.8 : 1;
    try {
      if (m.ev.t === 'sync') director.sync(m.snap);
      else await director.handle(m.ev, store.get().snap, m.snap);
    } catch (e) {
      console.error('director error', e);
      director.sync(m.snap);
    }
    store.set({ snap: m.snap });
  }
  time.speedup = 1;
  pumping = false;
  store.set({ busy: false });
}

/* ------------------------------------------------------------------ */
/* WebSocket transport with reconnect                                   */
/* ------------------------------------------------------------------ */
class WsTransport implements Transport {
  private ws: WebSocket | null = null;
  private closed = false;
  private tries = 0;
  private outbox: ClientMsg[] = [];
  constructor(private hello: () => ClientMsg) { this.open(); }
  private open() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    store.set({ conn: this.tries ? 'reconnecting' : 'connecting' });
    ws.onopen = () => {
      this.tries = 0;
      store.set({ conn: 'open' });
      ws.send(JSON.stringify(this.hello()));
      for (const m of this.outbox.splice(0)) ws.send(JSON.stringify(m));
    };
    ws.onmessage = e => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    ws.onclose = () => {
      if (this.closed) return;
      store.set({ conn: 'reconnecting' });
      const delay = Math.min(8000, 500 * 2 ** this.tries++);
      setTimeout(() => !this.closed && this.open(), delay);
    };
    ws.onerror = () => {};
  }
  send(m: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
    else this.outbox.push(m);
  }
  close() { this.closed = true; this.ws?.close(); }
}

/* ------------------------------------------------------------------ */
/* Practice: the same Room logic, running in the page                  */
/* ------------------------------------------------------------------ */
class LocalTransport implements Transport {
  private room: Room;
  constructor(private profile: StoredProfile) {
    const fast = new URLSearchParams(location.search).has('fast');
    this.room = new Room({ code: 'PRAC', practice: true, settings: practiceSettings(), pace: fast ? 0.35 : 1 });
    store.set({ conn: 'open' });
    const r = this.room.join(profile, m => queueMicrotask(() => onMessage(m)));
    if (!r.ok) note(r.message, 'error');
  }
  send(m: ClientMsg) { queueMicrotask(() => this.room.handle(this.profile.playerId, m)); }
  close() { this.room.close('left'); }
}
function practiceSettings(): Partial<Settings> {
  const q = new URLSearchParams(location.search);
  const boards = Number(q.get('boards'));
  return { boards: boards === 4 || boards === 12 ? boards : 8 };
}

/* ------------------------------------------------------------------ */
/* Public API                                                           */
/* ------------------------------------------------------------------ */
/** Close any old connection first, then open the new one (so its "connecting" state isn't wiped). */
function start(make: () => Transport) {
  leave(false);
  queue.length = 0; lastSeq = 0; joining = null;
  transport = make();
}

export const net = {
  host(p: StoredProfile, settings?: Partial<Settings>) {
    let code: string | null = null;
    start(() => new WsTransport(() => (code ? { type: 'hello', room: code, ...p } : { type: 'host', settings, ...p })));
    const unsub = store.subscribe(() => {
      const s = store.get().snap;
      if (s && s.code && !code) {
        code = s.code;
        history.replaceState(null, '', `/r/${s.code}`);
        unsub();
      }
    });
  },
  join(p: StoredProfile, raw: string) {
    const code = normalizeCode(raw);
    start(() => new WsTransport(() => ({ type: 'hello', room: code, ...p })));
    joining = code;
    history.replaceState(null, '', `/r/${code}`);
  },
  practice(p: StoredProfile) {
    start(() => new LocalTransport(p));
  },
  send(m: ClientMsg) { transport?.send(m); },
  leave: () => leave(true),
};

function leave(sendLeave: boolean) {
  if (transport) {
    if (sendLeave) transport.send({ type: 'leave' });
    const t = transport;
    transport = null;
    setTimeout(() => t.close(), sendLeave ? 150 : 0);
  }
  queue.length = 0;
  // not at a table yet (e.g. still waking the server, or the code wasn't found): just stop trying
  if (store.get().screen !== 'table' && store.get().conn !== 'idle') store.set({ conn: 'idle' });
  if (store.get().screen === 'table') {
    store.set({ screen: 'landing', snap: null, cine: null, conn: 'idle', scorepadOpen: false, reviewOpen: false, settingsOpen: false, crowning: false, detective: {} });
    history.replaceState(null, '', '/');
    director.toLanding();
  }
}
