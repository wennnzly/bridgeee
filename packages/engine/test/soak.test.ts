import { describe, expect, it } from 'vitest';
import {
  Board, DEFAULT_SETTINGS, Rng, Seat, Settings, bid, botAcceptsClaim, botBid, botCall, botPlay, botWantsCallIt, call, callIt,
  canClaim, claim, deal, decideWash, needsRedeal, play, respondClaim,
} from '../src';

/** Plays one board to completion with bots in every seat. Returns the board or null for a redeal. */
function playBoard(n: number, dealer: Seat, rng: Rng, botRng: Rng, settings: Settings): Board {
  const { board: b } = deal(n, dealer, rng, settings);
  let guard = 0;
  while (b.phase !== 'done') {
    if (++guard > 500) throw new Error('board did not finish');
    if (b.phase === 'wash') { decideWash(b, b.washPending[0], botRng.next() < 0.5); continue; }
    if (b.phase === 'auction') { bid(b, b.turn!, botBid(b, b.turn!, settings.botSkill, botRng), settings); continue; }
    if (b.phase === 'call') { call(b, b.turn!, botCall(b, b.turn!), settings); continue; }
    if (b.claim) { respondClaim(b, b.claim.awaiting[0], botAcceptsClaim(b)); continue; }
    if (settings.callIt) {
      const caller = ([0, 1, 2, 3] as Seat[]).find(s => botWantsCallIt(b, s));
      if (caller !== undefined) { callIt(b, caller, settings); continue; }
    }
    const s = b.turn!;
    if (canClaim(b, s) && botRng.next() < 0.1) { claim(b, s); continue; }
    play(b, s, botPlay(b, s, settings.botSkill, botRng), settings);
  }
  return b;
}

function session(seed: number, settings: Settings, boards: number) {
  const rng = new Rng(seed), botRng = new Rng(seed * 7 + 1);
  let dealer: Seat = 0, played = 0, redeals = 0, allPassed = 0, made = 0;
  const levels: number[] = [];
  const log: string[] = [];
  while (played < boards) {
    const b = playBoard(played + 1, dealer, rng, botRng, settings);
    dealer = ((dealer + 1) % 4) as Seat;
    if (needsRedeal(b)) {
      redeals++;
      if (b.auction.length >= 4 && !b.contract) allPassed++;
      continue;
    }
    played++;
    const r = b.result!;
    expect(r.bidSideTricks + r.defSideTricks).toBeLessThanOrEqual(13);
    expect(r.made ? r.bidSideTricks >= r.target || r.reason !== 'target' : r.defSideTricks >= r.defTarget || r.reason !== 'target').toBe(true);
    if (r.made) made++;
    levels.push(r.contract.level);
    log.push(`${r.contract.level}${r.contract.strain}:${r.made ? 'm' : 's'}:${r.points.join(',')}`);
  }
  return { redeals, allPassed, made, levels, log };
}

describe('bot soak', () => {
  const base: Settings = { ...DEFAULT_SETTINGS };

  it('plays 10,000 boards with no exceptions, across settings', () => {
    let total = 0, allPassed = 0, made = 0, deals = 0;
    const variants: Partial<Settings>[] = [
      {}, { botSkill: 'canny' }, { passIsFinal: true }, { goSolo: true }, { callIt: true }, { wash: 'auto' }, { wash: 'off' },
    ];
    for (let i = 0; i < 100; i++) {
      const v = variants[i % variants.length];
      const r = session(1000 + i, { ...base, ...v }, 100);
      total += 100; made += r.made; allPassed += r.allPassed; deals += 100 + r.redeals;
    }
    expect(total).toBe(10000);
    const passRate = allPassed / deals;
    const madeRate = made / total;
    // Sanity on the hint/bot calibration: most deals get a contract, and contracts are neither trivial nor hopeless.
    console.log(`all-pass rate ${(passRate * 100).toFixed(1)}%, made rate ${(madeRate * 100).toFixed(1)}%`);
    expect(passRate).toBeLessThan(0.2);
    expect(madeRate).toBeGreaterThan(0.3);
    expect(madeRate).toBeLessThan(0.9);
  });

  it('is deterministic from a seed', () => {
    const a = session(77, base, 30).log, b = session(77, base, 30).log;
    expect(a).toEqual(b);
  });
});
