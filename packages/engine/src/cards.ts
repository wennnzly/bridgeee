export type Suit = 'C' | 'D' | 'H' | 'S';
export type Strain = Suit | 'NT';
/** A card id: suit letter + rank number (2..14, where 11=J 12=Q 13=K 14=A), e.g. "S14" = A♠. */
export type Card = string;
export type Seat = 0 | 1 | 2 | 3;

export const SUITS: Suit[] = ['C', 'D', 'H', 'S'];
/** Strain rank, lowest first: ♣ < ♦ < ♥ < ♠ < NT. */
export const STRAINS: Strain[] = ['C', 'D', 'H', 'S', 'NT'];
export const SEATS: Seat[] = [0, 1, 2, 3];

export const suitOf = (c: Card) => c[0] as Suit;
export const rankOf = (c: Card) => parseInt(c.slice(1), 10);
export const card = (s: Suit, r: number): Card => `${s}${r}`;
export const nextSeat = (s: Seat, n = 1) => (((s + n) % 4) + 4) % 4 as Seat;

export const RANK_LABEL: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const rankLabel = (r: number) => RANK_LABEL[r] ?? String(r);
export const SUIT_SYMBOL: Record<Strain, string> = { C: '♣', D: '♦', H: '♥', S: '♠', NT: 'NT' };
export const SUIT_NAME: Record<Suit, string> = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades' };
export const SUIT_NAME_ONE: Record<Suit, string> = { C: 'club', D: 'diamond', H: 'heart', S: 'spade' };
export const cardLabel = (c: Card) => `${rankLabel(rankOf(c))}${SUIT_SYMBOL[suitOf(c)]}`;
export const RANK_NAME: Record<number, string> = { 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' };
export const cardName = (c: Card) => `${RANK_NAME[rankOf(c)] ?? rankOf(c)} of ${SUIT_NAME[suitOf(c)]}`;

export function fullDeck(): Card[] {
  const d: Card[] = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) d.push(card(s, r));
  return d;
}

/** Wash points (GAME_SPEC §2.2): A = 2, K/Q/J = 1. */
export function washPoints(hand: Card[]): number {
  let p = 0;
  for (const c of hand) { const r = rankOf(c); p += r === 14 ? 2 : r >= 11 ? 1 : 0; }
  return p;
}

/** Display order used in hands: ♠ ♥ ♣ ♦ (alternating colours), high to low. */
const HAND_ORDER: Suit[] = ['S', 'H', 'C', 'D'];
export function sortHand(hand: Card[], trump: Strain | null = null): Card[] {
  let order = HAND_ORDER;
  if (trump && trump !== 'NT') {
    // trumps first, keep colours alternating where possible
    const rest = HAND_ORDER.filter(s => s !== trump);
    const red = (s: Suit) => s === 'H' || s === 'D';
    const tRed = red(trump);
    const a = rest.filter(s => red(s) !== tRed), b = rest.filter(s => red(s) === tRed);
    order = [trump, a[0], b[0], a[1] ?? b[1]].filter(Boolean) as Suit[];
    if (order.length < 4) order = [trump, ...rest];
  }
  return [...hand].sort((x, y) => order.indexOf(suitOf(x)) - order.indexOf(suitOf(y)) || rankOf(y) - rankOf(x));
}

export interface Bid { level: number; strain: Strain }
export const bidRank = (b: Bid) => (b.level - 1) * 5 + STRAINS.indexOf(b.strain);
export const bidLabel = (b: Bid | null) => (b ? `${b.level}${SUIT_SYMBOL[b.strain]}` : 'Pass');
export const ALL_BIDS: Bid[] = (() => {
  const out: Bid[] = [];
  for (let l = 1; l <= 7; l++) for (const s of STRAINS) out.push({ level: l, strain: s });
  return out;
})();
