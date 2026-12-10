/** Small shared UI pieces: suit icons, portraits, ink-line icons (DESIGN.md §5.4), tally marks. */
import { useEffect, useState } from 'react';
import type { Animal, Bid, Snapshot } from '@bridgeee/engine';
import { rankLabel, rankOf, suitOf } from '@bridgeee/engine';
import { SUIT_PATHS, portraitURL } from '../three/art';
import { P } from '../three/util';
import { useStore } from '../lib/store';

export function Suit({ s }: { s: string }) {
  const red = s === 'H' || s === 'D';
  return (
    <svg className={`suit ${red ? 'red' : 'black'}`} viewBox="-0.5 -0.5 1 1" aria-hidden="true">
      {SUIT_PATHS[s].map((d, i) => <path key={i} fill="currentColor" d={d} />)}
    </svg>
  );
}
export const SUIT_WORD: Record<string, string> = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades', NT: 'no trumps' };
export function Strain({ s }: { s: string }) {
  return s === 'NT' ? <span className="nt">NT</span> : <Suit s={s} />;
}
/** Ranks and bid levels as digits. Fraunces' flat-topped 3 reads as a 5, so numerals use Figtree (DESIGN.md §5.1). */
export function Num({ children }: { children: React.ReactNode }) {
  return <span className="num">{children}</span>;
}
/** A card rank (2-10 and A/K/Q/J), in Figtree like the card corners. */
export function Rank({ r }: { r: number }) {
  return <Num>{rankLabel(r)}</Num>;
}
export function BidText({ bid }: { bid: Bid | null }) {
  if (!bid) return <>Pass</>;
  return <span aria-label={`${bid.level} ${SUIT_WORD[bid.strain]}`}><Num>{bid.level}</Num><Strain s={bid.strain} /></span>;
}
export function CardText({ c }: { c: string }) {
  return <span aria-label={c}><Rank r={rankOf(c)} /><Suit s={suitOf(c)} /></span>;
}
export function Portrait({ animal, bot, crown, size = 26 }: { animal: Animal; bot?: boolean; crown?: boolean; size?: number }) {
  return <img src={portraitURL(animal, { bobble: bot ? P.terracotta : null, crown })} width={size} height={size} alt="" draggable={false} />;
}

const I = (d: React.ReactNode) => <svg className="ink" viewBox="0 0 24 24">{d}</svg>;
export const Icon = {
  soundOn: I(<><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>),
  soundOff: I(<><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></>),
  copy: I(<><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>),
  scorepad: I(<><path d="M6 3.5h12a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" /><path d="M12 3.5v17M5 8h14M8 11.5h1.5M14.5 11.5H16M8 15h1.5M14.5 15H16" /></>),
  leave: I(<><path d="M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4" /><path d="M10 8l-4 4 4 4M6 12h9" /></>),
  bulb: I(<><path d="M9 17.5h6M10 20.5h4" /><path d="M12 3.5a5.5 5.5 0 0 0-3.3 9.9c.6.5.8 1.1.8 1.8v.3h5v-.3c0-.7.2-1.3.8-1.8A5.5 5.5 0 0 0 12 3.5z" /></>),
  cup: I(<><path d="M5 9.5h11v4a5.5 5.5 0 0 1-11 0z" /><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16" /><path d="M8 6.5c0-1 1-1 1-2M11.5 6.5c0-1 1-1 1-2" /><path d="M4 20.5h13" /></>),
  emote: I(<><path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4 3.5v-3.5h-.5a2 2 0 0 1-2-2z" /><path d="M9 10.5h.01M15 10.5h.01M9.5 13c1.4 1.2 3.6 1.2 5 0" /></>),
  review: I(<><path d="M3.5 12s3-6 8.5-6 8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6z" /><circle cx="12" cy="12" r="2.5" /></>),
  flag: I(<><path d="M6 20.5v-16M6 4.5h10l-2 3.5 2 3.5H6" /></>),
  sand: <svg className="sand" viewBox="0 0 14 18" fill="none" stroke={P.terracotta} strokeWidth="1.6" strokeLinecap="round"><path d="M2 1.5h10M2 16.5h10M3 1.5c0 4 4 5 4 7.5S3 12.5 3 16.5M11 1.5c0 4-4 5-4 7.5s4 3.5 4 7.5" /><path d="M5 15h4" /></svg>,
  edit: I(<><path d="M4 20h4L19 9l-4-4L4 16z" /></>),
  down: I(<path d="M6 9.5l6 6 6-6" />),
  up: I(<path d="M6 14.5l6-6 6 6" />),
  share: I(<><path d="M12 15V4M8 7.5l4-4 4 4" /><path d="M7 10.5H5.5v9h13v-9H17" /></>),
};

/** Hand-drawn tally marks, grouped in fives. */
export function Tally({ n }: { n: number }) {
  if (!n) return <span style={{ opacity: 0.45 }}>–</span>;
  const lines: string[] = [];
  let x = 3, idx = 0;
  const j = (k: number) => ((Math.sin(k * 12.9898) * 43758.5453) % 1) * 1.4;
  const L = (a: number, b: number, c: number, d: number) => lines.push(`M${a.toFixed(1)},${b.toFixed(1)} L${c.toFixed(1)},${d.toFixed(1)}`);
  const groups = Math.floor(n / 5), rem = n % 5;
  for (let g = 0; g < groups; g++) { for (let i = 0; i < 4; i++) { idx++; L(x + i * 6 + j(idx), 4 + j(idx + 1), x + i * 6 + j(idx + 2), 22 + j(idx + 3)); } L(x - 3, 19, x + 22, 6); x += 34; }
  for (let i = 0; i < rem; i++) { idx++; L(x + i * 6 + j(idx), 4 + j(idx + 1), x + i * 6 + j(idx + 2), 22 + j(idx + 3)); }
  const w = x + rem * 6 + 4;
  // when squeezed for space the marks compress sideways only, keeping their height and stroke weight
  return <svg width={w} height={26} viewBox={`0 0 ${w} 26`} preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d={lines.join(' ')} vectorEffect="non-scaling-stroke" /></svg>;
}

/** Live-updating seconds from a snapshot's ms value. */
export function useCountdown(ms: number | null | undefined) {
  const [now, setNow] = useState(Date.now());
  const [base] = useState(() => ({ at: Date.now() }));
  const snapAt = useStore(s => s.snap);
  useEffect(() => { base.at = Date.now(); }, [snapAt, ms]);
  useEffect(() => { if (ms == null) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [ms]);
  if (ms == null) return null;
  return Math.max(0, Math.ceil((ms - (now - base.at)) / 1000));
}

export function seatName(s: Snapshot, seat: number, you = 'You') {
  if (seat === s.mySeat) return you;
  return s.seats[seat]?.name ?? 'Someone';
}
