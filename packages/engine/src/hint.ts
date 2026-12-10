/** Learning aids: trick estimate, bid hint, call hint. GAME_SPEC.md §8. */
import { Bid, Card, Strain, Suit, SUITS, SUIT_NAME, SUIT_NAME_ONE, bidLabel, bidRank, card, cardLabel, rankOf, suitOf, STRAINS } from './cards';
import { Board, lastBid } from './rules';

/** Tricks the partner is expected to bring. Tuned with the bot soak so auctions rarely all-pass. */
export const PARTNER_TRICKS = 3;

export interface Estimate {
  tricks: number;            // estimated tricks in the best strain, on your own
  aces: number;
  best: Strain;
  lengths: Record<Suit, number>;
  byStrain: Record<Strain, number>;
  honours: Record<Suit, string>; // e.g. "A K Q"
}

const HONOUR_LABEL: Record<number, string> = { 14: 'A', 13: 'K', 12: 'Q', 11: 'J' };

/** Losers among the top three cards of a suit (losing-trick count). */
function losers(rs: number[]): number {
  if (!rs.length) return 0;
  if (rs.length === 1) return rs[0] === 14 ? 0 : 1;
  if (rs.length === 2) return (rs.includes(14) ? 0 : 1) + (rs.includes(13) ? 0 : 1);
  const top = rs.slice(0, 3);
  return [14, 13, 12].filter(r => !top.includes(r)).length;
}

/** Honour tricks in a suit that isn't trumps. */
function sideTricks(rs: number[]): number {
  const n = rs.length, A = rs.includes(14), K = rs.includes(13), Q = rs.includes(12);
  let t = 0;
  if (A) t += 1;
  if (K) t += A ? 1 : n >= 2 ? 0.5 : 0;
  if (Q) t += A && K ? 1 : (A || K) && n >= 3 ? 0.5 : 0;
  return Math.min(t, n);
}

export function estimate(hand: Card[]): Estimate {
  const rs = { C: [] as number[], D: [] as number[], H: [] as number[], S: [] as number[] };
  hand.forEach(c => rs[suitOf(c)].push(rankOf(c)));
  SUITS.forEach(s => rs[s].sort((a, b) => b - a));
  const lengths = { C: rs.C.length, D: rs.D.length, H: rs.H.length, S: rs.S.length } as Record<Suit, number>;
  const honours = Object.fromEntries(SUITS.map(s => [s, rs[s].filter(r => r >= 11).map(r => HONOUR_LABEL[r]).join(' ')])) as Record<Suit, string>;
  const aces = SUITS.filter(s => rs[s].includes(14)).length;
  const side = Object.fromEntries(SUITS.map(s => [s, sideTricks(rs[s])])) as Record<Suit, number>;
  const byStrain = {} as Record<Strain, number>;
  for (const t of SUITS) {
    const trumpTricks = lengths[t] >= 3 ? lengths[t] - losers(rs[t]) : side[t];
    byStrain[t] = trumpTricks + SUITS.filter(s => s !== t).reduce((a, s) => a + side[s], 0);
  }
  byStrain.NT = SUITS.reduce((a, s) => a + side[s], 0);
  const longest = Math.max(...SUITS.map(s => lengths[s]));
  let best: Strain = [...SUITS].reverse().reduce((b, s) => (byStrain[s] > byStrain[b] ? s : b), 'S' as Suit);
  if (longest <= 4 && aces >= 3) best = 'NT';
  return { tricks: byStrain[best], aces, best, lengths, byStrain, honours };
}

export function maxLevel(est: number, noise = 0) {
  return Math.floor(est + PARTNER_TRICKS + noise - 6);
}

/** Cheapest legal bid in `strain` that is at most `level`, or null. */
export function cheapestBid(b: Board, strain: Strain, level: number): Bid | null {
  const lb = lastBid(b);
  for (let l = 1; l <= Math.min(7, level); l++) {
    const x = { level: l, strain };
    if (!lb || bidRank(x) > bidRank(lb.bid!)) return x;
  }
  return null;
}

export interface BidHint { bid: Bid | null; note: string }

export function bidHint(b: Board, hand: Card[]): BidHint {
  const e = estimate(hand);
  const est = Math.round(e.tricks * 2) / 2;
  const lvl = maxLevel(e.tricks);
  const strain = e.best;
  const want = cheapestBid(b, strain, lvl);
  const what = describeHand(e, strain);
  const tricks = `${est % 1 ? est.toFixed(1) : est} trick${est === 1 ? '' : 's'}`;
  if (want) {
    return { bid: want, note: `${what} ≈ ${tricks}. With a partner’s ~${PARTNER_TRICKS}, bid ${bidLabel(want)}.` };
  }
  const lb = lastBid(b);
  if (lvl < 1) return { bid: null, note: `${what} ≈ ${tricks}. You’d want about ${7 - PARTNER_TRICKS} to bid. Pass.` };
  return { bid: null, note: `${what} ≈ ${tricks}, good for ${lvl}${strain === 'NT' ? 'NT' : ''} at most. ${lb ? bidLabel(lb.bid) : 'That'} is already higher. Pass.` };
}

function describeHand(e: Estimate, strain: Strain): string {
  if (strain === 'NT') return `${e.aces} aces and no long suit`;
  const s = strain as Suit;
  const h = e.honours[s];
  const sideAces = e.aces - (h.includes('A') ? 1 : 0);
  return `${e.lengths[s]} ${SUIT_NAME[s]}${h ? ` (${h})` : ''}${sideAces ? ` + ${sideAces} side ace${sideAces > 1 ? 's' : ''}` : ''}`;
}

export const BID_MEANING = (x: Bid) => `${bidLabel(x)} = ${6 + x.level} tricks with a partner`;

/** Call hint: the highest trump you’re missing (NT: your missing ace in your longest suit). */
export function suggestCall(hand: Card[], strain: Strain): Card {
  const has = new Set(hand);
  const missingTop = (s: Suit) => { for (let r = 14; r >= 2; r--) if (!has.has(card(s, r))) return card(s, r); return null; };
  if (strain !== 'NT') {
    const c = missingTop(strain as Suit);
    if (c) return c;
  }
  const lengths = SUITS.map(s => ({ s, n: hand.filter(c => suitOf(c) === s).length }))
    .sort((a, b) => b.n - a.n || STRAINS.indexOf(b.s) - STRAINS.indexOf(a.s));
  for (const { s } of lengths) if (!has.has(card(s, 14))) return card(s, 14);
  for (const { s } of lengths) if (!has.has(card(s, 13))) return card(s, 13);
  for (const { s } of lengths) { const c = missingTop(s); if (c) return c; }
  return 'C2';
}

export function callNote(c: Card) {
  return `Your partner will hold the ${cardLabel(c)}, the card you need most.`;
}

export { SUIT_NAME_ONE };
