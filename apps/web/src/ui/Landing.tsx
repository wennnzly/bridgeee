/** Title screen, name + animal picker, and the letter-tile join screen (DESIGN.md §9.1–9.2). */
import { useEffect, useRef, useState } from 'react';
import { ANIMALS, type Animal, normalizeCode } from '@bridgeee/engine';
import { store, useStore, note } from '../lib/store';
import { saveProfile } from '../lib/profile';
import { ANIMAL_STYLE } from '../three/art';
import { net } from '../net/connection';
import { Sound } from '../sound';
import { Portrait } from './bits';
import { type Quality, applyQuality, quality } from '../three/quality';

type Next = 'host' | 'join' | 'practice' | 'code' | null;
let afterProfile: Next = null;

function go(next: Next) {
  const p = store.get().profile;
  if (!p) { afterProfile = next; store.set({ profileOpen: true }); return; }
  Sound.init(); Sound.tap();
  if (next === 'host') net.host(p);
  else if (next === 'practice') net.practice(p);
  else if (next === 'join') store.set({ screen: 'join', triedCode: null });
  else if (next === 'code' && store.get().pendingCode) { net.join(p, store.get().pendingCode!); store.set({ pendingCode: null }); }
}

export function Landing() {
  const profile = useStore(s => s.profile);
  const pending = useStore(s => s.pendingCode);
  return (
    <div className="landing">
      <div className="sign-wrap">
        <i className="rope l" /><i className="rope r" />
        <div className="sign">
          <h1>bridg<span className="e">eee</span></h1>
          <div className="tagline">Singapore bridge with friends, by the window</div>
        </div>
      </div>
      <div className="landing-actions">
        {pending ? (
          <button className="paper bigcard host ia" onClick={() => go('code')}>
            <div className="t">Join table {pending}</div>
            <div className="d">You were invited. Pull up a chair.</div>
          </button>
        ) : (
          <div className="landing-cards">
            <button className="paper bigcard host ia" onClick={() => go('host')}>
              <div className="t">Host a table</div>
              <div className="d">Get a room code to share with friends.</div>
            </button>
            <button className="paper bigcard ia" onClick={() => go('join')}>
              <div className="t">Join with code</div>
              <div className="d">Someone sent you four letters?</div>
            </button>
            <button className="paper bigcard ia" onClick={() => go('practice')}>
              <div className="t">Practice</div>
              <div className="d">Play a session with three friendly bots.</div>
            </button>
          </div>
        )}
        {profile && (
          <button className="me-chip ia" onClick={() => store.set({ profileOpen: true })} aria-label="Change name or animal">
            <Portrait animal={profile.animal} size={34} />
            {profile.name}
            <span className="edit">change</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function ProfileModal() {
  const open = useStore(s => s.profileOpen);
  const profile = useStore(s => s.profile);
  const [name, setName] = useState(profile?.name ?? '');
  const [animal, setAnimal] = useState<Animal>(profile?.animal ?? 'fox');
  const [gfx, setGfx] = useState<Quality>(quality);
  useEffect(() => { if (open) { setName(profile?.name ?? ''); setAnimal(profile?.animal ?? ANIMALS[Math.floor(Math.random() * ANIMALS.length)]); } }, [open]);
  if (!open) return null;
  const save = () => {
    const p = saveProfile(name, animal);
    store.set({ profile: p, profileOpen: false });
    const snap = store.get().snap;
    if (snap) net.send({ type: 'profile', name: p.name, animal: p.animal });
    Sound.init(); Sound.voice(animal);
    const n = afterProfile; afterProfile = null;
    if (n) go(n);
  };
  return (
    <div className="modal-back ia" onClick={e => { if (e.target === e.currentTarget && profile) store.set({ profileOpen: false }); }}>
      <div className="paper modal" role="dialog" aria-label="Who are you?">
        <h2>{profile ? 'Change your look' : 'Pull up a chair'}</h2>
        <div className="sub">Pick a name and an animal. We’ll remember you.</div>
        <label className="field">
          <span>Your name</span>
          <input value={name} maxLength={16} autoFocus placeholder="Pip" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} />
        </label>
        <div className="field"><span>Your animal</span></div>
        <div className="animals">
          {ANIMALS.map(a => (
            <button key={a} className={`animal ${a === animal ? 'on' : ''}`} onClick={() => { setAnimal(a); Sound.init(); Sound.voice(a); }} aria-pressed={a === animal}>
              <Portrait animal={a} size={64} />
              <b>{ANIMAL_STYLE[a].label}</b>
              <i>{ANIMAL_STYLE[a].blurb}</i>
            </button>
          ))}
        </div>
        <div className="field"><span>Graphics</span></div>
        <div className="seg gfx" role="radiogroup" aria-label="Graphics">
          {(['smooth', 'pretty'] as const).map(q => (
            <button key={q} role="radio" aria-checked={gfx === q} className={gfx === q ? 'on' : ''} onClick={() => { Sound.tap(); applyQuality(q, true); setGfx(q); }}>
              <b>{q === 'smooth' ? 'Smooth' : 'Pretty'}</b>
              <i>{q === 'smooth' ? 'Quicker on phones' : 'Softer shadows, sharper'}</i>
            </button>
          ))}
        </div>
        <div className="row">
          {profile && <button className="linkish" onClick={() => store.set({ profileOpen: false })}>Cancel</button>}
          <button className="btn" onClick={save}>{profile ? 'Save' : 'Sit down'}</button>
        </div>
      </div>
    </div>
  );
}

const CODE_LEN = 4;

/** The code in whatever was typed or pasted: a bare code, or an invite link (…/r/PURR). */
export function codeFrom(raw: string): string {
  const link = raw.match(/\/r\/([A-Za-z]{4,6})/);
  return normalizeCode(link ? link[1] : raw).slice(0, CODE_LEN);
}

export function JoinScreen() {
  // `raw` is exactly what the keyboard put in the box. It is never rewritten while typing:
  // replacing it (e.g. uppercasing) mid-word makes Android keyboards jump the cursor to the
  // start, which typed codes in reverse (PURR → RRUP).
  // after a "not found" the letters you tried stay on screen to check (PRD J5)
  const [raw, setRaw] = useState(() => store.get().triedCode ?? '');
  const lastJoined = useRef(store.get().triedCode ?? '');
  const ref = useRef<HTMLInputElement>(null);
  const code = codeFrom(raw);
  const toEnd = () => { const el = ref.current; if (el && document.activeElement === el) el.setSelectionRange(el.value.length, el.value.length); };
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = (c = code) => {
    if (c.length < CODE_LEN) { note('Room codes are four letters', 'info'); return; }
    lastJoined.current = c;
    const p = store.get().profile!;
    Sound.tap();
    net.join(p, c);
  };
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    const next = codeFrom(v);
    if (next.length > code.length) Sound.tap();
    setRaw(v);
    // four letters in: join straight away (once per code, so a "not found" doesn't loop)
    const composing = (e.nativeEvent as InputEvent).isComposing;
    if (next.length === CODE_LEN && next !== lastJoined.current && !composing) submit(next);
  };
  const letters = code.padEnd(CODE_LEN, ' ').split('');
  return (
    <div className="modal-back ia">
      <div className="paper modal">
        <h2>Join a table</h2>
        <div className="sub">Type the four letters on your friend’s luggage tag, or paste their invite link.</div>
        <label className="tiles-wrap">
          <div className="tiles" aria-hidden="true">
            {letters.map((ch, i) => <div key={i} className={`tile ${i === Math.min(code.length, CODE_LEN - 1) ? 'cur' : ''}`}>{ch.trim()}</div>)}
          </div>
          <input
            ref={ref} className="code-input" aria-label="Room code" value={raw}
            type="text" inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
            onChange={onChange} onFocus={toEnd} onClick={toEnd} onKeyUp={toEnd}
            onCompositionEnd={e => { const c = codeFrom(e.currentTarget.value); if (c.length === CODE_LEN && c !== lastJoined.current) submit(c); }}
            onKeyDown={e => { if (e.key === 'Enter') submit(); }}
          />
        </label>
        <div className="row">
          <button className="linkish" onClick={() => { store.set({ screen: 'landing' }); history.replaceState(null, '', '/'); }}>Back</button>
          {code && <button className="linkish" onClick={() => { setRaw(''); lastJoined.current = ''; ref.current?.focus(); }}>Clear</button>}
          <button className="btn" onClick={() => submit()} disabled={code.length < CODE_LEN}>Join</button>
        </div>
      </div>
    </div>
  );
}

/** A free server sleeps when nobody's playing and takes up to a minute to wake. Without this,
 *  tapping Host or Join on a cold server showed nothing at all, which looked broken (PRD S5). */
export function Waking() {
  const conn = useStore(s => s.conn);
  const screen = useStore(s => s.screen);
  const trying = screen !== 'table' && conn !== 'idle' && conn !== 'closed';
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    setSecs(0);
    if (!trying) return;
    const t0 = Date.now();
    const iv = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(iv);
  }, [trying]);
  if (!trying || secs < 3) return null;
  return (
    <div className="modal-back ia waking">
      <div className="paper modal" role="status" aria-live="polite">
        <h2>Waking up the table…</h2>
        <div className="sub">The server naps when nobody’s playing. It can take up to a minute to put the kettle on.</div>
        <div className="kettle" aria-hidden="true"><span /><span /><span /></div>
        <div className="row">
          <span className="waited">{secs}s</span>
          <button className="linkish" onClick={() => { net.leave(); store.set({ screen: 'landing' }); history.replaceState(null, '', '/'); }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
