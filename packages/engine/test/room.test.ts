import { describe, expect, it } from 'vitest';
import { Clock, ClientMsg, Profile, Room, ServerMsg, Snapshot, Seat } from '../src';

/** Manual clock: timers only fire when advanced. */
class FakeClock implements Clock {
  t = 1_000_000;
  private q: { at: number; fn: () => void; id: number }[] = [];
  private id = 0;
  now() { return this.t; }
  set(fn: () => void, ms: number) { const id = ++this.id; this.q.push({ at: this.t + ms, fn, id }); return id; }
  clear(h: unknown) { this.q = this.q.filter(x => x.id !== h); }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      this.q.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.q[0];
      if (!next || next.at > end) break;
      this.q.shift();
      this.t = next.at;
      next.fn();
    }
    this.t = end;
  }
}

interface Client { profile: Profile; msgs: ServerMsg[]; last(): Snapshot; send(m: ClientMsg): void }
function client(room: Room, name: string): Client {
  const profile: Profile = { playerId: `p-${name}`, secret: `s-${name}`, name, animal: 'owl' };
  const c: Client = {
    profile, msgs: [],
    last() { const s = [...c.msgs].reverse().find(m => m.type === 'snap'); return (s as Extract<ServerMsg, { type: 'snap' }>).snap; },
    send(m) { room.handle(profile.playerId, m); },
  };
  const r = room.join(profile, m => c.msgs.push(m));
  expect(r.ok).toBe(true);
  return c;
}

/** Make a human act like a bot whenever it's their turn. */
function autopilot(c: Client) {
  const s = c.last();
  const me = s.me;
  if (s.phase === 'between' && s.mySeat !== null && !s.seats[s.mySeat].ready) return c.send({ type: 'ready', ready: true });
  if (!me || !s.board) return;
  if (me.washOffer) return c.send({ type: 'wash', wash: false });
  if (me.legalBids) return c.send({ type: 'bid', bid: null });
  if (me.canCall) {
    const all = ['S', 'H', 'D', 'C'].flatMap(x => [14, 13, 12, 11, 10].map(r => `${x}${r}`));
    return c.send({ type: 'call', card: all.find(x => !me.hand.includes(x))! });
  }
  if (me.claimRespond) return c.send({ type: 'claimRespond', accept: true });
  if (me.legalPlays.length) return c.send({ type: 'play', card: me.legalPlays[0] });
}

