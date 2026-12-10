import { describe, expect, it } from 'vitest';
import {
  Board, Card, DEFAULT_SETTINGS, GameEvent, Rng, Seat, Settings, bid, call, callIt, claim, claimIsSafe, deal, decideWash,
  legalPlays, needsRedeal, play, respondClaim, roleOf, washPoints, illegalReason, bidHint, suggestCall, fullDeck,
} from '../src';

const S = (o: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, wash: 'off', ...o });

/** Build a board with chosen hands (each hand 13 cards, or fewer for endgames). */
function boardWith(hands: Card[][], dealer: Seat = 0, settings = S()): Board {
  const { board } = deal(1, dealer, new Rng(1), settings);
  board.hands = hands.map(h => [...h]);
  board.original = hands.map(h => [...h]);
  return board;
}
const suitRun = (s: string, ranks: number[]) => ranks.map(r => `${s}${r}`);

/** A fixed, fully specified deal used by several tests. */
const H: Card[][] = [
  [...suitRun('S', [14, 13, 12, 11, 10]), ...suitRun('H', [2, 3, 4]), ...suitRun('D', [2, 3]), ...suitRun('C', [2, 3, 4])],
  [...suitRun('S', [9, 8, 7]), ...suitRun('H', [14, 13, 12, 11]), ...suitRun('D', [4, 5, 6]), ...suitRun('C', [5, 6, 7])],
  [...suitRun('S', [6, 5, 4]), ...suitRun('H', [10, 9, 8]), ...suitRun('D', [14, 13, 12, 11]), ...suitRun('C', [8, 9, 10])],
  [...suitRun('S', [3, 2]), ...suitRun('H', [7, 6, 5]), ...suitRun('D', [10, 9, 8, 7]), ...suitRun('C', [14, 13, 12, 11])],
];

function auctionTo(b: Board, seq: (string | null)[], settings = S()) {
  const ev: GameEvent[] = [];
  for (const x of seq) {
    const bidv = x ? { level: +x[0], strain: x.slice(1) as 'S' } : null;
    ev.push(...bid(b, b.turn!, bidv, settings));
  }
  return ev;
}

describe('deal & wash', () => {
  it('deals 13 distinct cards to each seat', () => {
    const { board } = deal(1, 0, new Rng(42), S());
    expect(board.hands.every(h => h.length === 13)).toBe(true);
    expect(new Set(board.hands.flat()).size).toBe(52);
  });

  it('counts wash points A=2, K/Q/J=1', () => {
    expect(washPoints(['S14', 'H13', 'D12', 'C11', 'C2'])).toBe(5);
    expect(washPoints(['S10', 'H9', 'D8'])).toBe(0);
  });

  it('offers a wash for a weak hand and redeals if taken', () => {
    let found = false;
    for (let seed = 1; seed < 200 && !found; seed++) {
      const { board, events } = deal(1, 0, new Rng(seed), S({ wash: 'choice' }));
      if (board.phase !== 'wash') continue;
      found = true;
      expect(events.map(e => e.t)).toEqual(['dealt', 'washOffered']);
      const s = board.washPending[0];
      expect(washPoints(board.hands[s])).toBeLessThan(3);
      const ev = decideWash(board, s, true);
      expect(ev[0].t).toBe('washed');
      expect(needsRedeal(board)).toBe(true);
    }
    expect(found).toBe(true);
  });

  it('goes to the auction when every weak hand keeps', () => {
    for (let seed = 1; seed < 300; seed++) {
      const { board } = deal(1, 2, new Rng(seed), S({ wash: 'choice' }));
      if (board.phase !== 'wash') continue;
      for (const s of [...board.washPending]) decideWash(board, s, false);
      expect(board.phase).toBe('auction');
      expect(board.turn).toBe(3);
      return;
    }
    throw new Error('no washable deal found');
  });

  it('auto mode washes without asking', () => {
    for (let seed = 1; seed < 300; seed++) {
      const { board, events } = deal(1, 0, new Rng(seed), S({ wash: 'auto' }));
      if (!events.some(e => e.t === 'washed')) continue;
      expect(needsRedeal(board)).toBe(true);
      return;
    }
    throw new Error('no washable deal found');
  });
});

