/** Always-on table HUD: plaque, tally, luggage tag, auction slip, nameplates, your chip, prompt (DESIGN.md §8). */
import { useEffect, useRef, useState } from 'react';
import { BID_MEANING, EMOTES, PARTNER_EMOTES, type EmoteId, type Seat, type Snapshot, suitOf, targets } from '@bridgeee/engine';
import { store, useStore } from '../lib/store';
import { invite } from '../lib/invite';
import { useNarrow } from '../lib/narrow';
import { net } from '../net/connection';
import { director } from '../three/director';
import { Sound } from '../sound';
import { BidText, CardText, Icon, Num, Portrait, SUIT_WORD, Strain, Suit, Tally, seatName, useCountdown } from './bits';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------ */
export function TopLeft() {
  const s = useStore(x => x.snap);
  if (!s || s.phase === 'lobby' || !s.board) return null;
  const b = s.board, k = b.contract;
  const me = s.me;
  const high = [...b.auction].reverse().find(a => a.bid);
  const tg = k ? targets(k.level) : null;
  const myRole = me?.role ?? null;
  const roleLine = myRole === 'bidder' ? (b.revealed ? 'you’re bidding' : 'you’re bidding · partner unknown')
    : myRole === 'partner' ? (b.revealed ? 'you’re the partner' : 'you’re the secret partner, shh')
    : myRole === 'defender' ? 'you’re defending'
    : s.mySeat === null ? 'watching' : null;
  return (
    <div className="top-left">
      <div className="plaque">
        <i className="screw s1" /><i className="screw s2" /><i className="screw s3" /><i className="screw s4" />
        <div className="label">Board {b.number} of {s.settings.boards}{b.phase === 'auction' ? ' · bidding' : b.phase === 'call' ? ' · calling' : ''}</div>
        {k ? (
          <div className="contract"><Num>{k.level}</Num><Strain s={k.strain} /></div>
        ) : (
          <div className="contract pending">{high ? <><span style={{ marginRight: '.3em' }}>High bid</span><BidText bid={high.bid} /></> : b.phase === 'wash' ? 'Sorting cards…' : 'No bids yet'}</div>
        )}
        {k && (
          <div className="by">
            {seatName(s, k.bidder)}
            {b.revealed
              ? <span>{b.solo ? '· going solo' : <>+ {seatName(s, b.partner!)}</>}</span>
              : b.called ? <span>· looking for <span className="called"><CardText c={b.called} /></span></span> : <span>· choosing a partner</span>}
          </div>
        )}
        {k && roleLine && b.phase !== 'call' && <div className="roleline">{roleLine}</div>}
        {k && k.strain !== 'NT' && b.phase === 'play' && b.trumpsBroken && <div className="broken"><Suit s={k.strain} /> trumps broken</div>}
      </div>
      {k && tg && (b.phase === 'play' || b.phase === 'done') && <TallyTag s={s} />}
    </div>
  );
}

