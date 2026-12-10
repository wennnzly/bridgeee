/**
 * Singapore (floating) bridge — board-level rules. GAME_SPEC.md §2–§3.
 * Pure-ish: functions mutate the Board passed in and return the events produced.
 * No I/O, no timers. Randomness only via the Rng passed to deal().
 */
import {
  Bid, Card, Seat, Strain, Suit, SEATS, bidRank, fullDeck, nextSeat, rankOf, suitOf, washPoints, ALL_BIDS,
} from './cards';
import { Rng } from './rng';

export type WashMode = 'choice' | 'auto' | 'off';
export interface Settings {
  boards: 4 | 8 | 12;
  wash: WashMode;
  turnTimer: 0 | 30 | 60;
  aids: boolean;
  botSkill: 'gentle' | 'canny';
  passIsFinal: boolean;
  goSolo: boolean;
  callIt: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  boards: 8, wash: 'choice', turnTimer: 0, aids: true, botSkill: 'gentle', passIsFinal: false, goSolo: false, callIt: false,
};

export type Phase = 'wash' | 'auction' | 'call' | 'play' | 'done';
export interface AuctionEntry { seat: Seat; bid: Bid | null }
export interface Contract { level: number; strain: Strain; bidder: Seat }
export interface Play { seat: Seat; card: Card }
export interface TrickRecord { plays: Play[]; winner: Seat }

export type EndReason = 'target' | 'claim' | 'callIt';
export interface BoardResult {
  contract: Contract;
  partner: Seat;
  solo: boolean;
  made: boolean;
  bidSideTricks: number;
  defSideTricks: number;
  target: number;      // bidding side's target (6 + L)
  defTarget: number;   // defenders' target (8 − L)
  reason: EndReason;
  callIt?: { seat: Seat; correct: boolean };
  points: number[];    // per seat
}

export interface Board {
  number: number;           // 1-based board number in the session
  dealer: Seat;
  hands: Card[][];          // current hands
  original: Card[][];       // as dealt (for review)
  phase: Phase;
  washPending: Seat[];      // seats still deciding wash/keep (phase 'wash')
  auction: AuctionEntry[];
  passedOut: boolean[];     // only used with passIsFinal
  turn: Seat | null;
  contract: Contract | null;
  called: Card | null;
  partner: Seat | null;     // SECRET until revealed
  solo: boolean;
  revealed: boolean;
  trumpsBroken: boolean;
  trick: Play[];
  leader: Seat;
  tricksWon: number[];
  history: TrickRecord[];
  exposed: boolean[];       // hand laid face-up because of a rejected claim
  claim: { seat: Seat; awaiting: Seat[] } | null;
  result: BoardResult | null;
}

export type GameEvent =
  | { t: 'dealt'; board: number; dealer: Seat }
  | { t: 'washOffered'; seats: Seat[] }
  | { t: 'washed'; seat: Seat; hands: Card[][] }
  | { t: 'allPassed' }
  | { t: 'bid'; seat: Seat; bid: Bid | null }
  | { t: 'auctionEnd'; contract: Contract }
  | { t: 'called'; card: Card; bidder: Seat }
  | { t: 'played'; seat: Seat; card: Card; broke: boolean }
  | { t: 'trickWon'; seat: Seat; plays: Play[] }
  | { t: 'partnerRevealed'; bidder: Seat; partner: Seat; solo: boolean }
  | { t: 'claim'; seat: Seat; hand: Card[] }
  | { t: 'claimResult'; seat: Seat; accepted: boolean }
  | { t: 'callIt'; seat: Seat; correct: boolean }
  | { t: 'boardEnd'; result: BoardResult; hands: Card[][] };

export class RuleError extends Error {}

/** Each event is reported to the hook at the exact moment the board state matches it. */
type Hook = (e: GameEvent, b: Board) => void;
let hook: Hook | null = null;
export function withEventHook<T>(h: Hook, fn: () => T): T {
  const prev = hook; hook = h;
  try { return fn(); } finally { hook = prev; }
}
function emit(b: Board, out: GameEvent[], e: GameEvent) { out.push(e); hook?.(e, b); }
const fail = (msg: string): never => { throw new RuleError(msg); };

