/**
 * A table: players, seats, presence, timers, bots, session scoring.
 * Transport-agnostic: the server wraps it with WebSockets, practice mode runs it in the browser.
 * GAME_SPEC.md §4–§7.
 */
import { Seat, SEATS, nextSeat, sortHand, washPoints } from './cards';
import { Rng, randomSeed } from './rng';
import {
  Board, DEFAULT_SETTINGS, GameEvent, RuleError, Settings, bid as ruleBid, call as ruleCall, callIt as ruleCallIt,
  canCallIt, canClaim, claim as ruleClaim, deal, decideWash, legalBids, legalPlays, needsRedeal, play as rulePlay,
  respondClaim, roleOf, sideTricks, targets, trumpOf, withEventHook,
} from './rules';
import { BOT_NAMES, botAcceptsClaim, botBid, botCall, botPlay, botWantsCallIt } from './bots';
import {
  ANIMALS, ANIMAL_COLOR, Animal, BoardRecord, ClientEvent, ClientMsg, EMOTES, EmoteId, PARTNER_EMOTES, Participant,
  PlayerInfo, PrivateView, Profile, PublicBoard, RoomPhase, SeatInfo, ServerMsg, Snapshot, lightFor,
} from './protocol';

export interface Clock { now(): number; set(fn: () => void, ms: number): unknown; clear(h: unknown): void }
export const realClock: Clock = {
  now: () => Date.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: h => clearTimeout(h as ReturnType<typeof setTimeout>),
};

type Occupant =
  | { kind: 'human'; pid: string }
  | { kind: 'bot'; id: string; name: string; animal: Animal; standInFor: string | null };

interface Player {
  id: string; secret: string; name: string; animal: Animal;
  connected: boolean; send: ((m: ServerMsg) => void) | null; seq: number;
  joinedAt: number; seatedAt: number; lastEmote: number; benchedFrom: Seat | null;
}

export interface RoomOptions {
  code: string;
  practice?: boolean;
  seed?: number;
  clock?: Clock;
  /** Multiplier on all pacing/think delays. 0 = instant (tests). */
  pace?: number;
  settings?: Partial<Settings>;
  onIdle?: () => void;
  log?: (msg: string) => void;
}

/** How long clients need to animate each event (ms). Bots and timers wait for this. */
const PACE: Record<string, number> = {
  dealt: 5400, dealtFirst: 8000, washed: 4200, allPassed: 2600, bid: 650, auctionEnd: 400, called: 3800,
  played: 600, trickWon: 1500, partnerRevealed: 2600, claim: 1400, claimResult: 900, callIt: 1600, boardEnd: 3200,
  between: 0, sessionEnd: 6000,
};
export const COUNTDOWN_MS = 15000;
export const DISCONNECT_GRACE_MS = 30000;
export const WASH_DECIDE_MS = 8000;
export const IDLE_CLOSE_MS = 10 * 60 * 1000;
const MAX_PLAYERS = 12;

export function sanitizeName(n: unknown): string {
  const s = String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  return s || 'Guest';
}
const isAnimal = (a: unknown): a is Animal => ANIMALS.includes(a as Animal);

export class Room {
  readonly code: string;
  readonly practice: boolean;
  settings: Settings;
  players = new Map<string, Player>();
  seats: (Occupant | null)[] = [null, null, null, null];
  autoplay = [false, false, false, false];
  ready = [false, false, false, false];
  timeouts = [0, 0, 0, 0];
  benchAtEnd = new Set<string>();
  reclaims = new Map<Seat, string>();
  hostId = '';
  phase: RoomPhase = 'lobby';
  boardNo = 0;
  dealer: Seat = 0;
  board: Board | null = null;
  participants = new Map<string, Participant>();
  history: BoardRecord[] = [];
  winners: string[] | null = null;
  countdownEnd: number | null = null;
  busyUntil = 0;
  closed = false;

  private rng: Rng;
  private botRng: Rng;
  private clock: Clock;
  private pace: number;
  private timers = new Map<string, unknown>();
  private turnDeadline: { seat: Seat; at: number } | null = null;
  private botCounter = 0;
  private firstDealOfSession = true;
  private opts: RoomOptions;