describe('auction', () => {
  it('starts left of the dealer, requires higher bids, ends after three passes', () => {
    const b = boardWith(H, 3);
    expect(b.turn).toBe(0);
    auctionTo(b, ['1S', '1NT']);
    expect(() => bid(b, 2, { level: 1, strain: 'H' }, S())).toThrow();
    const ev = auctionTo(b, ['2S', null, null, null]);
    expect(b.phase).toBe('call');
    expect(b.contract).toEqual({ level: 2, strain: 'S', bidder: 2 });
    expect(ev.at(-1)!.t).toBe('auctionEnd');
  });

  it('passing does not lock you out by default', () => {
    const b = boardWith(H, 3);
    auctionTo(b, [null, '1C', null, null, '1H', null, null, null]);
    expect(b.contract).toEqual({ level: 1, strain: 'H', bidder: 0 });
  });

  it('all four passing throws the deal in', () => {
    const b = boardWith(H, 0);
    const ev = auctionTo(b, [null, null, null, null]);
    expect(ev.at(-1)!.t).toBe('allPassed');
    expect(needsRedeal(b)).toBe(true);
  });

  it('pass is final (house rule) skips players who passed', () => {
    const st = S({ passIsFinal: true });
    const b = boardWith(H, 3, st);
    auctionTo(b, [null, '1C', '1D'], st); // seat 0 passes for good; 1 bids; 2 bids
    expect(b.turn).toBe(3);
    auctionTo(b, [null, '1H', null], st); // 3 out; 1 bids 1H; 2 out → only bidder left
    expect(b.phase).toBe('call');
    expect(b.contract?.bidder).toBe(1);
  });
});

describe('calling and play', () => {
  function toPlay(strain: 'S' | 'NT' | 'H', bidder: Seat, calledCard: Card, settings = S()) {
    const b = boardWith(H, ((bidder + 3) % 4) as Seat, settings);
    // bidder opens, everyone passes
    auctionTo(b, [`1${strain}`, null, null, null], settings);
    expect(b.contract?.bidder).toBe(bidder);
    call(b, bidder, calledCard, settings);
    return b;
  }

  it('cannot call a card in your own hand (without go-solo)', () => {
    const b = boardWith(H, 3);
    auctionTo(b, ['1S', null, null, null]);
    expect(() => call(b, 0, 'S14', S())).toThrow();
    call(b, 0, 'H14', S());
    expect(b.partner).toBe(1);
    expect(roleOf(b, 0)).toBe('bidder');
    expect(roleOf(b, 1)).toBe('partner');
    expect(roleOf(b, 2)).toBe('defender');
  });

  it('suit contract: bidder’s left leads; NT: bidder leads', () => {
    expect(toPlay('S', 0, 'H14').turn).toBe(1);
    expect(toPlay('NT', 0, 'H14').turn).toBe(0);
  });

  it('cannot lead trumps until broken (unless only trumps)', () => {
    const b = toPlay('S', 0, 'H14');
    // seat 1 leads; holds spades 9 8 7 but trumps aren't broken
    expect(legalPlays(b, 1).some(c => c[0] === 'S')).toBe(false);
    expect(illegalReason(b, 1, 'S9')).toMatch(/broken/);
    // force an only-trumps hand
    b.hands[1] = ['S9', 'S8'];
    expect(legalPlays(b, 1)).toEqual(['S9', 'S8']);
  });

  it('must follow suit; a ruff breaks trumps and wins', () => {
    const b = toPlay('S', 0, 'H14');
    b.hands[0] = ['S14', 'C2']; b.hands[1] = ['D4', 'C5']; b.hands[2] = ['D14', 'C8']; b.hands[3] = ['D10', 'C14'];
    play(b, 1, 'D4', S());
    expect(legalPlays(b, 2)).toEqual(['D14']);
    play(b, 2, 'D14', S());
    play(b, 3, 'D10', S());
    const ev = play(b, 0, 'S14', S()); // void in diamonds: ruff
    expect(b.trumpsBroken).toBe(true);
    expect(ev.find(e => e.t === 'played')).toMatchObject({ broke: true });
    expect(ev.find(e => e.t === 'trickWon')).toMatchObject({ seat: 0 });
    expect(b.turn).toBe(0);
  });

  it('reveals the partner when the called card is played', () => {
    const b = toPlay('S', 0, 'H14');
    b.hands = [['H2', 'C2'], ['H14', 'C5'], ['H10', 'C8'], ['H7', 'C14']];
    const ev = play(b, 1, 'H14', S());
    expect(ev.map(e => e.t)).toEqual(['played', 'partnerRevealed']);
    expect(b.revealed).toBe(true);
  });

  it('ends the board as soon as a side reaches its target, revealing the partner first', () => {
    const b = toPlay('S', 0, 'H14'); // target 7 for 0+1, defenders need 7
    b.tricksWon = [0, 0, 6, 0];       // defenders 2 has 6 already
    b.hands = [['C2', 'D2'], ['C5', 'D4'], ['C8', 'D14'], ['C14', 'D10']];
    play(b, 1, 'C5', S()); play(b, 2, 'C8', S()); play(b, 3, 'C14', S());
    const ev = play(b, 0, 'C2', S());
    const ts = ev.map(e => e.t);
    expect(ts).toEqual(['played', 'trickWon', 'partnerRevealed', 'boardEnd']);
    expect(b.result?.made).toBe(false);
    expect(b.result?.points).toEqual([0, 0, 1, 1]);
  });

  it('scores the bidder 2L and the partner L when made', () => {
    const b = boardWith(H, 3);
    auctionTo(b, ['3S', null, null, null]);
    call(b, 0, 'H14', S());
    b.tricksWon = [8, 0, 0, 0]; // needs 9
    b.hands = [['C2', 'D2'], ['C5', 'D4'], ['C8', 'D14'], ['C4', 'D10']];
    play(b, 1, 'C5', S()); play(b, 2, 'C8', S()); play(b, 3, 'C4', S()); play(b, 0, 'C2', S());
    expect(b.result).toBe(null); // seat 2 won that one: 8/9 and 1/5, nobody there yet
    // replay where the bid side wins
    const b2 = boardWith(H, 3);
    auctionTo(b2, ['3S', null, null, null]);
    call(b2, 0, 'H14', S());
    b2.tricksWon = [8, 0, 0, 0];
    b2.hands = [['C14', 'D2'], ['C5', 'D4'], ['C8', 'D14'], ['C4', 'D10']];
    play(b2, 1, 'C5', S()); play(b2, 2, 'C8', S()); play(b2, 3, 'C4', S()); play(b2, 0, 'C14', S());
    expect(b2.result?.made).toBe(true);
    expect(b2.result?.points).toEqual([6, 3, 0, 0]);
  });

  it('go solo: bidder may call their own card and scores 4L', () => {
    const st = S({ goSolo: true });
    const b = boardWith(H, 3, st);
    auctionTo(b, ['1S', null, null, null], st);
    call(b, 0, 'S14', st);
    expect(b.solo).toBe(true);
    b.tricksWon = [6, 0, 0, 0];
    b.hands = [['S14', 'D2'], ['C5', 'D4'], ['C8', 'D14'], ['C4', 'D10']];
    b.trumpsBroken = true;
    b.turn = 0; b.leader = 0;
    play(b, 0, 'S14', st); play(b, 1, 'C5', st); play(b, 2, 'C8', st); play(b, 3, 'C4', st);
    expect(b.result?.points).toEqual([4, 0, 0, 0]);
  });
});