/* ------------------------------------------------------------------ */
/* Deal                                                                 */
/* ------------------------------------------------------------------ */

export function deal(number: number, dealer: Seat, rng: Rng, settings: Settings): { board: Board; events: GameEvent[] } {
  const deck = rng.shuffle(fullDeck());
  const hands = SEATS.map(i => deck.slice(i * 13, i * 13 + 13));
  const board: Board = {
    number, dealer, hands, original: hands.map(h => [...h]), phase: 'auction', washPending: [],
    auction: [], passedOut: [false, false, false, false], turn: nextSeat(dealer),
    contract: null, called: null, partner: null, solo: false, revealed: false, trumpsBroken: false,
    trick: [], leader: nextSeat(dealer), tricksWon: [0, 0, 0, 0], history: [], exposed: [false, false, false, false],
    claim: null, result: null,
  };
  const events: GameEvent[] = [];
  emit(board, events, { t: 'dealt', board: number, dealer });
  if (settings.wash !== 'off') {
    const weak = SEATS.filter(s => washPoints(hands[s]) < 3);
    if (weak.length) {
      if (settings.wash === 'auto') {
        board.phase = 'done';
        board.turn = null;
        emit(board, events, { t: 'washed', seat: weak[0], hands: hands.map(h => [...h]) });
      } else {
        board.phase = 'wash';
        board.turn = null;
        board.washPending = weak;
        emit(board, events, { t: 'washOffered', seats: weak });
      }
    }
  }
  return { board, events };
}

export const isWashable = (hand: Card[]) => washPoints(hand) < 3;

export function decideWash(b: Board, seat: Seat, wash: boolean): GameEvent[] {
  if (b.phase !== 'wash' || !b.washPending.includes(seat)) fail('No wash decision pending for this seat');
  if (wash) {
    b.phase = 'done';
    b.washPending = [];
    const out: GameEvent[] = [];
    emit(b, out, { t: 'washed', seat, hands: b.hands.map(h => [...h]) });
    return out;
  }
  b.washPending = b.washPending.filter(s => s !== seat);
  if (!b.washPending.length) { b.phase = 'auction'; b.turn = nextSeat(b.dealer); }
  return [];
}

/** True when the board ended in a wash or all-pass and must be redealt (doesn't count as a board). */
export const needsRedeal = (b: Board) => b.phase === 'done' && !b.result;

/* ------------------------------------------------------------------ */
/* Auction                                                              */
/* ------------------------------------------------------------------ */

export const lastBid = (b: Board): AuctionEntry | null => {
  for (let i = b.auction.length - 1; i >= 0; i--) if (b.auction[i].bid) return b.auction[i];
  return null;
};

export function legalBids(b: Board): Bid[] {
  const lb = lastBid(b);
  const min = lb ? bidRank(lb.bid!) + 1 : 0;
  return ALL_BIDS.filter(x => bidRank(x) >= min);
}

