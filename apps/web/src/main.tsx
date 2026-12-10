import { createRoot } from 'react-dom/client';
import { ANIMALS, type Animal, normalizeCode } from '@bridgeee/engine';
import './styles.css';
import { App } from './ui/App';
import { director, hooks } from './three/director';
import { store } from './lib/store';
import { loadProfile, saveProfile } from './lib/profile';
import { net } from './net/connection';
import { Sound } from './sound';
import { time } from './three/util';
import { applyQuality, loadQuality } from './three/quality';

async function boot() {
  try {
    await Promise.race([
      Promise.all(['800 98px Fraunces', '700 30px Caveat', '700 14px Figtree', '800 98px Figtree'].map(f => document.fonts.load(f))),
      new Promise(r => setTimeout(r, 3500)),
    ]);
  } catch { /* fonts are a nicety */ }

  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  director.init(canvas);
  applyQuality(loadQuality());
  hooks.onPlay = card => { Sound.tap(); net.send({ type: 'play', card }); };
  hooks.onIllegal = text => store.set({ illegalNote: { text, at: Date.now() } });

  const qs = new URLSearchParams(location.search);
  if (qs.has('fast')) time.base = 3;
  // automation / screenshots: ?name=Pip&animal=hedgehog creates a profile without the picker
  if (qs.get('name') && ANIMALS.includes(qs.get('animal') as Animal)) saveProfile(qs.get('name')!, qs.get('animal') as Animal);
  const profile = loadProfile();
  store.set({ profile });

  createRoot(document.getElementById('root')!).render(<App />);

  const m = location.pathname.match(/^\/r\/([A-Za-z]{4,6})\/?$/);
  if (m) {
    const code = normalizeCode(m[1]);
    if (profile) net.join(profile, code);
    else store.set({ pendingCode: code });
  } else if (qs.has('practice') && profile) {
    net.practice(profile);
  }

  setTimeout(() => document.getElementById('loading')?.classList.add('hide'), 200);
  (window as unknown as Record<string, unknown>).__bridgeee = { store, director, net };
}

boot();