function TallyTag({ s }: { s: Snapshot }) {
  const b = s.board!, k = b.contract!, tg = targets(k.level);
  const role = s.me?.role;
  const mine = s.mySeat !== null ? b.tricksWon[s.mySeat] : 0;
  if (b.revealed && b.sideTricks) {
    const mineBid = role === 'bidder' || role === 'partner';
    const rows = [
      { who: 'Bidding side', n: b.sideTricks.bid, of: tg.bid, us: mineBid },
      { who: b.solo ? 'Everyone else' : 'Defenders', n: b.sideTricks.def, of: tg.def, us: role === 'defender' },
    ];
    return (
      <div className="tally paper">
        {rows.map(r => (
          <div className="row" key={r.who}>
            <span className={`who ${r.us ? 'us' : 'them'}`}>{r.who}</span>
            <span className="marks"><Tally n={r.n} /></span>
            <span className="of">{r.n}/{r.of}</span>
          </div>
        ))}
        {/* phones hide your nameplate (it would sit on your hand), so on phones your own count shows here */}
        {role && <div className="mine-row">You’ve taken <b>{mine}</b></div>}
      </div>
    );
  }
  const need = role === 'defender' ? tg.def : tg.bid;
  return (
    <div className="tally paper">
      <div className="need">
        {role ? <>Your side needs <b>{need}</b> tricks</> : <>{seatName(s, k.bidder)}’s side needs <b>{tg.bid}</b></>}
        <br />
        {role && <span className="mine">You’ve taken <b>{mine}</b>. </span>}
        <span className="more">Sides stay secret until the <b>{b.called && <CardText c={b.called} />}</b> is played.</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
export function TopRight() {
  const s = useStore(x => x.snap);
  const muted = useMuted();
  const [copied, setCopied] = useState<string | null>(null);
  if (!s) return null;
  const copy = async () => {
    Sound.tap();
    const r = await invite(s.code);
    const label = r === 'shared' ? 'Sent!' : r === 'copied' ? 'Copied!' : null;
    if (label) { setCopied(label); setTimeout(() => setCopied(null), 1600); }
  };
  return (
    <div className="top-right">
      <div className="icons">
        <button className="iconbtn" aria-label={muted ? 'Sound on' : 'Sound off'} onClick={() => Sound.toggle()}>{muted ? Icon.soundOff : Icon.soundOn}</button>
        {s.phase !== 'lobby' && <button className="iconbtn" aria-label="Scorepad" onClick={() => { Sound.pageTurn(); store.set({ scorepadOpen: true }); }}>{Icon.scorepad}</button>}
        <button className="iconbtn" aria-label="Leave the table" onClick={() => { if (confirm('Leave the table?')) net.leave(); }}>{Icon.leave}</button>
      </div>
      <div className="tag-wrap">
        <div className="string" />
        <div className="tag">
          <div className="lbl">{s.practice ? 'Practice' : 'Table'}</div>
          <div className="code">{s.practice ? 'BOTS' : s.code}</div>
          {!s.practice && (
            <button className="copy" onClick={copy} aria-label="Invite friends">{Icon.copy}<span>{copied ?? 'Invite'}</span></button>
          )}
        </div>
      </div>
    </div>
  );
}
function useMuted() {
  const [m, setM] = useState(Sound.muted);
  useEffect(() => { const off = Sound.subscribe(setM); return () => { off(); }; }, []);
  return m;
}

/* ------------------------------------------------------------------ */
export function AuctionSlip() {
  const s = useStore(x => x.snap);
  const [collapsed, setCollapsed] = useState(false);
  const [meaning, setMeaning] = useState<string | null>(null);
  const b = s?.board;
  useEffect(() => { setMeaning(null); setCollapsed(false); }, [b?.number]);
  useEffect(() => { if (b?.phase === 'play') setCollapsed(true); }, [b?.phase]);
  if (!s || !b || s.phase === 'lobby' || b.phase === 'wash' || (!b.auction.length && b.phase !== 'auction')) return null;
  const first = ((b.dealer + 1) % 4) as Seat;
  const cols = [0, 1, 2, 3].map(i => ((first + i) % 4) as Seat);
  const rows: (typeof b.auction[number] | null)[][] = [];
  b.auction.forEach((a, i) => { const r = Math.floor(i / 4); (rows[r] ??= [null, null, null, null])[i % 4] = a; });
  if (!rows.length) rows.push([null, null, null, null]);
  const winIdx = b.contract ? b.auction.map(a => a.bid).lastIndexOf(b.auction.filter(a => a.bid).at(-1)?.bid ?? null) : -1;
  return (
    <div className={`slip paper ruled ia ${collapsed ? 'collapsed' : ''}`}>
      <h4>Auction <button className="linkish" style={{ padding: 2 }} onClick={() => setCollapsed(c => !c)}>{collapsed ? 'show' : 'hide'}</button></h4>
      <table>
        <thead><tr>{cols.map(c => <th key={c} className={c === s.mySeat ? 'me' : ''}>{seatName(s, c)}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((a, ci) => {
                const i = ri * 4 + ci;
                if (!a) return <td key={ci} />;
                return (
                  <td key={ci} className={`${a.bid ? '' : 'pass'} ${i === winIdx ? 'win' : ''}`}>
                    {a.bid && s.settings.aids ? <button onClick={() => setMeaning(BID_MEANING(a.bid!))}><BidText bid={a.bid} /></button> : <BidText bid={a.bid} />}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {meaning && <div className="meaning">{meaning}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Nameplates                                                           */
/* ------------------------------------------------------------------ */
function seatRole(s: Snapshot, seat: Seat): string | null {
  const b = s.board;
  if (!b || s.phase === 'lobby') return null;
  const k = b.contract;
  if (!k) return seat === b.dealer ? 'dealer' : null;
  if (seat === k.bidder) return b.solo && b.revealed ? 'bidder · solo' : 'bidder';
  if (b.revealed) return seat === b.partner ? 'partner' : 'defender';
  // a secret partner knows the bidder's side; nobody else knows anything more
  if (s.me?.role === 'partner' && seat === s.mySeat) return 'partner';
  return null;
}
function sideOf(s: Snapshot, seat: Seat): 'us' | 'them' | null {
  const b = s.board;
  if (!b?.revealed || !b.contract || s.mySeat === null) return null;
  const bid = (x: Seat) => x === b.contract!.bidder || x === b.partner;
  return bid(seat) === bid(s.mySeat) ? 'us' : 'them';
}

function Plate({ s, seat, rel }: { s: Snapshot; seat: Seat; rel: number }) {
  const o = s.seats[seat];
  const emotes = useStore(x => x.emotes);
  const detective = useStore(x => x.detective);
  const isHost = s.host === s.you;
  const lobbyish = s.phase === 'lobby' || s.phase === 'ended';
  if (o.kind === 'empty') {
    const canSit = lobbyish;
    return (
      <div className="empty-seat">
        <div className="chip paper" style={{ padding: '6px 10px' }}><span className="role">empty chair</span></div>
        <div className="plate-actions">
          {canSit && <button className="btn small" onClick={() => { Sound.tap(); net.send({ type: 'sit', seat }); }}>Sit here</button>}
          {canSit && isHost && <button className="btn small quiet" onClick={() => { Sound.tap(); net.send({ type: 'addBot', seat }); }}>Add bot</button>}
        </div>
      </div>
    );
  }
  const b = s.board;
  const role = seatRole(s, seat);
  const side = sideOf(s, seat);
  const away = o.kind === 'human' && (!o.connected || o.autoplay);
  const tricks = b && s.phase !== 'lobby' && b.contract && b.phase !== 'auction' ? b.tricksWon[seat] : null;
  const bubble = emotes.filter(e => e.seat === seat).at(-1);
  const sus = o.id && detective[o.id] && !b?.revealed;
  const canMark = s.settings.aids && !!b && b.phase === 'play' && !b.revealed && seat !== s.mySeat && s.me?.role && s.me.role !== 'partner';
  const mineStandIn = o.kind === 'bot' && o.standInFor === s.you;
  // a hand left face-up after a rejected claim: tap to see it as big flat cards
  const faceUp = !!b && s.phase === 'playing' && !b.result && !b.claim && seat !== s.mySeat && !!b.exposed[seat]?.length;
  return (
    <>
      <div className="think" aria-hidden="true"><i /><i /><i /></div>
      <div
        className={`chip ${canMark ? 'ia' : ''}`} style={{ ['--seat-color' as string]: o.color ?? undefined, cursor: canMark ? 'pointer' : undefined }}
        onClick={() => { if (canMark && o.id) { Sound.tap(); store.set(x => ({ detective: { ...x.detective, [o.id!]: !x.detective[o.id!] } })); } }}
        title={canMark ? 'Tap to mark who you think the partner is (only you can see this)' : undefined}
      >
        {o.animal && <Portrait animal={o.animal} bot={o.kind === 'bot'} />}
        <span className="name">{rel === 0 && seat === s.mySeat ? 'You' : o.name}</span>
        {o.kind === 'bot' && <span className="hat">{o.standInName ? `for ${o.standInName}` : 'bot'}</span>}
        {role && <span className="role">{role}</span>}
        {tricks !== null && <span className="tricks" title="Tricks taken">{tricks}</span>}
        {away && <span className="zzz">z z z</span>}
        {side && <i className={`side ${side}`} title={side === 'us' ? 'your side' : 'other side'} />}
        {sus && <span className="sus">partner?</span>}
        {bubble && <span key={bubble.key} className="bubble">{bubble.text}</span>}
      </div>
      {s.phase === 'lobby' && isHost && o.id !== s.you && (
        <div className="plate-actions"><button className="btn small quiet" onClick={() => net.send({ type: 'removeSeat', seat })}>{o.kind === 'bot' ? 'Remove bot' : 'Move to armchair'}</button></div>
      )}
      {faceUp && (
        <div className="plate-actions">
          <button className="btn small quiet faceup-btn" onClick={() => { Sound.tap(); store.set({ faceUpSeat: seat }); }} aria-label={`See ${o.name}’s face-up cards`}>{Icon.review} Face-up cards</button>
        </div>
      )}
      {mineStandIn && <div className="plate-actions"><button className="btn small" onClick={() => { Sound.tap(); net.send({ type: 'sit', seat }); }}>Take my seat back</button></div>}
      {o.kind === 'human' && o.ready && lobbyish && <span className="role" style={{ background: 'var(--paper)', padding: '2px 8px', borderRadius: 6 }}>teacup up</span>}
    </>
  );
}

export function Nameplates() {
  const s = useStore(x => x.snap);
  const refs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);
  const busy = useStore(x => x.busy);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const hud = [document.querySelector('.top-left'), document.querySelector('.top-right'), document.querySelector('.slip')]
        .filter(Boolean).map(e => (e as HTMLElement).getBoundingClientRect());
      const hits = (l: number, t: number, w: number, h: number) => hud.some(r => r.width && l < r.right && l + w > r.left && t < r.bottom && t + h > r.top);
      const narrow = innerWidth < 640 && innerHeight > innerWidth;
      for (const rel of [1, 2, 3]) {
        const el = refs.current[rel]; if (!el) continue;
        const a = director.anchorScreen(rel);
        const w = el.offsetWidth, h = el.offsetHeight;
        let x: number, y: number;
        if (a) {
          x = rel === 1 ? a.x + 6 : rel === 3 ? a.x - w - 6 : a.x - w / 2;
          y = rel === 2 ? a.y - h : a.y - h / 2;
        } else {
          // empty chair: place over the chair position
          const pos = rel === 1 ? [0.16, 0.42] : rel === 2 ? [0.5, 0.22] : [0.84, 0.42];
          x = pos[0] * innerWidth - w / 2; y = pos[1] * innerHeight - h / 2;
        }
        if (narrow) {
          // portrait phones: West/East become edge tabs, North sits just under the top HUD (DESIGN.md §13)
          const hudBottom = Math.max(0, ...hud.filter(r => r.left < innerWidth * 0.6).map(r => r.bottom));
          // in the lobby West/East sit higher, clear of the lobby sheet at the bottom
          const lobby = store.get().snap?.phase === 'lobby';
          if (rel === 2) { x = innerWidth / 2 - w / 2; y = Math.max(y, hudBottom + 6); }
          else { x = rel === 1 ? 4 : innerWidth - w - 4; y = Math.max(hudBottom + h + 16, innerHeight * (lobby ? 0.3 : 0.4)); }
        }
        x = clamp(x, 6, innerWidth - w - 6); y = clamp(y, 6, innerHeight - h - 6);
        if (!narrow && rel === 2 && hits(x, y, w, h)) { const lo = director.anchorScreen(2, true); if (lo) y = clamp(lo.y, 6, innerHeight - h - 6); }
        el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  if (!s) return null;
  return (
    <>
      {[1, 2, 3].map(rel => {
        const seat = director.seatOfRel(rel);
        const b = s.board;
        const turn = !!b && s.phase === 'playing' && b.turn === seat && !busy;
        const thinking = turn && s.seats[seat].kind !== 'empty';
        const away = s.seats[seat].kind === 'human' && (!s.seats[seat].connected || s.seats[seat].autoplay);
        return (
          <div key={rel} ref={el => (refs.current[rel] = el)} className={`nameplate ${turn ? 'turn' : ''} ${thinking ? 'thinking' : ''} ${away ? 'away' : ''}`}>
            <Plate s={s} seat={seat} rel={rel} />
          </div>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ */
export function YouChip() {
  const s = useStore(x => x.snap);
  const [menu, setMenu] = useState(false);
  const busy = useStore(x => x.busy);
  const lastEmote = useStore(x => x.lastEmote);
  if (!s || s.phase === 'lobby') return null;
  const seat = s.mySeat ?? director.seatOfRel(0);
  const o = s.seats[seat];
  const b = s.board;
  const turn = !!b && s.phase === 'playing' && b.turn === seat && !busy;
  const revealed = !!b?.revealed;
  const send = (id: EmoteId) => {
    const now = Date.now();
    if (now - (lastEmote[id] ?? 0) < 3000) return;
    store.set(x => ({ lastEmote: { ...x.lastEmote, [id]: now } }));
    net.send({ type: 'emote', id }); setMenu(false);
  };
  return (
    <div className="you">
      {s.mySeat !== null && (
        <div style={{ position: 'relative' }}>
          <button className="iconbtn" aria-label="Emotes" onClick={() => setMenu(m => !m)}>{Icon.emote}</button>
          {menu && (
            <div className="paper emote-menu">
              {(Object.keys(EMOTES) as EmoteId[]).map(id => (
                <button key={id} disabled={PARTNER_EMOTES.includes(id) && !revealed} onClick={() => send(id)}>{EMOTES[id]}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {o.kind !== 'empty' && (
        <div className={`nameplate ${turn ? 'turn' : ''}`}>
          <Plate s={s} seat={seat} rel={0} />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
export function BottomLeft() {
  const s = useStore(x => x.snap);
  const conn = useStore(x => x.conn);
  const narrow = useNarrow();
  if (!s) return null;
  // on phones the lobby sheet lists who's in the armchair, so this would only sit underneath it
  const watchers = narrow && s.phase === 'lobby' ? [] : s.players.filter(p => p.seat === null && p.connected);
  return (
    <div className="bottom-left">
      {conn === 'reconnecting' && <div className="paper conn">Reconnecting…</div>}
      {watchers.length > 0 && (
        <div className="paper watchers">
          Watching from the armchair: {watchers.map(w => <span key={w.id} style={{ marginRight: 8 }}><Portrait animal={w.animal} size={22} />{w.id === s.you ? 'you' : w.name}</span>)}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
export function Prompt() {
  const s = useStore(x => x.snap);
  const busy = useStore(x => x.busy);
  const cine = useStore(x => x.cine);
  const illegal = useStore(x => x.illegalNote);
  const secs = useCountdown(s?.me?.turnEndsIn ?? null);
  const [, force] = useState(0);
  useEffect(() => { if (!illegal) return; const t = setTimeout(() => force(n => n + 1), 2100); return () => clearTimeout(t); }, [illegal]);
  if (!s || !s.board || s.phase !== 'playing' || busy || cine) return null;
  const b = s.board, me = s.me;
  let html: React.ReactNode = null;
  if (illegal && Date.now() - illegal.at < 2000) html = <b>{illegal.text}</b>;
  else if (me?.legalPlays.length) {
    const first = b.trick.length === 0 && b.tricksWon.every(n => n === 0);
    if (first) html = <>Your <b>opening lead</b>, pick a card</>;
    else if (b.trick.length === 0) html = <>Your <b>lead</b></>;
    else {
      // name the led suit with its icon, so nobody has to squint at the trick to see what to follow
      const led = suitOf(b.trick[0].card);
      const canFollow = me.hand.some(c => suitOf(c) === led);
      html = canFollow
        ? <>Your turn, follow <Suit s={led} /><b>{SUIT_WORD[led]}</b></>
        : <>No <Suit s={led} />{SUIT_WORD[led]}, <b>play any card</b></>;
    }
  } else if (b.phase === 'call' && b.contract && b.turn !== s.mySeat) html = <>{seatName(s, b.contract.bidder)} is choosing a partner card…</>;
  else if (b.washing && !me?.washOffer) html = <>Sorting cards…</>;
  if (!html) return null;
  return <div className="prompt paper show">{html}{secs !== null && me?.legalPlays.length ? <span className="timer">{Icon.sand}{secs}s</span> : null}</div>;
}