  constructor(opts: RoomOptions) {
    this.opts = opts;
    this.code = opts.code;
    this.practice = !!opts.practice;
    this.clock = opts.clock ?? realClock;
    this.pace = opts.pace ?? 1;
    const seed = opts.seed ?? randomSeed();
    this.rng = new Rng(seed);
    this.botRng = new Rng(seed ^ 0x5bd1e995);
    this.settings = { ...DEFAULT_SETTINGS, ...validSettings(opts.settings ?? {}) };
  }

  /* ---------------------------------------------------------------- */
  /* Connection lifecycle                                               */
  /* ---------------------------------------------------------------- */

  join(p: Profile, send: (m: ServerMsg) => void): { ok: true } | { ok: false; code: string; message: string } {
    if (this.closed) return { ok: false, code: 'closed', message: 'This table has closed' };
    const now = this.clock.now();
    let pl = this.players.get(p.playerId);
    if (pl) {
      if (pl.secret !== p.secret) return { ok: false, code: 'auth', message: 'That seat belongs to someone else' };
      pl.connected = true;
      pl.send = send;
      pl.name = sanitizeName(p.name);
      if (isAnimal(p.animal)) pl.animal = p.animal;
      this.clearTimer(`dc:${pl.id}`);
      const s = this.seatOf(pl.id);
      if (s !== null) this.autoplay[s] = false;
    } else {
      if (this.players.size >= MAX_PLAYERS) return { ok: false, code: 'full', message: 'This table is full' };
      pl = {
        id: p.playerId, secret: p.secret, name: sanitizeName(p.name), animal: isAnimal(p.animal) ? p.animal : 'fox',
        connected: true, send, seq: 0, joinedAt: now, seatedAt: 0, lastEmote: 0, benchedFrom: null,
      };
      this.players.set(pl.id, pl);
      if (!this.hostId) this.hostId = pl.id;
    }
    this.clearTimer('idle');
    this.refreshParticipant(pl.id);
    this.sendTo(pl, { t: 'sync' });
    this.broadcast({ t: 'room' }, pl.id);

    if (this.practice && this.phase === 'lobby' && this.seatOf(pl.id) === null && !this.seats.some(o => o !== null)) {
      this.seatHuman(pl, 0);
      for (const s of [1, 2, 3] as Seat[]) this.seats[s] = this.newBot(null);
      this.startSession();
      return { ok: true };
    }
    this.schedule();
    return { ok: true };
  }

  /** `send` identifies which connection closed. A phone that reconnects gets a new one at join, and its old
   *  socket can close later; that late close must not cut off (and un-ready) the live connection. */
  disconnect(pid: string, send?: (m: ServerMsg) => void) {
    const pl = this.players.get(pid);
    if (!pl) return;
    if (send && pl.send !== send) return;
    pl.connected = false;
    pl.send = null;
    const s = this.seatOf(pid);
    this.setTimer(`dc:${pid}`, DISCONNECT_GRACE_MS, () => {
      const seat = this.seatOf(pid);
      if (seat !== null && !pl.connected) this.autoplay[seat] = true;
      if (this.hostId === pid) this.reassignHost();
      this.broadcast({ t: 'room' });
      this.schedule();
    });
    if (s !== null && this.phase === 'lobby') this.ready[s] = false;
    this.broadcast({ t: 'room' });
    if (![...this.players.values()].some(x => x.connected) && !this.practice) {
      this.setTimer('idle', IDLE_CLOSE_MS, () => this.close('idle'));
    }
  }

  close(reason: string) {
    if (this.closed) return;
    this.closed = true;
    for (const p of this.players.values()) p.send?.({ type: 'closed', reason });
    for (const h of this.timers.values()) this.clock.clear(h);
    this.timers.clear();
    this.opts.onIdle?.();
  }

  connectedCount() { return [...this.players.values()].filter(p => p.connected).length; }

  /* ---------------------------------------------------------------- */
  /* Messages                                                           */
  /* ---------------------------------------------------------------- */

  handle(pid: string, msg: ClientMsg) {
    const pl = this.players.get(pid);
    if (!pl || this.closed) return;
    try {
      this.dispatch(pl, msg);
    } catch (e) {
      if (e instanceof RuleError || e instanceof RoomError) {
        pl.send?.({ type: 'error', code: e instanceof RoomError ? e.code : 'rule', message: e.message });
      } else {
        this.opts.log?.(`room ${this.code} error: ${(e as Error).stack ?? e}`);
        pl.send?.({ type: 'error', code: 'internal', message: 'Something went wrong' });
      }
    }
  }

