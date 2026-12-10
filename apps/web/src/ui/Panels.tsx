/** Decision panels and overlays: bidding box, call picker, wash, claims, result card, lobby, scorepad, review, crowning. */
import { useEffect, useMemo, useState } from 'react';
import {
  ALL_BIDS, type Bid, type Settings, type Snapshot, SUITS, bidHint, bidRank, card as mkCard, cardName, rankLabel, rankOf, suggestCall, callNote, suitOf, targets,
} from '@bridgeee/engine';
import { store, useStore } from '../lib/store';
import { net } from '../net/connection';
import { invite } from '../lib/invite';
import { useNarrow } from '../lib/narrow';
import { Sound } from '../sound';
import { BidText, CardText, Icon, Num, Portrait, Rank, Strain, Suit, seatName, useCountdown } from './bits';
import { P } from '../three/util';

const live = (s: { busy: boolean; cine: unknown }) => !s.busy && !s.cine;

/* ------------------------------------------------------------------ */
/* Bidding box                                                          */
/* ------------------------------------------------------------------ */
export function BiddingBox() {
  const s = useStore(x => x.snap);
  const ok = useStore(live);
  const [sel, setSel] = useState<string | null>(null);
  const [hintOn, setHintOn] = useState(false);
  // tuck the box away to look at your hand; it slides back up on each new turn
  const [tucked, setTucked] = useState(false);
  // hide the box the moment you bid, instead of waiting for the server's reply (PRD S4);
  // if no reply comes (e.g. the bid was refused), it comes back after a few seconds
  const [sent, setSent] = useState(false);
  useEffect(() => { if (!sent) return; const t = setTimeout(() => setSent(false), 4000); return () => clearTimeout(t); }, [sent]);
  const legal = s?.me?.legalBids;
  const key = (b: Bid | null) => (b ? `${b.level}${b.strain}` : 'P');
  const hint = useMemo(() => (s?.board && s.me && legal ? bidHint({ auction: s.board.auction } as never, s.me.hand) : null), [s?.board?.auction.length, !!legal]);
  useEffect(() => { setSel(null); setHintOn(false); setTucked(false); setSent(false); }, [s?.board?.auction.length, s?.board?.number]);
  if (!s || !legal || !ok || !s.board || sent) return null;
  const toggle = () => { setTucked(t => !t); Sound.tap(); };
  if (tucked) {
    return (
      <button className="bidbox-tab ia" onClick={toggle} aria-expanded={false} aria-label="Show bidding box">
        {Icon.up}Show bids{sel && <span className="picked">{sel === 'P' ? 'Pass' : <BidText bid={{ level: +sel[0], strain: sel.slice(1) as Bid['strain'] }} />}</span>}
      </button>
    );
  }
  const legalSet = new Set(legal.map(key));
  const minRank = legal.length ? bidRank(legal[0]) : 99;
  const shown = ALL_BIDS.filter(b => bidRank(b) >= Math.max(0, minRank - (minRank % 5)));
  const choose = (k: string) => {
    if (sel === k) return submit(k);
    Sound.tap(); setSel(k);
  };
  const submit = (k: string) => {
    Sound.bidTap();
    const bid = k === 'P' ? null : { level: +k[0], strain: k.slice(1) as Bid['strain'] };
    net.send({ type: 'bid', bid });
    setSel(null); setSent(true);
  };
  const hk = hint ? key(hint.bid) : null;
  return (
    <div className="bidbox ia" role="group" aria-label="Bidding box">
      <div className="head">
        <b>Your bid</b>
        <div className="tools">
          {s.settings.aids && hint && (
            <button className={`bulb ${hintOn ? 'on' : ''}`} onClick={() => { setHintOn(h => !h); Sound.tap(); }} aria-pressed={hintOn}>{Icon.bulb}hint</button>
          )}
          <button className="bulb" onClick={toggle} aria-expanded={true} aria-label="Hide bidding box to see your hand">{Icon.down}hide</button>
        </div>
      </div>
      <div className="bidgrid">
        {shown.map(b => {
          const k = key(b);
          return (
            <button key={k} className={`bidcard ${sel === k ? 'sel' : ''} ${hintOn && hk === k ? 'hint' : ''}`} disabled={!legalSet.has(k)} onClick={() => choose(k)} aria-label={`${b.level} ${b.strain}`}>
              <Num>{b.level}</Num><Strain s={b.strain} />
            </button>
          );
        })}
      </div>
      {hintOn && hint && <div className="hintnote">{hint.note}</div>}
      <div className="foot">
        <button className={`pass ${sel === 'P' ? 'sel' : ''} ${hintOn && hk === 'P' ? 'hint' : ''}`} onClick={() => choose('P')}>Pass</button>
        <button className="btn confirm" disabled={!sel} onClick={() => sel && submit(sel)}>
          {sel ? <>Bid {sel === 'P' ? 'Pass' : <BidText bid={{ level: +sel[0], strain: sel.slice(1) as Bid['strain'] }} />}</> : 'Pick a bid'}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Call picker                                                          */
/* ------------------------------------------------------------------ */
export function CallPicker() {
  const s = useStore(x => x.snap);
  const ok = useStore(live);
  const k = s?.board?.contract;
  const [suit, setSuit] = useState<string>('S');
  const [sel, setSel] = useState<string | null>(null);
  const hint = useMemo(() => (s?.me?.canCall && k ? suggestCall(s.me.hand, k.strain) : null), [s?.me?.canCall, k?.strain]);
  useEffect(() => { if (hint) { setSuit(suitOf(hint)); setSel(null); } }, [hint]);
  if (!s || !s.me?.canCall || !ok || !k) return null;
  const own = new Set(s.me.hand);
  const solo = s.settings.goSolo;
  const tg = targets(k.level);
  const confirm = () => { if (!sel) return; Sound.bidTap(); net.send({ type: 'call', card: sel }); };
  return (
    <div className="center-card paper ia" role="dialog" aria-label="Call your partner">
      <h3>Call your partner</h3>
      <p>You won the auction at <b><BidText bid={k} /></b>, so your side needs {tg.bid} tricks. Name a card: whoever holds it is your secret partner.</p>
      <div className="suit-tabs">
        {SUITS.slice().reverse().map(x => (
          <button key={x} className={`suit-tab ${suit === x ? 'on' : ''}`} onClick={() => { setSuit(x); Sound.tap(); }} aria-label={x}><Suit s={x} /></button>
        ))}
      </div>
      <div className="ranks">
        {[14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map(r => {
          const c = mkCard(suit as never, r);
          const mine = own.has(c) && !solo;
          return (
            <button key={c} className={`rank ${suit === 'H' || suit === 'D' ? 'red' : ''} ${mine ? 'own' : ''} ${sel === c ? 'sel' : ''} ${s.settings.aids && hint === c ? 'hint' : ''}`}
              disabled={mine} onClick={() => { Sound.tap(); if (sel === c) confirm(); else setSel(c); }} aria-label={c}>
              <Rank r={r} />
            </button>
          );
        })}
      </div>
      {s.settings.aids && hint && <div className="caveat-line">{callNote(hint)}</div>}
      <div className="row">
        <button className="btn" disabled={!sel} onClick={confirm}>{sel ? <>Call the <CardText c={sel} /></> : 'Pick a card'}</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Wash prompt                                                          */
/* ------------------------------------------------------------------ */
export function WashPrompt() {
  const s = useStore(x => x.snap);
  const ok = useStore(live);
  const offer = s?.me?.washOffer;
  const [left, setLeft] = useState(8);
  useEffect(() => {
    if (!offer || !ok) return;
    setLeft(8);
    const t = setInterval(() => setLeft(l => Math.max(0, l - 1)), 1000);
    return () => clearInterval(t);
  }, [!!offer, ok]);
  if (!s || !offer || !ok) return null;
  return (
    <div className="center-card paper ia" role="dialog" aria-label="Wash your hand?">
      <h3>Weak hand ({offer.points} pt{offer.points === 1 ? '' : 's'}). Wash it?</h3>
      <p>Aces count 2, kings, queens and jacks count 1. Under 3 and you may throw the deal in for a fresh one.</p>
      <div className="row">
        <span className="countdown">{Icon.sand}keeps in {left}s</span>
        <button className="btn quiet" onClick={() => { Sound.tap(); net.send({ type: 'wash', wash: false }); }}>Keep</button>
        <button className="btn" onClick={() => { Sound.sigh(); net.send({ type: 'wash', wash: true }); }}>Wash</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Claims & call it                                                     */
/* ------------------------------------------------------------------ */
/** A face-up hand as big flat cards, one row per suit, trumps first (the server already sorts it that way). */
export function FaceUpCards({ cards, trump }: { cards: string[]; trump: string | null }) {
  const rows: { s: string; cs: string[] }[] = [];
  for (const c of cards) {
    const s = suitOf(c);
    const row = rows.find(x => x.s === s);
    if (row) row.cs.push(c); else rows.push({ s, cs: [c] });
  }
  if (!rows.length) return <div className="faceup-empty">No cards left.</div>;
  return (
    <div className="faceup">
      {rows.map(r => (
        <div key={r.s} className={`faceup-row ${r.s === trump ? 'trump' : ''}`}>
          <span className="faceup-suit"><Suit s={r.s} />{r.s === trump && <i>trumps</i>}</span>
          <span className="faceup-cards">
            {r.cs.map(c => (
              <span key={c} className={`fcard ${r.s === 'H' || r.s === 'D' ? 'red' : ''}`} aria-label={cardName(c)}>
                <b>{rankLabel(rankOf(c))}</b><Suit s={r.s} />
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

const trumpOf = (s: Snapshot) => { const k = s.board?.contract; return k && k.strain !== 'NT' ? k.strain : null; };

/** A claim, shown to everyone with the claimed cards laid out readably (PRD C1–C3). */
export function ClaimRespond() {
  const s = useStore(x => x.snap);
  const ok = useStore(live);
  const cl = s?.board?.claim;
  if (!s || !s.board || !cl || !ok || s.phase !== 'playing') return null;
  const mine = cl.seat === s.mySeat;
  const answering = !!s.me?.claimRespond;
  const cards = s.board.exposed[cl.seat] ?? (mine ? s.me?.hand : null) ?? [];
  const waitingOn = cl.awaiting.map(x => seatName(s, x, 'you')).join(' & ');
  return (
    <div className="center-card claim-card paper ia" role="dialog" aria-label={answering ? 'Answer the claim' : 'Claim'}>
      <h3>{mine ? 'You claim the rest' : `${seatName(s, cl.seat)} claims the rest`}</h3>
      <p>{answering
        ? 'Accept if you can’t take another trick from these cards. Reject and play goes on, with them still face-up.'
        : `Waiting for ${waitingOn} to answer…`}</p>
      <FaceUpCards cards={cards} trump={trumpOf(s)} />
      {answering && (
        <div className="row">
          <button className="btn quiet" onClick={() => { Sound.tap(); net.send({ type: 'claimRespond', accept: false }); }}>Reject</button>
          <button className="btn sage" onClick={() => { Sound.tap(); net.send({ type: 'claimRespond', accept: true }); }}>Accept</button>
        </div>
      )}
    </div>
  );
}

/** A hand left face-up after a rejected claim, opened from that player's nameplate (PRD C4, C6). */
export function FaceUpSheet() {
  const s = useStore(x => x.snap);
  const seat = useStore(x => x.faceUpSeat);
  const b = s?.board;
  const cards = seat !== null && b && s?.phase === 'playing' && !b.result && !b.claim ? b.exposed[seat] : null;
  useEffect(() => { if (seat !== null && !cards) store.set({ faceUpSeat: null }); }, [seat, !!cards]);
  if (!s || seat === null || !cards) return null;
  return (
    <div className="center-card claim-card faceup-sheet paper ia" role="dialog" aria-label="Face-up cards">
      <h3>{seatName(s, seat)}’s face-up cards</h3>
      <FaceUpCards cards={cards} trump={trumpOf(s)} />
      <div className="row"><button className="btn small" onClick={() => { Sound.tap(); store.set({ faceUpSeat: null }); }}>Close</button></div>
    </div>
  );
}

export function Actions() {
  const s = useStore(x => x.snap);
  const ok = useStore(live);
  const [confirming, setConfirming] = useState<'claim' | 'callIt' | null>(null);
  useEffect(() => setConfirming(null), [s?.board?.trick.length, s?.board?.number]);
  if (!s || !ok || !s.me || s.phase !== 'playing') return null;
  const { canClaim, canCallIt } = s.me;
  if (!canClaim && !canCallIt) return null;
  if (confirming) {
    return (
      <div className="center-card paper ia" style={{ top: '34%' }}>
        <h3>{confirming === 'claim' ? 'Claim the rest?' : 'Call it?'}</h3>
        <p>{confirming === 'claim'
          ? 'Your hand goes face-up and you claim every remaining trick for your side. If anyone rejects, play continues with your cards showing.'
          : 'You’re saying your side has already reached its target. Right, and the board is yours. Wrong, and it goes to the other side.'}</p>
        <div className="row">
          <button className="linkish" onClick={() => setConfirming(null)}>Not yet</button>
          <button className="btn" onClick={() => { Sound.tap(); net.send({ type: confirming }); setConfirming(null); }}>{confirming === 'claim' ? 'Claim' : 'Call it'}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="actions">
      {canClaim && <button className="btn small quiet" onClick={() => setConfirming('claim')}>{Icon.flag} Claim the rest</button>}
      {canCallIt && <button className="btn small quiet" onClick={() => setConfirming('callIt')}>Call it: we’ve won</button>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Board result                                                         */
/* ------------------------------------------------------------------ */
export function resultWords(s: Snapshot) {
  const b = s.board!, r = b.result!, k = r.contract;
  const bidder = seatName(s, k.bidder), partner = seatName(s, r.partner);
  const defenders = [0, 1, 2, 3].filter(x => x !== k.bidder && x !== r.partner).map(x => seatName(s, x));
  const mySide = s.mySeat === null ? null : s.mySeat === k.bidder || s.mySeat === r.partner ? 'bid' : 'def';
  const iWon = mySide === null ? null : (mySide === 'bid') === r.made;
  const title = r.made ? (iWon === false ? 'They made it' : 'Made it!') : iWon === false ? 'Set…' : 'Set!';
  // the level itself is rendered after `line` as <Num>
  const line = r.made ? (r.solo ? `${bidder} made ` : `${bidder} & ${partner} made `) : '';
  const pts = r.points.map((p, seat) => ({ p, name: seatName(s, seat) })).filter(x => x.p > 0).map(x => `${x.name} +${x.p}`).join(' · ');
  return { title, line, pts, defenders, bidder, partner, iWon };
}

export function ResultCard() {
  const s = useStore(x => x.snap);
  const ok = useStore(live);
  const crowning = useStore(x => x.crowning);
  const secs = useCountdown(s?.countdown ?? null);
  if (!s || !ok || !s.board?.result || crowning || s.phase === 'ended' || s.phase === 'lobby') return null;
  const b = s.board, r = b.result!, k = r.contract;
  const w = resultWords(s);
  const mine = s.mySeat !== null ? s.seats[s.mySeat] : null;
  const ready = mine?.ready;
  const humansWaiting = s.seats.filter(x => x.kind === 'human' && !x.ready).map(x => x.name);
  const reason = r.reason === 'claim' ? ' (claimed)' : r.reason === 'callIt' ? (r.callIt?.correct ? ' (called it, rightly)' : ' (called it too soon)') : '';
  return (
    <div className="result paper ia" role="dialog" aria-label="Board result">
      <div className="contract">Board {b.number} · <Num>{k.level}</Num><Strain s={k.strain} /> by {w.bidder}</div>
      <h2>{w.title}</h2>
      <div className="line">
        {r.made
          ? <>{w.line}<Num>{k.level}</Num><Strain s={k.strain} /> ({r.bidSideTricks} tricks){reason}.</>
          : <>{w.line}<Num>{k.level}</Num><Strain s={k.strain} /> set! {w.defenders.join(' & ')} took {r.defSideTricks}{reason}.</>}
      </div>
      <div className="pts">{w.pts}</div>
      <div className="btns">
        <button className="btn small quiet" onClick={() => { Sound.pageTurn(); store.set({ reviewOpen: true }); }}>{Icon.review} Review hand</button>
        <button className="btn small quiet" onClick={() => { Sound.pageTurn(); store.set({ scorepadOpen: true }); }}>{Icon.scorepad} Scorepad</button>
      </div>
      {s.phase === 'between' && s.mySeat !== null && (
        <div className="btns">
          {!ready
            ? <button className="btn cupbtn" onClick={() => { Sound.clink(); net.send({ type: 'ready', ready: true }); }}>{Icon.cup} Lift your teacup for board {b.number + 1}</button>
            : <div className="waiting">Teacup up. Waiting for {humansWaiting.join(', ') || 'the table'}…</div>}
        </div>
      )}
      {s.phase === 'between' && secs !== null && <div className="waiting">{Icon.sand}Next board in {secs}s. Anyone still sitting with a cold cup gets a bot.</div>}
      {s.phase === 'between' && s.mySeat === null && <div className="waiting">Tap your old chair to take it back next board.</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Lobby                                                                */
/* ------------------------------------------------------------------ */
function Seg<T extends string | number | boolean>({ value, options, onChange, disabled }: { value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <span className="seg">
      {options.map(([v, label]) => (
        <button key={String(v)} className={v === value ? 'on' : ''} disabled={disabled} onClick={() => { Sound.tap(); onChange(v); }}>{label}</button>
      ))}
    </span>
  );
}

function TableSettings({ s, onDone }: { s: Snapshot; onDone: () => void }) {
  const st = s.settings;
  const set = (p: Partial<Settings>) => net.send({ type: 'settings', settings: p });
  return (
    <>
      <div className="setrow">Boards <Seg value={st.boards} options={[[4, '4'], [8, '8'], [12, '12']]} onChange={v => set({ boards: v })} /></div>
      <div className="setrow">Weak-hand wash <Seg value={st.wash} options={[['choice', 'ask'], ['auto', 'auto'], ['off', 'off']]} onChange={v => set({ wash: v })} /></div>
      <div className="setrow">Turn timer <Seg value={st.turnTimer} options={[[0, 'off'], [30, '30s'], [60, '60s']]} onChange={v => set({ turnTimer: v })} /></div>
      <div className="setrow">Learning aids <Seg value={st.aids} options={[[true, 'on'], [false, 'off']]} onChange={v => set({ aids: v })} /></div>
      <div className="setrow">Bots <Seg value={st.botSkill} options={[['gentle', 'gentle'], ['canny', 'canny']]} onChange={v => set({ botSkill: v })} /></div>
      <div className="setrow">Pass is final <Seg value={st.passIsFinal} options={[[false, 'no'], [true, 'yes']]} onChange={v => set({ passIsFinal: v })} /></div>
      <div className="setrow">Go solo <Seg value={st.goSolo} options={[[false, 'no'], [true, 'yes']]} onChange={v => set({ goSolo: v })} /></div>
      <div className="setrow">“Call it” rule <Seg value={st.callIt} options={[[false, 'no'], [true, 'yes']]} onChange={v => set({ callIt: v })} /></div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}><button className="btn small" onClick={onDone}>Done</button></div>
    </>
  );
}

function settingsSummary(s: Snapshot) {
  const st = s.settings;
  const rules = [st.passIsFinal && 'pass is final', st.goSolo && 'go solo', st.callIt && '“call it”'].filter(Boolean);
  return `${st.boards} boards · wash: ${st.wash === 'choice' ? 'ask' : st.wash} · timer: ${st.turnTimer ? `${st.turnTimer}s` : 'off'} · aids ${st.aids ? 'on' : 'off'} · ${st.botSkill} bots${rules.length ? ' · ' + rules.join(', ') : ''}`;
}

function InviteButton({ code }: { code: string }) {
  const [done, setDone] = useState<string | null>(null);
  const go = async () => {
    Sound.tap();
    const r = await invite(code);
    const label = r === 'shared' ? 'Sent!' : r === 'copied' ? 'Link copied!' : null;
    if (label) { setDone(label); setTimeout(() => setDone(null), 1800); }
  };
  return <button className="btn small" onClick={go}>{Icon.share}{done ?? 'Invite friends'}</button>;
}

export function LobbyPanel() {
  const s = useStore(x => x.snap);
  const narrow = useNarrow();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  if (!s || s.phase !== 'lobby') return null;
  const host = s.host === s.you;
  const hostName = s.players.find(p => p.host)?.name ?? 'the host';
  const title = host ? 'Your table' : `${hostName}’s table`;
  const settingsBtn = host && !open && <button className="btn small quiet" onClick={() => { Sound.pageTurn(); setOpen(true); }}>Table settings</button>;

  if (narrow) {
    // phones: one bottom sheet holds everything, in order, so nothing overlaps (PRD H1–H4)
    const watchers = s.players.filter(p => p.seat === null && p.connected);
    return (
      <div className={`lobby-panel lobby-sheet paper ia ${collapsed ? 'collapsed' : ''}`} role="region" aria-label={title}>
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="sheet-toggle" aria-expanded={!collapsed} onClick={() => { Sound.tap(); setCollapsed(c => !c); setOpen(false); }}>
            {collapsed ? Icon.up : Icon.down}{collapsed ? 'More' : 'Less'}
          </button>
        </div>
        {!collapsed && !open && <div className="help">Share the code, tap a chair to sit, then lift your teacup.</div>}
        {!collapsed && !open && <div className="summary">{settingsSummary(s)}</div>}
        {!collapsed && !open && (settingsBtn || !s.practice) && (
          <div className="sheet-row">{settingsBtn}{!s.practice && <InviteButton code={s.code} />}</div>
        )}
        {!collapsed && !open && watchers.length > 0 && (
          <div className="summary">In the armchair: {watchers.map(w => (w.id === s.you ? 'you' : w.name)).join(', ')}</div>
        )}
        {open ? <TableSettings s={s} onDone={() => setOpen(false)} /> : <LobbyActions s={s} />}
      </div>
    );
  }
  return (
    <div className="lobby-panel paper ia">
      <h3>{title}</h3>
      <div className="help">Share the code on the luggage tag. Tap a chair to sit, then lift your teacup when you’re ready.</div>
      {!open && <div className="summary">{settingsSummary(s)}</div>}
      {settingsBtn}
      {open && <TableSettings s={s} onDone={() => setOpen(false)} />}
    </div>
  );
}

/** Your seat's buttons and the Deal button: under the table on desktop, inside the sheet on phones. */
function LobbyActions({ s }: { s: Snapshot }) {
  const host = s.host === s.you;
  const mine = s.mySeat;
  const south = s.seats[mine ?? 0];
  const filled = s.seats.every(x => x.kind !== 'empty');
  const unready = s.seats.filter(x => x.kind === 'human' && !x.ready).map(x => (x.id === s.you ? 'you' : x.name));
  const why = !filled ? 'Fill all four chairs (add bots for empty ones)' : unready.length ? `Waiting for ${unready.join(', ')} to lift a teacup` : null;
  return (
    <div className="lobby-actions">
      {mine === null && south.kind === 'empty' && (
        <div className="lobby-row">
          <button className="btn" onClick={() => { Sound.tap(); net.send({ type: 'sit', seat: 0 }); }}>Sit in this chair</button>
          {host && <button className="btn small quiet" onClick={() => net.send({ type: 'addBot', seat: 0 })}>Add a bot here</button>}
        </div>
      )}
      {mine !== null && (
        <div className="lobby-row">
          <button className="btn cupbtn" onClick={() => { Sound.clink(); net.send({ type: 'ready', ready: !south.ready }); }}>
            {Icon.cup} {south.ready ? 'Teacup lifted' : 'Lift your teacup'}
          </button>
          <button className="btn small quiet" onClick={() => net.send({ type: 'stand' })}>Stand up</button>
        </div>
      )}
      {host && <button className="btn deal" disabled={!!why} onClick={() => { Sound.riffle(); net.send({ type: 'deal' }); }}>Deal the cards</button>}
      {host && why && <div className="lobby-why paper">{why}</div>}
      {!host && <div className="lobby-why paper">The host deals once everyone’s teacup is up.</div>}
    </div>
  );
}

export function LobbyBottom() {
  const s = useStore(x => x.snap);
  const narrow = useNarrow();
  if (!s || s.phase !== 'lobby' || narrow) return null;
  return <div className="lobby-bottom"><LobbyActions s={s} /></div>;
}

/* ------------------------------------------------------------------ */
/* Scorepad                                                             */
/* ------------------------------------------------------------------ */
export function Scorepad() {
  const open = useStore(x => x.scorepadOpen);
  const s = useStore(x => x.snap);
  if (!open || !s) return null;
  const parts = s.participants;
  const best = Math.max(0, ...parts.map(p => p.points));
  return (
    <div className="modal-back ia" onClick={e => { if (e.target === e.currentTarget) store.set({ scorepadOpen: false }); }}>
      <div className="paper ruled scorepad" role="dialog" aria-label="Scorepad">
        <h2>Scorepad</h2>
        {!s.history.length ? <div className="empty">No boards finished yet. The first one goes here.</div> : (
          <table>
            <thead>
              <tr>
                <th />
                {parts.map(p => (
                  <th key={p.id}>
                    <span className="crownmark">{p.points === best && best > 0 ? 'leader' : ''}</span>
                    <Portrait animal={p.animal} bot={p.bot} crown={p.points === best && best > 0} size={38} />
                    {p.id === s.you ? 'You' : p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.history.map(h => (
                <tr key={h.board}>
                  <td className="b">#{h.board} <Num>{h.contract.level}</Num><Strain s={h.contract.strain} /> {h.made ? 'made' : 'set'}</td>
                  {parts.map(p => { const v = h.points[p.id]; return <td key={p.id} className={v ? '' : 'zero'}>{v ? `+${v}` : h.seatIds.includes(p.id) ? '–' : ''}</td>; })}
                </tr>
              ))}
              <tr className="total">
                <td className="b">Total</td>
                {parts.map(p => <td key={p.id}>{p.points}</td>)}
              </tr>
            </tbody>
          </table>
        )}
        <div className="row" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn small" onClick={() => store.set({ scorepadOpen: false })}>Close</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Review hand                                                          */
/* ------------------------------------------------------------------ */
export function Review() {
  const open = useStore(x => x.reviewOpen);
  const s = useStore(x => x.snap);
  const b = s?.board;
  if (!open || !s || !b?.original) return null;
  const k = b.contract!;
  const role = (seat: number) => (seat === k.bidder ? 'bidder' : seat === b.partner ? 'partner' : 'defender');
  return (
    <div className="modal-back ia" onClick={e => { if (e.target === e.currentTarget) store.set({ reviewOpen: false }); }}>
      <div className="paper review" role="dialog" aria-label="Review hand">
        <h2 className="fraunces" style={{ fontSize: 28, fontWeight: 800 }}>Board {b.number}, as dealt</h2>
        <div className="hands">
          {b.original.map((h, seat) => {
            const o = s.seats[seat];
            return (
              <div className="hand" key={seat}>
                <h5>{o.animal && <Portrait animal={o.animal} bot={o.kind === 'bot'} />}{seatName(s, seat)} <em>{role(seat)} · took {b.tricksWon[seat]}</em></h5>
                {SUITS.slice().reverse().map(su => {
                  const cs = h.filter(c => suitOf(c) === su).sort((x, y) => rankOf(y) - rankOf(x));
                  return (
                    <div className="suitrow" key={su}>
                      <Suit s={su} />
                      {cs.length ? cs.map(c => <span key={c} className={c === b.called ? 'called' : ''}><Rank r={rankOf(c)} /></span>) : <span style={{ opacity: 0.4 }}>–</span>}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="auction">
          Auction: {b.auction.map((a, i) => <span key={i}>{seatName(s, a.seat)} <BidText bid={a.bid} />{i < b.auction.length - 1 ? ', ' : ''}</span>)}. Partner card: <CardText c={b.called!} />.
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn small" onClick={() => store.set({ reviewOpen: false })}>Close</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Session end: crowning                                                */
/* ------------------------------------------------------------------ */
export function Crowning() {
  const s = useStore(x => x.snap);
  const crowning = useStore(x => x.crowning);
  const busy = useStore(x => x.busy);
  if (!s || s.phase !== 'ended' || !crowning || busy) return null;
  const winners = new Set(s.winners ?? []);
  const parts = [...s.participants].sort((a, b) => b.points - a.points || b.made - a.made);
  const ws = parts.filter(p => winners.has(p.id));
  const name = (id: string, n: string) => (id === s.you ? 'You' : n);
  const title = ws.length === 1 ? (ws[0].id === s.you ? 'You win!' : `${ws[0].name} wins!`) : `${ws.map(w => name(w.id, w.name)).join(' & ')} share the crown!`;
  const host = s.host === s.you;
  const youWon = winners.has(s.you);
  let place = 0, last = -1;
  return (
    <div className="crowning ia">
      {youWon && <img className="youcrown" src={crownURL()} alt="" />}
      <div className="title">{title}</div>
      <div className="card paper ruled">
        <ol>
          {parts.map((p, i) => {
            if (p.points !== last) { place = i + 1; last = p.points; }
            return (
              <li key={p.id} className={winners.has(p.id) ? 'win' : ''}>
                <span className="pl">{place === 1 ? '1st' : place === 2 ? '2nd' : place === 3 ? '3rd' : `${place}th`}</span>
                <Portrait animal={p.animal} bot={p.bot} crown={winners.has(p.id)} size={34} />
                {name(p.id, p.name)}
                <span className="pt">{p.points}</span>
              </li>
            );
          })}
        </ol>
        <div className="btns">
          <button className="btn small quiet" onClick={() => store.set({ scorepadOpen: true })}>{Icon.scorepad} Scorepad</button>
          {host ? <button className="btn" onClick={() => { Sound.riffle(); net.send({ type: 'playAgain' }); }}>Play again</button>
            : <span className="caveat" style={{ fontSize: 20, color: 'var(--ink-soft)' }}>The host can start another session</span>}
          <button className="btn small quiet" onClick={() => net.leave()}>Leave</button>
        </div>
      </div>
    </div>
  );
}
let _crown: string | null = null;
function crownURL() {
  if (_crown) return _crown;
  const c = document.createElement('canvas'); c.width = 140; c.height = 100;
  const g = c.getContext('2d')!;
  const w = 120, h = w * 0.55, cx = 70, by = 92;
  const p = new Path2D(); p.moveTo(cx - w / 2, by); p.lineTo(cx - w / 2, by - h * 0.45); p.lineTo(cx - w / 4, by - h * 0.15); p.lineTo(cx, by - h); p.lineTo(cx + w / 4, by - h * 0.15); p.lineTo(cx + w / 2, by - h * 0.45); p.lineTo(cx + w / 2, by); p.closePath();
  g.fillStyle = P.mustard; g.fill(p); g.strokeStyle = P.ink; g.lineWidth = 5; g.lineJoin = 'round'; g.stroke(p);
  _crown = c.toDataURL();
  return _crown;
}

/* ------------------------------------------------------------------ */
/* Cinematic overlays + notes + confetti                                */
/* ------------------------------------------------------------------ */
export function Letterbox() {
  const c = useStore(x => x.cine);
  const on = c?.kind === 'contract' || c?.kind === 'partner';
  return (
    <>
      <div id="letterbox" className={on ? 'on' : ''}>
        <div className="dim" /><div className="bar top" /><div className="bar bottom" />
        {c?.kind === 'contract' && (
          <div className="reveal" key="contract">
            <div className="kicker">The contract is</div>
            <div className="big"><Num>{c.level}</Num><Strain s={c.strain} /></div>
            <div className="sub">{c.bidder === 'You' ? 'You’re' : `${c.bidder} is`} looking for the <span className="mini"><CardText c={c.called} /></span></div>
            <div className={`role ${c.roleKind}`}>{c.role}</div>
          </div>
        )}
        {c?.kind === 'partner' && (
          <div className="reveal" key="partner">
            <div className="kicker">{c.solo ? 'Going solo!' : 'The partner is'}</div>
            <div className="face"><Portrait animal={c.animal} size={150} /></div>
            <div className="big name">{c.solo ? c.bidderName : c.you ? 'You!' : c.name}</div>
            <div className="sub">{c.solo ? <>called their own <span className="mini"><CardText c={c.card} /></span>, one against three</> : <>{c.you ? 'held' : 'held'} the <span className="mini"><CardText c={c.card} /></span></>}</div>
          </div>
        )}
      </div>
      {c?.kind === 'wash' && <div className="toast-big paper">Wash! {c.name === 'You' ? 'You threw' : `${c.name} threw`} in a weak hand<small>Fresh cards from the next dealer</small></div>}
      {c?.kind === 'allPassed' && <div className="toast-big paper">Everyone passed<small>The next dealer shuffles up</small></div>}
      {c?.kind === 'callIt' && <div className="toast-big paper">{c.name} calls it!<small>{c.correct ? 'And they’re right.' : 'Too soon! The board goes the other way.'}</small></div>}
      <div className="skip">tap to skip</div>
    </>
  );
}

export function Notes() {
  const notes = useStore(x => x.notes);
  return <div className="notes" aria-live="polite">{notes.map(n => <div key={n.id} className={`pnote paper ${n.kind}`}>{n.text}</div>)}</div>;
}

export function Confetti() {
  const n = useStore(x => x.confetti);
  useEffect(() => {
    if (!n) return;
    const cols = [P.mustard, P.terracotta, P.sage, P.teamUs, P.paper];
    const els: HTMLElement[] = [];
    for (let i = 0; i < 70; i++) {
      const d = document.createElement('div'); d.className = 'confetti';
      d.style.left = Math.random() * 100 + 'vw'; d.style.background = cols[i % cols.length];
      d.style.setProperty('--dx', (Math.random() * 240 - 120) + 'px'); d.style.setProperty('--rot', (Math.random() * 1440 - 720) + 'deg');
      d.style.animationDuration = 2.2 + Math.random() * 1.4 + 's'; d.style.animationDelay = Math.random() * 0.5 + 's';
      document.body.appendChild(d); els.push(d);
    }
    const t = setTimeout(() => els.forEach(e => e.remove()), 4500);
    return () => clearTimeout(t);
  }, [n]);
  return null;
}