export function bid(b: Board, seat: Seat, bidv: Bid | null, settings: Settings): GameEvent[] {
  if (b.phase !== 'auction') fail('Not in the auction');
  if (b.turn !== seat) fail('Not your turn to bid');
  if (bidv) {
    if (!Number.isInteger(bidv.level) || bidv.level < 1 || bidv.level > 7) fail('Bad level');
    if (!['C', 'D', 'H', 'S', 'NT'].includes(bidv.strain)) fail('Bad strain');
    const lb = lastBid(b);
    if (lb && bidRank(bidv) <= bidRank(lb.bid!)) fail('Bid must be higher than the last bid');
    bidv = { level: bidv.level, strain: bidv.strain };
  }
  b.auction.push({ seat, bid: bidv });
  if (!bidv && settings.passIsFinal) b.passedOut[seat] = true;
  const events: GameEvent[] = [];

  const lb = lastBid(b);
  // all four passed before any bid
  if (!lb && b.auction.length >= 4) {
    b.phase = 'done'; b.turn = null;
    emit(b, events, { t: 'bid', seat, bid: bidv });
    emit(b, events, { t: 'allPassed' });
    return events;
  }
  let ended = false;
  if (lb) {
    if (settings.passIsFinal) {
      // the high bidder is the only one left (everyone else has passed for good)
      ended = SEATS.filter(s => s !== lb.seat).every(s => b.passedOut[s]);
    } else {
      const tail = b.auction.slice(-3);
      ended = tail.length === 3 && tail.every(e => !e.bid) && b.auction[b.auction.length - 4]?.bid != null;
    }
  }
  if (ended && lb) {
    b.contract = { level: lb.bid!.level, strain: lb.bid!.strain, bidder: lb.seat };
    b.phase = 'call';
    b.turn = lb.seat;
    emit(b, events, { t: 'bid', seat, bid: bidv });
    emit(b, events, { t: 'auctionEnd', contract: b.contract });
    return events;
  }
  // next bidder
  let n = nextSeat(seat);
  if (settings.passIsFinal) {
    for (let k = 0; k < 4 && b.passedOut[n]; k++) n = nextSeat(n);
    if (!lb && SEATS.every(s => b.passedOut[s])) {
      b.phase = 'done'; b.turn = null;
      emit(b, events, { t: 'bid', seat, bid: bidv });
      emit(b, events, { t: 'allPassed' });
      return events;
    }
  }
  b.turn = n;
  emit(b, events, { t: 'bid', seat, bid: bidv });
  return events;
}

/* ------------------------------------------------------------------ */
/* Calling the partner                                                  */
/* ------------------------------------------------------------------ */

export function canCall(b: Board, seat: Seat, c: Card, settings: Settings): boolean {
  if (b.phase !== 'call' || b.contract?.bidder !== seat) return false;
  if (!/^[CDHS](1[0-4]|[2-9])$/.test(c)) return false;
  if (b.hands[seat].includes(c) && !settings.goSolo) return false;
  return true;
}

export function call(b: Board, seat: Seat, c: Card, settings: Settings): GameEvent[] {
  if (!canCall(b, seat, c, settings)) fail('You can’t call that card');
  const holder = SEATS.find(s => b.hands[s].includes(c))!;
  b.called = c;
  b.partner = holder;
  b.solo = holder === seat;
  b.phase = 'play';
  const k = b.contract!;
  b.leader = k.strain === 'NT' ? k.bidder : nextSeat(k.bidder);
  b.turn = b.leader;
  const out: GameEvent[] = [];
  emit(b, out, { t: 'called', card: c, bidder: seat });
  return out;
}

/* ------------------------------------------------------------------ */
/* Play                                                                 */
/* ------------------------------------------------------------------ */

export const trumpOf = (b: Board): Suit | null => (b.contract && b.contract.strain !== 'NT' ? (b.contract.strain as Suit) : null);

export function legalPlays(b: Board, seat: Seat): Card[] {
  if (b.phase !== 'play' || b.turn !== seat || b.claim) return [];
  const h = b.hands[seat];
  const trump = trumpOf(b);
  if (!b.trick.length) {
    if (trump && !b.trumpsBroken) {
      const non = h.filter(c => suitOf(c) !== trump);
      if (non.length) return non;
    }
    return [...h];
  }
  const led = suitOf(b.trick[0].card);
  const f = h.filter(c => suitOf(c) === led);
  return f.length ? f : [...h];
}

/** Why a card can't be played right now (for the "why can't I play this?" aid). */
export function illegalReason(b: Board, seat: Seat, c: Card): string | null {
  if (legalPlays(b, seat).includes(c)) return null;
  if (b.turn !== seat) return 'Wait for your turn';
  const trump = trumpOf(b);
  if (!b.trick.length && trump && suitOf(c) === trump && !b.trumpsBroken) return 'Trumps aren’t broken yet';
  if (b.trick.length) return `Must follow ${({ C: '♣', D: '♦', H: '♥', S: '♠' } as const)[suitOf(b.trick[0].card)]}`;
  return 'Can’t play that now';
}

