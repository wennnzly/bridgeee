/** Bots (GAME_SPEC.md §9). They only use what their seat could know. */
import { Bid, Card, Seat, SEATS, Suit, rankOf, suitOf, SUITS } from './cards';
import { Rng } from './rng';
import {
  Board, claimIsSafe, legalPlays, onBidSide, sideTricks, targets, trickWinner, trumpOf, beats,
} from './rules';
import { cheapestBid, estimate, maxLevel, suggestCall } from './hint';

export type Skill = 'gentle' | 'canny';

export function botWantsWash(): boolean { return true; }

export function botBid(b: Board, seat: Seat, skill: Skill, rng: Rng): Bid | null {
  const e = estimate(b.hands[seat]);
  const noise = skill === 'canny' ? rng.range(-0.5, 0.5) : 0;
  const lvl = maxLevel(e.tricks, noise);
  if (lvl < 1) return null;
  const pick = cheapestBid(b, e.best, lvl);
  if (pick) return pick;
  // canny bots will also try their second-best suit
  if (skill === 'canny') {
    const second = SUITS.filter(s => s !== e.best).sort((x, y) => e.byStrain[y] - e.byStrain[x])[0];
    const lvl2 = maxLevel(e.byStrain[second], noise);
    if (second && e.lengths[second] >= 5 && lvl2 >= 1) return cheapestBid(b, second, lvl2);
  }
  return null;
}

export function botCall(b: Board, seat: Seat): Card {
  return suggestCall(b.hands[seat], b.contract!.strain);
}

/** Who this seat knows to be its teammate (null if it can't know yet). */
export function knownTeammate(b: Board, seat: Seat): Seat | null {
  if (!b.contract) return null;
  const bidder = b.contract.bidder;
  if (b.solo && b.revealed) return null;
  if (seat === b.partner && seat !== bidder) return bidder;
  if (!b.revealed) return null;
  if (seat === bidder) return b.partner === bidder ? null : b.partner;
  return SEATS.find(s => s !== seat && s !== bidder && s !== b.partner) ?? null;
}

function playedCards(b: Board): Set<Card> {
  const out = new Set<Card>();
  b.history.forEach(t => t.plays.forEach(p => out.add(p.card)));
  b.trick.forEach(p => out.add(p.card));
  return out;
}

/** Is `c` the highest unplayed card of its suit, from this seat's point of view? */
function isTop(b: Board, seat: Seat, c: Card): boolean {
  const gone = playedCards(b), mine = new Set(b.hands[seat]);
  const s = suitOf(c);
  for (let r = 14; r > rankOf(c); r--) { const x = `${s}${r}`; if (!gone.has(x) && !mine.has(x)) return false; }
  return true;
}

const low = (cs: Card[]) => [...cs].sort((a, b) => rankOf(a) - rankOf(b))[0];
const high = (cs: Card[]) => [...cs].sort((a, b) => rankOf(b) - rankOf(a))[0];

export function botPlay(b: Board, seat: Seat, skill: Skill, rng: Rng): Card {
  const legal = legalPlays(b, seat);
  if (legal.length === 1) return legal[0];
  const trump = trumpOf(b);
  const mate = knownTeammate(b, seat);
  const myRoleBid = onBidSide(b, seat);

  if (!b.trick.length) return lead(b, seat, legal, skill, trump, myRoleBid, rng);

  const led = suitOf(b.trick[0].card);
  const cur = trickWinner(b.trick, trump);
  const lastToPlay = b.trick.length === 3;
  const winners = legal.filter(c => beats(c, cur.card, led, trump));
  const mateWinning = mate !== null && cur.seat === mate;

  if (mateWinning && (lastToPlay || isTop(b, seat, cur.card) || (trump && suitOf(cur.card) === trump && led !== trump))) {
    return discard(legal, trump);
  }
  if (winners.length) {
    // win as cheaply as possible; if not last, win with a top card when we can
    const following = winners.filter(c => suitOf(c) === led);
    if (following.length) {
      if (!lastToPlay && skill === 'canny') {
        const tops = following.filter(c => isTop(b, seat, c));
        if (tops.length) return low(tops);
      }
      return lastToPlay ? low(following) : high(following);
    }
    // ruffing: only if the trick is worth it (always, for gentle)
    return low(winners);
  }
  return discard(legal, trump);
}

function discard(legal: Card[], trump: Suit | null): Card {
  const non = legal.filter(c => suitOf(c) !== trump);
  const pool = non.length ? non : legal;
  // throw the lowest card from the shortest suit
  const bySuit = new Map<Suit, Card[]>();
  pool.forEach(c => bySuit.set(suitOf(c), [...(bySuit.get(suitOf(c)) ?? []), c]));
  const shortest = [...bySuit.values()].sort((a, b) => a.length - b.length || rankOf(low(a)) - rankOf(low(b)))[0];
  return low(shortest);
}

function lead(b: Board, seat: Seat, legal: Card[], skill: Skill, trump: Suit | null, bidSide: boolean, rng: Rng): Card {
  // draw trumps as the bidding side (canny), when we hold the top trump
  if (skill === 'canny' && trump && bidSide && b.revealed) {
    const tr = legal.filter(c => suitOf(c) === trump);
    const top = tr.find(c => isTop(b, seat, c));
    if (top) return top;
  }
  // cash a sure winner in a side suit
  const tops = legal.filter(c => suitOf(c) !== trump && isTop(b, seat, c));
  if (tops.length) return high(tops);
  // otherwise lead low from the longest non-trump suit
  const bySuit = new Map<Suit, Card[]>();
  legal.forEach(c => bySuit.set(suitOf(c), [...(bySuit.get(suitOf(c)) ?? []), c]));
  const groups = [...bySuit.entries()].filter(([s]) => s !== trump);
  const pool = groups.length ? groups : [...bySuit.entries()];
  pool.sort((a, b) => b[1].length - a[1].length || (rng.next() - 0.5));
  return low(pool[0][1]);
}

export function botAcceptsClaim(b: Board): boolean {
  return !!b.claim && claimIsSafe(b, b.claim.seat);
}

/** In "Call it" games: a bot calls only when it can prove its side has reached the target. */
export function botWantsCallIt(b: Board, seat: Seat): boolean {
  if (!b.contract || b.phase !== 'play') return false;
  const tg = targets(b.contract.level);
  const mate = knownTeammate(b, seat);
  const amBid = onBidSide(b, seat);
  const solo = b.solo && b.revealed && seat === b.contract.bidder;
  if (mate === null && !solo) return false;
  const st = sideTricks(b);
  return amBid ? st.bid >= tg.bid : st.def >= tg.def;
}

export const BOT_NAMES = ['Biscuit', 'Crumpet', 'Pudding', 'Muffin', 'Scone', 'Toffee', 'Pickle', 'Teacake'];

