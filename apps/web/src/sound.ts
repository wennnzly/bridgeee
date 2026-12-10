/**
 * Synthesised stand-ins for the sound palette in DESIGN.md §11 (paper, wood, ceramic, soft chimes).
 * Starts after the first user gesture; mute persists.
 */
import type { Animal } from '@bridgeee/engine';

let ctx: AudioContext | null = null, master: GainNode | null = null, buf: AudioBuffer | null = null;
let muted = typeof localStorage !== 'undefined' && localStorage.getItem('bridgeee.muted') === '1';
const listeners = new Set<(m: boolean) => void>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  if (!AC) return;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
  buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function noise({ dur = 0.1, type = 'lowpass' as BiquadFilterType, freq = 1000, freqEnd = 0, q = 0.7, gain = 0.3, attack = 0.003, delay = 0 }) {
  if (!ctx || !master || !buf || muted) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur); f.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(1e-4, t + dur);
  src.connect(f).connect(g).connect(master); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone({ freq, freqEnd = 0, dur = 0.5, type = 'sine' as OscillatorType, gain = 0.15, delay = 0, attack = 0.005 }) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(1e-4, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

export const Sound = {
  init,
  get muted() { return muted; },
  setMuted(m: boolean) { muted = m; localStorage.setItem('bridgeee.muted', m ? '1' : '0'); listeners.forEach(l => l(m)); },
  toggle() { init(); Sound.setMuted(!muted); return muted; },
  subscribe(fn: (m: boolean) => void) { listeners.add(fn); return () => listeners.delete(fn); },
  thud() { noise({ dur: 0.09, freq: 650 * rand(0.95, 1.05), gain: 0.32 }); tone({ freq: 130, dur: 0.08, gain: 0.06 }); },
  slide() { noise({ dur: 0.1, type: 'bandpass', freq: 2600 * rand(0.95, 1.05), q: 0.9, gain: 0.09 }); },
  swish() { noise({ dur: 0.3, type: 'bandpass', freq: 600, freqEnd: 3000, q: 0.8, gain: 0.16 }); },
  fwip() { noise({ dur: 0.18, type: 'bandpass', freq: 1500, freqEnd: 4200, q: 1, gain: 0.13 }); },
  tap() { noise({ dur: 0.05, type: 'highpass', freq: 1800, gain: 0.1 }); },
  bidTap() { noise({ dur: 0.06, type: 'bandpass', freq: 3200, q: 1.4, gain: 0.14 }); tone({ freq: 900, dur: 0.04, gain: 0.02 }); },
  click() { noise({ dur: 0.03, type: 'highpass', freq: 3000, gain: 0.25 }); tone({ freq: 1800, dur: 0.03, type: 'square', gain: 0.02 }); },
  clink() { [2350, 3120, 4400].forEach((f, i) => tone({ freq: f * rand(0.98, 1.02), dur: 0.5 - i * 0.1, gain: 0.03, delay: i * 0.004 })); },
  riffle() { for (let i = 0; i < 26; i++) noise({ dur: 0.025, type: 'bandpass', freq: rand(2500, 4200), q: 2, gain: 0.07, delay: i * 0.022 + Math.random() * 0.006 }); },
  chime() { ([[784, 0], [1047, 0.13]] as const).forEach(([f, d]) => { tone({ freq: f, dur: 0.9, gain: 0.09, delay: d }); tone({ freq: f * 4, dur: 0.18, gain: 0.015, delay: d }); }); },
  chord() { [196, 246.9, 293.7, 392, 587.3].forEach((f, i) => tone({ freq: f, dur: 2.6, type: 'triangle', gain: 0.045, delay: i * 0.035, attack: 0.02 })); },
  reveal() { [261.6, 329.6, 392, 523.3, 659.3].forEach((f, i) => tone({ freq: f, dur: 1.8, type: 'triangle', gain: 0.05, delay: i * 0.07, attack: 0.01 })); },
  flourish() { [523.3, 659.3, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.7, type: 'triangle', gain: 0.06, delay: i * 0.09 })); },
  sigh() { tone({ freq: 420, freqEnd: 210, dur: 0.6, type: 'triangle', gain: 0.05 }); noise({ dur: 0.5, type: 'bandpass', freq: 900, freqEnd: 400, q: 0.6, gain: 0.05 }); },
  pageTurn() { noise({ dur: 0.22, type: 'bandpass', freq: 1200, freqEnd: 3400, q: 0.7, gain: 0.08 }); },
  voice(a: Animal) {
    const v: Record<Animal, () => void> = {
      owl: () => { tone({ freq: 520, freqEnd: 440, dur: 0.22, gain: 0.07 }); tone({ freq: 470, freqEnd: 400, dur: 0.3, gain: 0.07, delay: 0.26 }); },
      fox: () => tone({ freq: 880, freqEnd: 1300, dur: 0.14, type: 'triangle', gain: 0.05 }),
      badger: () => { noise({ dur: 0.12, type: 'bandpass', freq: 380, q: 2, gain: 0.12 }); noise({ dur: 0.12, type: 'bandpass', freq: 340, q: 2, gain: 0.1, delay: 0.14 }); },
      hedgehog: () => { for (let i = 0; i < 3; i++) tone({ freq: 1500 + i * 120, dur: 0.05, type: 'triangle', gain: 0.04, delay: i * 0.07 }); },
      rabbit: () => tone({ freq: 1200, freqEnd: 1700, dur: 0.1, gain: 0.05 }),
      tortoise: () => tone({ freq: 220, freqEnd: 180, dur: 0.5, type: 'triangle', gain: 0.06 }),
      mole: () => { tone({ freq: 700, freqEnd: 900, dur: 0.08, gain: 0.05 }); tone({ freq: 760, freqEnd: 980, dur: 0.08, gain: 0.05, delay: 0.1 }); },
      otter: () => { for (let i = 0; i < 4; i++) tone({ freq: 1100 + Math.sin(i) * 200, dur: 0.06, type: 'triangle', gain: 0.04, delay: i * 0.06 }); },
    };
    v[a]?.();
  },
};