export function beats(c: Card, w: Card, led: Suit, trump: Suit | null): boolean {
  const cs = suitOf(c), ws = suitOf(w);
  if (cs === ws) return rankOf(c) > rankOf(w);
  if (trump && cs === trump) return true;
  return false;
}
export function trickWinner(plays: Play[], trump: Suit | null): Play {
  const led = suitOf(plays[0].card);
  return plays.reduce((best, p) => (beats(p.card, best.card, led, trump) ? p : best), plays[0]);
}

export const onBidSide = (b: Board, s: Seat) => s === b.contract?.bidder || s === b.partner;
export function sideTricks(b: Board) {
  let bid = 0, def = 0;
  SEATS.forEach(s => (onBidSide(b, s) ? (bid += b.tricksWon[s]) : (def += b.tricksWon[s])));
  return { bid, def };
}
export const targets = (level: number) => ({ bid: 6 + level, def: 8 - level });

export function play(b: Board, seat: Seat, c: Card, settings: Settings): GameEvent[] {
  if (b.phase !== 'play') fail('Not in play');
  if (b.claim) fail('A claim is being decided');
  if (b.turn !== seat) fail('Not your turn');
  if (!legalPlays(b, seat).includes(c)) fail('That card can’t be played now');
  const trump = trumpOf(b);
  const h = b.hands[seat];
  h.splice(h.indexOf(c), 1);
  let broke = false;
  if (trump && suitOf(c) === trump && !b.trumpsBroken) {
    const led = b.trick.length ? suitOf(b.trick[0].card) : trump;
    // broken when trumped in on another suit, or led because the hand held only trumps
    if (led !== trump || !b.trick.length) { b.trumpsBroken = true; broke = true; }
  }
  b.trick.push({ seat, card: c });
  const events: GameEvent[] = [];
  const done = b.trick.length === 4;
  b.turn = done ? null : nextSeat(seat);
  emit(b, events, { t: 'played', seat, card: c, broke });
  if (c === b.called && !b.revealed) {
    b.revealed = true;
    emit(b, events, { t: 'partnerRevealed', bidder: b.contract!.bidder, partner: b.partner!, solo: b.solo });
  }
  if (!done) return events;

  const win = trickWinner(b.trick, trump);
  b.tricksWon[win.seat]++;
  const plays = b.trick;
  b.history.push({ plays, winner: win.seat });
  b.trick = [];
  b.leader = win.seat;
  b.turn = win.seat;

  const st = sideTricks(b), tg = targets(b.contract!.level);
  const tricksLeft = 13 - b.history.length;
  const over = settings.callIt ? tricksLeft === 0 : st.bid >= tg.bid || st.def >= tg.def;
  if (over) b.turn = null;
  emit(b, events, { t: 'trickWon', seat: win.seat, plays });
  if (over) finish(b, events, st.bid >= tg.bid, 'target');
  return events;
}

function finish(b: Board, ev: GameEvent[], made: boolean, reason: EndReason, extra?: Partial<BoardResult>) {
  if (!b.revealed) {
    b.revealed = true;
    b.turn = null;
    emit(b, ev, { t: 'partnerRevealed', bidder: b.contract!.bidder, partner: b.partner!, solo: b.solo });
  }
  const k = b.contract!, L = k.level, st = sideTricks(b), tg = targets(L);
  const points = [0, 0, 0, 0];
  if (made) {
    if (b.solo) points[k.bidder] = 4 * L;
    else { points[k.bidder] = 2 * L; points[b.partner!] = L; }
  } else {
    SEATS.forEach(s => { if (!onBidSide(b, s)) points[s] = L; });
  }
  b.result = {
    contract: { ...k }, partner: b.partner!, solo: b.solo, made, bidSideTricks: st.bid, defSideTricks: st.def,
    target: tg.bid, defTarget: tg.def, reason, points, ...extra,
  };
  b.phase = 'done';
  b.turn = null;
  b.claim = null;
  emit(b, ev, { t: 'boardEnd', result: b.result, hands: b.hands.map(h => [...h]) });
}

/* ------------------------------------------------------------------ */
/* Claims & "Call it"                                                   */
/* ------------------------------------------------------------------ */