describe('claims and call it', () => {
  function endgame(settings = S()) {
    const b = boardWith(H, 3, settings);
    auctionTo(b, ['1S', null, null, null], settings);
    call(b, 0, 'H14', settings);
    b.revealed = true;
    b.trumpsBroken = true;
    b.tricksWon = [3, 2, 3, 2]; // bid side 5 / 7, defenders 5 / 7
    b.history = Array.from({ length: 10 }, () => ({ plays: [], winner: 0 as Seat }));
    b.hands = [['S14', 'S13', 'H2'], ['C5', 'D4', 'D5'], ['C8', 'D14', 'D13'], ['C4', 'D10', 'C9']];
    b.turn = 0; b.leader = 0;
    return b;
  }

  it('an accepted claim gives the claimant’s side the remaining tricks', () => {
    const b = endgame();
    claim(b, 0);
    expect(b.claim?.awaiting).toEqual([2, 3]);
    expect(b.exposed[0]).toBe(true);
    expect(claimIsSafe(b, 0)).toBe(true); // top spades, and nobody else holds hearts or trumps
    respondClaim(b, 2, true);
    const ev = respondClaim(b, 3, true);
    expect(ev.map(e => e.t)).toEqual(['claimResult', 'boardEnd']);
    expect(b.result?.made).toBe(true);
    expect(b.result?.reason).toBe('claim');
  });

  it('a rejected claim leaves the hand face-up and play continues', () => {
    const b = endgame();
    claim(b, 0);
    respondClaim(b, 2, false);
    expect(b.claim).toBe(null);
    expect(b.exposed[0]).toBe(true);
    expect(legalPlays(b, 0).length).toBe(3);
  });

  it('call it: right gives the caller’s side the board, wrong gives it away', () => {
    const st = S({ callIt: true });
    const b = endgame(st);
    b.tricksWon = [4, 3, 3, 2]; // bid side 7 → reached
    const ev = callIt(b, 1, st);
    expect(ev[0]).toMatchObject({ t: 'callIt', correct: true });
    expect(b.result?.made).toBe(true);

    const b2 = endgame(st);
    callIt(b2, 2, st); // defenders have 5, need 7 → wrong
    expect(b2.result?.made).toBe(true);
    expect(b2.result?.callIt).toEqual({ seat: 2, correct: false });
  });

  it('with call-it on, the board does not auto-end at the target', () => {
    const st = S({ callIt: true });
    const b = endgame(st);
    b.tricksWon = [4, 2, 3, 2];
    play(b, 0, 'S14', st); play(b, 1, 'C5', st); play(b, 2, 'C8', st); play(b, 3, 'C4', st);
    expect(b.phase).toBe('play'); // 7 reached but nobody called it
  });
});

describe('hints', () => {
  it('suggests the highest missing trump as the call', () => {
    expect(suggestCall(H[0], 'S')).toBe('S9');
    expect(suggestCall(H[1], 'H')).toBe('H10');
  });

  it('suggests a bid with a plain-language note', () => {
    const b = boardWith(H, 3);
    const hint = bidHint(b, H[0]);
    expect(hint.bid?.strain).toBe('S');
    expect(hint.note).toMatch(/spades/);
  });

  it('full deck sanity', () => expect(fullDeck().length).toBe(52));
});
