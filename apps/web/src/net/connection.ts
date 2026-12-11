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
/** How long an action may go unanswered before we assume the socket is dead (every action gets a reply). */
const REPLY_TIMEOUT_MS = 5000;
/** Coming back to the tab after this long: phones often kill sockets in the background without closing them. */
const HIDDEN_RECONNECT_MS = 3000;

class WsTransport implements Transport {
  private ws: WebSocket | null = null;
  private closed = false;
  private tries = 0;
  private outbox: ClientMsg[] = [];
  /** When we sent something that the server should answer, and haven't heard back since. */
  private awaitingSince: number | null = null;
  /** The most recent unanswered message; resent after a reconnect if repeating it is harmless. */
  private unanswered: ClientMsg | null = null;
  /** The socket being replaced. It stays open until the new one has rejoined: if it closed first, the server
   *  would treat that as a real disconnect (and put the teacup back down in the lobby). */
  private retiring: WebSocket | null = null;
  private retire() {
    const old = this.retiring; this.retiring = null;
    try { old?.close(); } catch { /* already gone */ }
  }
  private hiddenAt: number | null = null;
  private watchdog: ReturnType<typeof setInterval>;
  constructor(private hello: () => ClientMsg) {
    this.open();
    document.addEventListener('visibilitychange', this.onVisibility);
    addEventListener('online', this.reconnectNow);
    addEventListener('pageshow', this.onPageShow);
    this.watchdog = setInterval(() => {
      if (this.awaitingSince !== null && document.visibilityState === 'visible' && Date.now() - this.awaitingSince > REPLY_TIMEOUT_MS) {
        this.reconnectNow();
      }
    }, 1000);
  }
  private open() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    store.set({ conn: this.tries ? 'reconnecting' : 'connecting' });
    // a replaced socket can still fire late events; only the current one counts
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.tries = 0;
      store.set({ conn: 'open' });
      ws.send(JSON.stringify(this.hello()));
      for (const m of this.outbox.splice(0)) ws.send(JSON.stringify(m));
    };
    ws.onmessage = e => {
      if (this.ws !== ws) return;
      this.awaitingSince = null; this.unanswered = null;
      if (this.retiring) this.retire(); // the server has switched us to this socket
      try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); }
    };
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      store.set({ conn: 'reconnecting' });
      const delay = Math.min(8000, 500 * 2 ** this.tries++);
      setTimeout(() => !this.closed && this.ws === ws && this.open(), delay);
    };
    ws.onerror = () => {};
  }
  /** Drop the current socket (which may be silently dead) and open a fresh one now. The server
   *  re-attaches us to our seat and sends a full sync, so the screen catches up. */
  private reconnectNow = () => {
    if (this.closed) return;
    const old = this.ws;
    // a teacup tap carries its value (ready: true/false), so sending it twice is harmless; bids and plays are not resent
    if (this.unanswered?.type === 'ready') this.outbox.push(this.unanswered);
    this.awaitingSince = null; this.unanswered = null;
    this.tries = Math.max(this.tries, 1); // show "reconnecting", not "connecting"
    if (this.retiring) this.retire();
    this.retiring = old;
    this.open();
    // if the new socket never gets through, don't keep the old one around forever
    setTimeout(() => { if (this.retiring === old) this.retire(); }, 15000);
  };
  private onVisibility = () => {
    if (document.visibilityState === 'hidden') { this.hiddenAt = Date.now(); return; }
    const away = this.hiddenAt === null ? 0 : Date.now() - this.hiddenAt;
    this.hiddenAt = null;
    if (away > HIDDEN_RECONNECT_MS || this.ws?.readyState !== WebSocket.OPEN) this.reconnectNow();
  };
  private onPageShow = (e: PageTransitionEvent) => { if (e.persisted) this.reconnectNow(); };
  send(m: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(m));
      // emotes can be silently rate-limited and leaving needs no answer; everything else is answered
      if (m.type !== 'emote' && m.type !== 'leave') {
        if (this.awaitingSince === null) this.awaitingSince = Date.now();
        this.unanswered = m;
      }
    } else this.outbox.push(m);
  }
  close() {
    this.closed = true;
    clearInterval(this.watchdog);
    document.removeEventListener('visibilitychange', this.onVisibility);
    removeEventListener('online', this.reconnectNow);
    removeEventListener('pageshow', this.onPageShow);
    this.retire();
    this.ws?.close();
  }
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