export function canClaim(b: Board, seat: Seat): boolean {
  return b.phase === 'play' && !b.claim && b.revealed && b.turn === seat && b.trick.length === 0 && b.hands[seat].length <= 6 && b.hands[seat].length > 0;
}

export function claim(b: Board, seat: Seat): GameEvent[] {
  if (!canClaim(b, seat)) fail('You can’t claim right now');
  const mine = onBidSide(b, seat);
  b.claim = { seat, awaiting: SEATS.filter(s => onBidSide(b, s) !== mine) };
  b.exposed[seat] = true;
  const out: GameEvent[] = [];
  emit(b, out, { t: 'claim', seat, hand: [...b.hands[seat]] });
  return out;
}

export function respondClaim(b: Board, seat: Seat, accept: boolean): GameEvent[] {
  if (!b.claim || !b.claim.awaiting.includes(seat)) fail('No claim to answer');
  const cl = b.claim!;
  const out: GameEvent[] = [];
  if (!accept) {
    b.claim = null; // hand stays exposed: the cost of a bad claim
    emit(b, out, { t: 'claimResult', seat: cl.seat, accepted: false });
    return out;
  }
  cl.awaiting = cl.awaiting.filter(s => s !== seat);
  if (cl.awaiting.length) return [];
  // accepted: claimant's side takes every remaining trick
  const remaining = b.hands[cl.seat].length;
  b.tricksWon[cl.seat] += remaining;
  b.turn = null;
  emit(b, out, { t: 'claimResult', seat: cl.seat, accepted: true });
  const mine = onBidSide(b, cl.seat);
  const st = sideTricks(b), tg = targets(b.contract!.level);
  const made = mine ? st.bid >= tg.bid : !(st.def >= tg.def);
  finish(b, out, made, 'claim');
  return out;
}

/**
 * True when every card in `seat`'s hand is a sure winner if led from the top:
 * nobody on the other side holds a higher card in that suit, and (outside NT)
 * no opponent can ruff (they hold no trumps, or the card is itself a trump).
 * Used by bots to accept or reject claims.
 */
export function claimIsSafe(b: Board, seat: Seat): boolean {
  const trump = trumpOf(b);
  const mine = onBidSide(b, seat);
  const opps = SEATS.filter(s => onBidSide(b, s) !== mine);
  const oppCards = opps.flatMap(s => b.hands[s]);
  const oppHasTrump = !!trump && oppCards.some(c => suitOf(c) === trump);
  for (const c of b.hands[seat]) {
    const s = suitOf(c);
    if (oppCards.some(o => suitOf(o) === s && rankOf(o) > rankOf(c))) return false;
    if (trump && s !== trump && oppHasTrump) {
      // a ruff is possible if some opponent is void in this suit
      if (opps.some(o => b.hands[o].length && !b.hands[o].some(x => suitOf(x) === s) && b.hands[o].some(x => suitOf(x) === trump))) return false;
    }
  }
  return true;
}

export function canCallIt(b: Board, settings: Settings): boolean {
  return settings.callIt && b.phase === 'play' && !b.claim;
}

export function callIt(b: Board, seat: Seat, settings: Settings): GameEvent[] {
  if (!canCallIt(b, settings)) fail('You can’t call it now');
  const mine = onBidSide(b, seat);
  const st = sideTricks(b), tg = targets(b.contract!.level);
  const correct = mine ? st.bid >= tg.bid : st.def >= tg.def;
  // correct → caller's side wins; wrong → the other side wins
  const bidSideWins = mine === correct;
  const out: GameEvent[] = [];
  b.turn = null;
  emit(b, out, { t: 'callIt', seat, correct });
  finish(b, out, bidSideWins, 'callIt', { callIt: { seat, correct } });
  return out;
}

/** The seat's role as that player knows it. */
export function roleOf(b: Board, seat: Seat): 'bidder' | 'partner' | 'defender' | null {
  if (!b.contract || b.phase === 'auction' || b.phase === 'wash' || (b.phase === 'call' && !b.called)) {
    return b.contract && b.contract.bidder === seat ? 'bidder' : null;
  }
  if (seat === b.contract.bidder) return 'bidder';
  if (seat === b.partner) return 'partner';
  return 'defender';
}