  private dispatch(pl: Player, msg: ClientMsg) {
    const isHost = pl.id === this.hostId;
    const seat = this.seatOf(pl.id);
    const needSeat = (): Seat => { if (seat === null) throw new RoomError('seat', 'Take a seat first'); return seat; };
    const needBoard = (): Board => { if (!this.board || this.phase !== 'playing') throw new RoomError('phase', 'No hand in progress'); return this.board; };
    const needHost = () => { if (!isHost) throw new RoomError('host', 'Only the host can do that'); };
    const human = (s: Seat) => { this.timeouts[s] = 0; };

    switch (msg.type) {
      case 'hello': case 'host': return;
      case 'profile': {
        pl.name = sanitizeName(msg.name);
        if (isAnimal(msg.animal)) pl.animal = msg.animal;
        this.refreshParticipant(pl.id);
        return this.broadcast({ t: 'room' });
      }
      case 'sit': {
        const to = msg.seat;
        if (!SEATS.includes(to)) throw new RoomError('seat', 'No such seat');
        const occ = this.seats[to];
        const mineStandIn = occ?.kind === 'bot' && occ.standInFor === pl.id;
        if (this.phase === 'playing') {
          if (!mineStandIn) throw new RoomError('seat', 'That seat is taken');
          this.reclaims.set(to, pl.id);
          return this.broadcast({ t: 'room' });
        }
        if (occ && !mineStandIn) throw new RoomError('seat', 'That seat is taken');
        if (occ && this.phase !== 'lobby' && !mineStandIn) throw new RoomError('seat', 'That seat is taken');
        if (!occ && this.phase === 'between') throw new RoomError('seat', 'That seat is taken');
        if (seat !== null && seat !== to) {
          if (this.phase !== 'lobby' && this.phase !== 'ended') throw new RoomError('seat', 'You can only switch seats in the lobby');
          this.seats[seat] = null; this.ready[seat] = false;
        }
        this.seatHuman(pl, to);
        if (this.phase === 'between') { this.ready[to] = true; this.checkBetween(); }
        this.broadcast({ t: 'room' });
        return this.schedule();
      }
      case 'stand': {
        if (seat === null) return;
        if (this.phase !== 'lobby' && this.phase !== 'ended') throw new RoomError('phase', 'You can’t leave your seat mid-session');
        this.seats[seat] = null; this.ready[seat] = false;
        return this.broadcast({ t: 'room' });
      }
      case 'addBot': {
        needHost();
        if (this.phase === 'playing') throw new RoomError('phase', 'Wait for the hand to finish');
        if (this.seats[msg.seat]) throw new RoomError('seat', 'That seat is taken');
        this.seats[msg.seat] = this.newBot(null);
        this.ready[msg.seat] = true;
        return this.broadcast({ t: 'room' });
      }
      case 'removeSeat': {
        needHost();
        const occ = this.seats[msg.seat];
        if (!occ) return;
        const open = this.phase === 'lobby' || this.phase === 'ended';
        if (occ.kind === 'bot') {
          if (!open) throw new RoomError('phase', 'Bots can only leave between sessions');
          this.seats[msg.seat] = null; this.ready[msg.seat] = false;
        } else {
          if (occ.pid === pl.id) throw new RoomError('seat', 'Use “stand up” to leave your own seat');
          if (open) { this.seats[msg.seat] = null; this.ready[msg.seat] = false; }
          else this.bench(occ.pid, msg.seat);
        }
        this.broadcast({ t: 'room' });
        return this.schedule();
      }
      case 'settings': {
        needHost();
        if (this.phase !== 'lobby' && this.phase !== 'ended') throw new RoomError('phase', 'Settings can only change in the lobby');
        this.settings = { ...this.settings, ...validSettings(msg.settings) };
        return this.broadcast({ t: 'room' });
      }
      case 'ready': {
        const s = needSeat();
        if (this.phase === 'lobby' || this.phase === 'ended') {
          this.ready[s] = !!msg.ready;
          return this.broadcast({ t: 'room' });
        }
        if (this.phase === 'between') {
          this.ready[s] = true;
          if (this.countdownEnd === null && this.humansSeated().length > 1) {
            this.countdownEnd = this.clock.now() + COUNTDOWN_MS;
            this.setTimer('countdown', COUNTDOWN_MS, () => this.advanceBetween());
          }
          this.broadcast({ t: 'room' });
          return this.checkBetween();
        }
        return;
      }
      case 'deal': {
        needHost();
        if (this.phase !== 'lobby') throw new RoomError('phase', 'Already playing');
        if (this.seats.some(s => !s)) throw new RoomError('seats', 'Fill all four seats first');
        const notReady = SEATS.filter(s => this.seats[s]?.kind === 'human' && !this.ready[s]);
        if (notReady.length) throw new RoomError('ready', 'Waiting for everyone to lift their teacup');
        return this.startSession();
      }
      case 'wash': { const s = needSeat(); const b = needBoard(); human(s); return this.act(() => decideWash(b, s, !!msg.wash)); }
      case 'bid': { const s = needSeat(); const b = needBoard(); human(s); return this.act(() => ruleBid(b, s, msg.bid ?? null, this.settings)); }
      case 'call': { const s = needSeat(); const b = needBoard(); human(s); return this.act(() => ruleCall(b, s, String(msg.card), this.settings)); }
      case 'play': { const s = needSeat(); const b = needBoard(); human(s); return this.act(() => rulePlay(b, s, String(msg.card), this.settings)); }
      case 'claim': { const s = needSeat(); const b = needBoard(); human(s); return this.act(() => ruleClaim(b, s)); }
      case 'claimRespond': { const s = needSeat(); const b = needBoard(); return this.act(() => respondClaim(b, s, !!msg.accept)); }
      case 'callIt': { const s = needSeat(); const b = needBoard(); return this.act(() => ruleCallIt(b, s, this.settings)); }
      case 'emote': {
        if (!(msg.id in EMOTES)) return;
        const now = this.clock.now();
        if (now - pl.lastEmote < 3000) return;
        if (PARTNER_EMOTES.includes(msg.id) && !(this.board?.revealed)) return;
        pl.lastEmote = now;
        return this.broadcast({ t: 'emote', seat, playerId: pl.id, id: msg.id as EmoteId });
      }
      case 'playAgain': {
        needHost();
        if (this.phase !== 'ended') return;
        this.resetSession();
        if (this.practice) return this.startSession();
        return this.broadcast({ t: 'room' });
      }
      case 'leave': {
        if (seat !== null) {
          if (this.phase === 'lobby' || this.phase === 'ended') { this.seats[seat] = null; this.ready[seat] = false; }
          else this.bench(pl.id, seat);
        }
        this.players.delete(pl.id);
        this.clearTimer(`dc:${pl.id}`);
        pl.send?.({ type: 'closed', reason: 'left' });
        if (this.hostId === pl.id) this.reassignHost();
        if (!this.players.size) return this.close('empty');
        this.broadcast({ t: 'room' });
        return this.schedule();
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Session flow                                                       */
  /* ---------------------------------------------------------------- */

  private startSession() {
    this.participants = new Map();
    this.history = [];
    this.boardNo = 0;
    this.dealer = 0;
    this.winners = null;
    this.firstDealOfSession = true;
    this.benchAtEnd.clear();
    this.phase = 'playing';
    this.seats.forEach((_, s) => this.ensureParticipant(s as Seat));
    this.broadcast({ t: 'sessionStart' });
    this.newDeal();
  }

  private resetSession() {
    this.phase = 'lobby';
    this.board = null;
    this.boardNo = 0;
    this.history = [];
    this.participants = new Map();
    this.winners = null;
    this.countdownEnd = null;
    this.ready = this.seats.map(o => o?.kind === 'bot');
  }

  private newDeal() {
    this.clearTimer('deal');
    for (const [s, pid] of this.reclaims) {
      const occ = this.seats[s];
      const pl = this.players.get(pid);
      if (occ?.kind === 'bot' && occ.standInFor === pid && pl) this.seatHuman(pl, s);
    }
    this.reclaims.clear();
    this.phase = 'playing';
    this.countdownEnd = null;
    this.seats.forEach((_, s) => this.ensureParticipant(s as Seat));
    this.act(() => deal(this.boardNo + 1, this.dealer, this.rng, this.settings).events);
    this.firstDealOfSession = false;
  }

  private act(fn: () => GameEvent[]) {
    withEventHook((e, b) => this.onGameEvent(e, b), fn);
    this.afterChange();
  }

  private onGameEvent(e: GameEvent, b: Board) {
    this.board = b;
    const now = this.clock.now();
    const key = e.t === 'dealt' && this.firstDealOfSession ? 'dealtFirst' : e.t;
    this.busyUntil = Math.max(this.busyUntil, now) + (PACE[key] ?? 0) * this.pace;
    if (e.t === 'boardEnd') this.recordResult(b);
    if (e.t === 'washOffered') return this.broadcast({ t: 'room' });
    this.broadcast(e);
  }

  private afterChange() {
    const b = this.board;
    if (b && b.phase === 'done' && this.phase === 'playing') {
      if (b.result) this.endBoard();
      else if (needsRedeal(b)) {
        this.dealer = nextSeat(this.dealer);
        this.setTimer('deal', this.untilFree(), () => this.newDeal());
      }
    }
    this.schedule();
  }

  private recordResult(b: Board) {
    const r = b.result!;
    const ids = SEATS.map(s => this.occupantId(s));
    const points: Record<string, number> = {};
    SEATS.forEach(s => {
      const id = ids[s];
      const part = this.participants.get(id);
      if (!part) return;
      part.points += r.points[s];
      points[id] = (points[id] ?? 0) + r.points[s];
    });
    const bidder = this.participants.get(ids[r.contract.bidder]);
    if (bidder) { bidder.bids++; if (r.made) bidder.made++; }
    this.history.push({
      board: b.number, contract: r.contract, bidderId: ids[r.contract.bidder], partnerId: ids[r.partner], solo: r.solo,
      made: r.made, bidSideTricks: r.bidSideTricks, points, seatIds: ids,
    });
    this.boardNo = b.number;
  }

  private endBoard() {
    this.dealer = nextSeat(this.dealer);
    for (const pid of this.benchAtEnd) {
      const s = this.seatOf(pid);
      if (s !== null) this.bench(pid, s);
    }
    this.benchAtEnd.clear();
    if (this.boardNo >= this.settings.boards) {
      this.phase = 'ended';
      this.winners = this.computeWinners();
      this.ready = this.seats.map(o => o?.kind === 'bot');
      this.busyUntil = Math.max(this.busyUntil, this.clock.now()) + PACE.sessionEnd * this.pace;
      this.broadcast({ t: 'sessionEnd' });
      return;
    }
    this.phase = 'between';
    this.countdownEnd = null;
    this.ready = SEATS.map(s => this.seats[s]?.kind !== 'human');
    this.broadcast({ t: 'between' });
  }

  private computeWinners(): string[] {
    const parts = [...this.participants.values()];
    if (!parts.length) return [];
    const best = Math.max(...parts.map(p => p.points));
    let top = parts.filter(p => p.points === best);
    if (top.length > 1) {
      const m = Math.max(...top.map(p => p.made));
      top = top.filter(p => p.made === m);
    }
    return top.map(p => p.id);
  }

  private checkBetween() {
    if (this.phase !== 'between') return;
    const humans = this.humansSeated();
    if (humans.length === 0) return;
    if (humans.every(s => this.ready[s])) this.advanceBetween();
  }

  private advanceBetween() {
    if (this.phase !== 'between') return;
    this.clearTimer('countdown');
    for (const s of this.humansSeated()) {
      if (!this.ready[s]) this.bench((this.seats[s] as { pid: string }).pid, s);
    }
    this.newDeal();
  }

  /* ---------------------------------------------------------------- */
  /* Bots & timers                                                      */
  /* ---------------------------------------------------------------- */

  private isBotSeat(s: Seat) {
    const o = this.seats[s];
    return !o || o.kind === 'bot' || this.autoplay[s];
  }

  private untilFree(extra = 0) { return Math.max(0, this.busyUntil - this.clock.now()) + extra; }
  private think() { return (600 + this.botRng.next() * 800) * this.pace; }

  private schedule() {
    this.clearTimer('bot');
    this.clearTimer('turn');
    this.turnDeadline = null;
    const b = this.board;
    if (this.phase !== 'playing' || !b || b.phase === 'done') return;

    if (b.phase === 'wash') {
      const botSeat = b.washPending.find(s => this.isBotSeat(s));
      if (botSeat !== undefined) return this.botTimer(b, () => decideWash(b, botSeat, true));
      return this.humanTimer(b, null, WASH_DECIDE_MS, () => {
        const s = b.washPending[0];
        return s === undefined ? [] : decideWash(b, s, false);
      });
    }
    if (b.claim) {
      const botSeat = b.claim.awaiting.find(s => this.isBotSeat(s));
      if (botSeat !== undefined) return this.botTimer(b, () => respondClaim(b, botSeat, botAcceptsClaim(b)));
      return this.humanTimer(b, null, 30000, () => {
        const s = b.claim?.awaiting[0];
        return s === undefined ? [] : respondClaim(b, s, botAcceptsClaim(b));
      });
    }
    if (b.phase === 'play' && this.settings.callIt) {
      const caller = SEATS.find(s => this.isBotSeat(s) && botWantsCallIt(b, s));
      if (caller !== undefined) return this.botTimer(b, () => ruleCallIt(b, caller, this.settings));
    }
    const s = b.turn;
    if (s === null) return;
    if (this.isBotSeat(s)) return this.botTimer(b, () => this.botMove(b, s));
    if (this.settings.turnTimer) {
      this.humanTimer(b, s, this.settings.turnTimer * 1000, () => {
        this.timeouts[s]++;
        const occ = this.seats[s];
        if (this.timeouts[s] >= 2 && occ?.kind === 'human') this.benchAtEnd.add(occ.pid);
        return this.botMove(b, s);
      });
    }
  }

  private botTimer(b: Board, fn: () => GameEvent[]) {
    this.setTimer('bot', this.untilFree(this.think()), () => {
      if (this.board !== b || this.phase !== 'playing') return;
      this.safeAct(fn);
    });
  }

  private humanTimer(b: Board, seat: Seat | null, ms: number, fn: () => GameEvent[]) {
    const delay = this.untilFree(ms);
    if (seat !== null) this.turnDeadline = { seat, at: this.clock.now() + delay };
    this.setTimer('turn', delay, () => {
      if (this.board !== b || this.phase !== 'playing') return;
      this.safeAct(fn);
    });
  }

  private safeAct(fn: () => GameEvent[]) {
    try { this.act(fn); } catch (e) { this.opts.log?.(`room ${this.code} timer error: ${(e as Error).stack ?? e}`); }
  }

  private botMove(b: Board, s: Seat): GameEvent[] {
    const skill = this.settings.botSkill;
    if (b.phase === 'auction') return ruleBid(b, s, botBid(b, s, skill, this.botRng), this.settings);
    if (b.phase === 'call') return ruleCall(b, s, botCall(b, s), this.settings);
    if (b.phase === 'play') return rulePlay(b, s, botPlay(b, s, skill, this.botRng), this.settings);
    return [];
  }

  private setTimer(name: string, ms: number, fn: () => void) {
    this.clearTimer(name);
    this.timers.set(name, this.clock.set(() => { this.timers.delete(name); fn(); }, ms));
  }
  private clearTimer(name: string) {
    const h = this.timers.get(name);
    if (h !== undefined) { this.clock.clear(h); this.timers.delete(name); }
  }

  /* ---------------------------------------------------------------- */
  /* Seats & people                                                     */
  /* ---------------------------------------------------------------- */

  seatOf(pid: string): Seat | null {
    const i = this.seats.findIndex(o => o?.kind === 'human' && o.pid === pid);
    return i < 0 ? null : (i as Seat);
  }
  private humansSeated(): Seat[] { return SEATS.filter(s => this.seats[s]?.kind === 'human'); }

  private seatHuman(pl: Player, s: Seat) {
    this.seats[s] = { kind: 'human', pid: pl.id };
    this.autoplay[s] = !pl.connected;
    this.timeouts[s] = 0;
    this.ready[s] = false;
    pl.seatedAt = this.clock.now();
    pl.benchedFrom = null;
    this.ensureParticipant(s);
  }

  private bench(pid: string, s: Seat) {
    const pl = this.players.get(pid);
    this.seats[s] = this.newBot(pid);
    this.autoplay[s] = false;
    this.ready[s] = true;
    this.timeouts[s] = 0;
    if (pl) pl.benchedFrom = s;
    this.ensureParticipant(s);
  }

  private newBot(standInFor: string | null): Occupant {
    const usedNames = new Set(this.seats.map(o => (o?.kind === 'bot' ? o.name : null)));
    const usedAnimals = new Set(this.seats.map(o => (o?.kind === 'bot' ? o.animal : o ? this.players.get(o.pid)?.animal : null)));
    const name = BOT_NAMES.find(n => !usedNames.has(n)) ?? `Bot ${this.botCounter + 1}`;
    const freeAnimals = ANIMALS.filter(a => !usedAnimals.has(a));
    const animal = freeAnimals.length ? freeAnimals[this.botRng.int(freeAnimals.length)] : this.botRng.pick(ANIMALS);
    return { kind: 'bot', id: `bot:${++this.botCounter}:${name}`, name, animal, standInFor };
  }

  private occupantId(s: Seat): string {
    const o = this.seats[s];
    return !o ? '' : o.kind === 'human' ? o.pid : o.id;
  }

  private ensureParticipant(s: Seat) {
    if (this.phase === 'lobby') return;
    const o = this.seats[s];
    if (!o) return;
    const id = this.occupantId(s);
    if (this.participants.has(id)) return this.refreshParticipant(id);
    const info = o.kind === 'human'
      ? { name: this.players.get(o.pid)?.name ?? 'Guest', animal: this.players.get(o.pid)?.animal ?? 'fox', bot: false }
      : { name: o.name, animal: o.animal, bot: true };
    this.participants.set(id, { id, ...info, points: 0, bids: 0, made: 0 });
  }

  private refreshParticipant(id: string) {
    const part = this.participants.get(id);
    const pl = this.players.get(id);
    if (part && pl) { part.name = pl.name; part.animal = pl.animal; }
  }

  private reassignHost() {
    const candidates = [...this.players.values()].filter(p => p.connected && p.id !== this.hostId);
    const seated = candidates.filter(p => this.seatOf(p.id) !== null).sort((a, b) => a.seatedAt - b.seatedAt);
    const next = seated[0] ?? candidates.sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (next) this.hostId = next.id;
  }

  /* ---------------------------------------------------------------- */
  /* Views                                                              */
  /* ---------------------------------------------------------------- */

  private broadcast(ev: ClientEvent, except?: string) {
    for (const p of this.players.values()) if (p.connected && p.id !== except) this.sendTo(p, ev);
  }

  private sendTo(p: Player, ev: ClientEvent) {
    if (!p.send) return;
    p.seq++;
    try { p.send({ type: 'snap', seq: p.seq, ev, snap: this.snapshotFor(p) }); } catch { /* transport gone */ }
  }

  snapshotFor(p: Player | string): Snapshot {
    const pl = typeof p === 'string' ? this.players.get(p)! : p;
    const now = this.clock.now();
    const mySeat = this.seatOf(pl.id);
    const b = this.board;
    const light = this.phase === 'ended' ? 3
      : this.phase === 'playing' && b ? lightFor(b.number - 1, this.settings.boards)
      : lightFor(this.boardNo, this.settings.boards);
    return {
      code: this.code,
      practice: this.practice,
      you: pl.id,
      host: this.hostId,
      mySeat,
      phase: this.phase,
      seats: SEATS.map(s => this.seatInfo(s)),
      players: [...this.players.values()].map((x): PlayerInfo => ({
        id: x.id, name: x.name, animal: x.animal, connected: x.connected, seat: this.seatOf(x.id), host: x.id === this.hostId, benchedFrom: x.benchedFrom,
      })),
      settings: { ...this.settings },
      boardNo: this.boardNo,
      light,
      participants: [...this.participants.values()].map(x => ({ ...x })),
      history: this.history.map(h => ({ ...h, points: { ...h.points }, seatIds: [...h.seatIds] })),
      countdown: this.countdownEnd !== null ? Math.max(0, this.countdownEnd - now) : null,
      board: b && this.phase !== 'lobby' ? publicBoard(b) : null,
      me: b && mySeat !== null && this.phase !== 'lobby' ? this.privateView(b, mySeat, now) : null,
      winners: this.winners ? [...this.winners] : null,
    };
  }

  private seatInfo(s: Seat): SeatInfo {
    const o = this.seats[s];
    const base = { connected: true, autoplay: false, standInFor: null, standInName: null, ready: this.ready[s] };
    if (!o) return { kind: 'empty', id: null, name: null, animal: null, color: null, ...base, ready: false };
    if (o.kind === 'bot') {
      return {
        kind: 'bot', id: o.id, name: o.name, animal: o.animal, color: ANIMAL_COLOR[o.animal], ...base,
        standInFor: o.standInFor, standInName: o.standInFor ? this.players.get(o.standInFor)?.name ?? null : null, ready: true,
      };
    }
    const pl = this.players.get(o.pid)!;
    return {
      kind: 'human', id: pl.id, name: pl.name, animal: pl.animal, color: ANIMAL_COLOR[pl.animal], ...base,
      connected: pl.connected, autoplay: this.autoplay[s],
    };
  }

  private privateView(b: Board, s: Seat, now: number): PrivateView {
    return {
      hand: sortHand(b.hands[s], trumpOf(b)),
      role: roleOf(b, s),
      washOffer: b.phase === 'wash' && b.washPending.includes(s) ? { points: washPoints(b.hands[s]) } : null,
      legalBids: b.phase === 'auction' && b.turn === s ? legalBids(b) : null,
      canCall: b.phase === 'call' && b.turn === s,
      legalPlays: legalPlays(b, s),
      canClaim: canClaim(b, s),
      claimRespond: !!b.claim?.awaiting.includes(s),
      canCallIt: canCallIt(b, this.settings),
      turnEndsIn: this.turnDeadline && this.turnDeadline.seat === s ? Math.max(0, this.turnDeadline.at - now) : null,
    };
  }
}

export class RoomError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export function publicBoard(b: Board): PublicBoard {
  const over = b.phase === 'done' && !!b.result;
  const last = b.history[b.history.length - 1];
  return {
    number: b.number,
    dealer: b.dealer,
    phase: b.phase,
    washing: b.phase === 'wash',
    turn: b.turn,
    auction: b.auction.map(a => ({ seat: a.seat, bid: a.bid ? { ...a.bid } : null })),
    contract: b.contract ? { ...b.contract } : null,
    called: b.called,
    revealed: b.revealed,
    partner: b.revealed ? b.partner : null,
    solo: b.revealed ? b.solo : false,
    trumpsBroken: b.trumpsBroken,
    trick: b.trick.map(p => ({ ...p })),
    lastTrick: last ? last.plays.map(p => ({ ...p })) : null,
    lastTrickWinner: last ? last.winner : null,
    leader: b.leader,
    tricksWon: [...b.tricksWon],
    sideTricks: b.revealed && b.contract ? sideTricks(b) : null,
    targets: b.contract ? targets(b.contract.level) : null,
    handCounts: b.hands.map(h => h.length),
    exposed: b.hands.map((h, s) => (over || b.exposed[s] ? sortHand(h, trumpOf(b)) : null)),
    claim: b.claim ? { seat: b.claim.seat, awaiting: [...b.claim.awaiting] } : null,
    result: b.result ? { ...b.result, points: [...b.result.points], contract: { ...b.result.contract } } : null,
    original: over ? b.original.map(h => sortHand(h, trumpOf(b))) : null,
    history: over ? b.history.map(t => ({ plays: t.plays.map(p => ({ ...p })), winner: t.winner })) : null,
  };
}

export function validSettings(s: Partial<Settings>): Partial<Settings> {
  const out: Partial<Settings> = {};
  if (s.boards === 4 || s.boards === 8 || s.boards === 12) out.boards = s.boards;
  if (s.wash === 'choice' || s.wash === 'auto' || s.wash === 'off') out.wash = s.wash;
  if (s.turnTimer === 0 || s.turnTimer === 30 || s.turnTimer === 60) out.turnTimer = s.turnTimer;
  if (typeof s.aids === 'boolean') out.aids = s.aids;
  if (s.botSkill === 'gentle' || s.botSkill === 'canny') out.botSkill = s.botSkill;
  if (typeof s.passIsFinal === 'boolean') out.passIsFinal = s.passIsFinal;
  if (typeof s.goSolo === 'boolean') out.goSolo = s.goSolo;
  if (typeof s.callIt === 'boolean') out.callIt = s.callIt;
  return out;
}