describe('room', () => {
  it('runs a full practice session to a crowned winner', () => {
    const clock = new FakeClock();
    const room = new Room({ code: 'TEST', practice: true, clock, pace: 0.01, seed: 5, settings: { boards: 4 } });
    const me = client(room, 'Pip');
    expect(me.last().mySeat).toBe(0);
    expect(me.last().phase).toBe('playing');
    for (let i = 0; i < 4000 && me.last().phase !== 'ended'; i++) { autopilot(me); clock.advance(200); }
    const s = me.last();
    expect(s.phase).toBe('ended');
    expect(s.history.length).toBe(4);
    expect(s.winners!.length).toBeGreaterThan(0);
    const top = Math.max(...s.participants.map(p => p.points));
    for (const w of s.winners!) expect(s.participants.find(p => p.id === w)!.points).toBe(top);
  });

  it('never leaks other hands or the secret partner', () => {
    const clock = new FakeClock();
    const room = new Room({ code: 'LEAK', clock, pace: 0.01, seed: 9, settings: { boards: 4 } });
    const a = client(room, 'Ann'), b = client(room, 'Ben');
    a.send({ type: 'sit', seat: 0 }); b.send({ type: 'sit', seat: 2 });
    a.send({ type: 'addBot', seat: 1 }); a.send({ type: 'addBot', seat: 3 });
    a.send({ type: 'ready', ready: true }); b.send({ type: 'ready', ready: true });
    a.send({ type: 'deal' });
    expect(a.last().phase).toBe('playing');
    for (let i = 0; i < 6000 && a.last().phase !== 'ended'; i++) { autopilot(a); autopilot(b); clock.advance(150); }
    expect(a.last().phase).toBe('ended');

    for (const c of [a, b]) {
      const mine = c.last().mySeat!;
      for (const m of c.msgs) {
        if (m.type !== 'snap' || !m.snap.board) continue;
        const pb = m.snap.board;
        const over = pb.phase === 'done' && !!pb.result;
        // other hands: only face-up ones, and only when exposed
        pb.exposed.forEach((h, s) => { if (h && !over) expect(pb.claim?.seat === s || h.length <= 6).toBe(true); });
        if (!pb.revealed) expect(pb.partner).toBe(null);
        if (!over) expect(pb.original).toBe(null);
        // private view only ever describes my own seat
        if (m.snap.me && pb.phase !== 'done') {
          const ownCount = m.snap.me.hand.length;
          expect(ownCount).toBe(pb.handCounts[mine]);
        }
        if (m.ev.t === 'played' && !pb.revealed && m.snap.me?.role === 'defender') expect(pb.partner).toBe(null);
      }
      // the wire text never contains another seat's private hand during play
      expect(JSON.stringify(c.msgs.filter(m => m.type === 'snap' && m.ev.t === 'dealt'))).not.toContain('"original":[[');
    }
  });

  it('benches a player who misses the between-board countdown, and lets them reclaim', () => {
    const clock = new FakeClock();
    const room = new Room({ code: 'BNCH', clock, pace: 0.01, seed: 3, settings: { boards: 8 } });
    const a = client(room, 'Ann'), b = client(room, 'Ben');
    a.send({ type: 'sit', seat: 0 }); b.send({ type: 'sit', seat: 1 });
    a.send({ type: 'addBot', seat: 2 }); a.send({ type: 'addBot', seat: 3 });
    a.send({ type: 'ready', ready: true }); b.send({ type: 'ready', ready: true });
    a.send({ type: 'deal' });
    // play until the first board ends; Ben plays but never taps his teacup
    for (let i = 0; i < 3000 && a.last().phase !== 'between'; i++) {
      autopilot(a);
      const s = b.last();
      if (s.phase === 'playing') autopilot(b);
      clock.advance(150);
    }
    expect(a.last().phase).toBe('between');
    a.send({ type: 'ready', ready: true });
    expect(a.last().countdown).toBeGreaterThan(14000);
    clock.advance(15100);
    const s = a.last();
    expect(s.phase).toBe('playing');
    expect(s.seats[1].kind).toBe('bot');
    expect(s.seats[1].standInFor).toBe('p-Ben');
    expect(b.last().mySeat).toBe(null);
    // Ben taps his old chair → takes it back at the next board
    b.send({ type: 'sit', seat: 1 as Seat });
    for (let i = 0; i < 3000 && a.last().phase !== 'between'; i++) { autopilot(a); clock.advance(150); }
    a.send({ type: 'ready', ready: true });
    expect(a.last().seats[1].kind).toBe('human');
  });

  it('a disconnected player is replaced by a bot after the grace period and gets the seat back', () => {
    const clock = new FakeClock();
    const room = new Room({ code: 'DISC', clock, pace: 0.01, seed: 4 });
    const a = client(room, 'Ann'), b = client(room, 'Ben');
    a.send({ type: 'sit', seat: 0 }); b.send({ type: 'sit', seat: 1 });
    a.send({ type: 'addBot', seat: 2 }); a.send({ type: 'addBot', seat: 3 });
    a.send({ type: 'ready', ready: true }); b.send({ type: 'ready', ready: true });
    a.send({ type: 'deal' });
    room.disconnect('p-Ben');
    clock.advance(31000);
    expect(a.last().seats[1].autoplay).toBe(true);
    // the table keeps moving without Ben
    const before = a.msgs.length;
    for (let i = 0; i < 20; i++) { autopilot(a); clock.advance(200); }
    expect(a.msgs.length).toBeGreaterThan(before);
    room.join(b.profile, m => b.msgs.push(m));
    expect(a.last().seats[1].autoplay).toBe(false);
    expect(b.last().mySeat).toBe(1);
  });

  it('rejects a reconnect with the wrong secret', () => {
    const room = new Room({ code: 'AUTH', clock: new FakeClock() });
    client(room, 'Ann');
    const r = room.join({ playerId: 'p-Ann', secret: 'nope', name: 'x', animal: 'fox' }, () => {});
    expect(r.ok).toBe(false);
  });

  it('ignores a late close from an old socket after the player has reconnected', () => {
    // phones: the old socket dies silently, the client reconnects on a new one, and the server only
    // notices the old one closing later. That close must not cut off or un-ready the live connection.
    const room = new Room({ code: 'STAL', clock: new FakeClock() });
    const host = client(room, 'Ann');
    const profile: Profile = { playerId: 'p-Pip', secret: 's-Pip', name: 'Pip', animal: 'fox' };
    const oldMsgs: ServerMsg[] = [], newMsgs: ServerMsg[] = [];
    const oldSend = (m: ServerMsg) => oldMsgs.push(m), newSend = (m: ServerMsg) => newMsgs.push(m);
    room.join(profile, oldSend);
    room.handle('p-Pip', { type: 'sit', seat: 1 });
    room.join(profile, newSend); // reconnect
    room.handle('p-Pip', { type: 'ready', ready: true });
    room.disconnect('p-Pip', oldSend); // the old socket's close arrives late

    const seatOf = () => host.last().seats[1];
    expect(seatOf().ready).toBe(true);
    expect(host.last().players.find(p => p.id === 'p-Pip')!.connected).toBe(true);
    const before = newMsgs.length;
    host.send({ type: 'addBot', seat: 2 });
    expect(newMsgs.length).toBeGreaterThan(before); // the live connection still gets updates

    room.disconnect('p-Pip', newSend); // the live socket closing does count
    expect(host.last().players.find(p => p.id === 'p-Pip')!.connected).toBe(false);
  });
});
