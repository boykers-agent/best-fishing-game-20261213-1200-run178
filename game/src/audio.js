// Lantern Tide sound: tiny WebAudio synth — plops, nibbles, reel clicks,
// a catch arpeggio, and a soft wave wash. No audio files, no network.

let ctx = null;
let muted = false;

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function ac() {
  if (muted) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    startWaves();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.05);
}

function noise(dur, vol, freq, delay = 0, q = 0.8) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

function startWaves() {
  const c = ctx; if (!c) return;
  const len = c.sampleRate * 3;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; d[i] = last * 3.2; }
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
  const g = c.createGain(); g.gain.value = 0.035;
  const lfo = c.createOscillator(); lfo.frequency.value = 0.09;
  const lfoG = c.createGain(); lfoG.gain.value = 0.02;
  lfo.connect(lfoG).connect(g.gain);
  src.connect(f).connect(g).connect(c.destination);
  src.start(); lfo.start();
}

export const sfx = {
  cast() { noise(0.35, 0.12, 1400, 0, 2.2); tone(620, 0.3, 'sine', 0.05, 240); },
  plop(big = false) { tone(big ? 210 : 330, 0.16, 'sine', 0.2, 70); noise(0.14, 0.1, 700); },
  nibble() { tone(880, 0.07, 'triangle', 0.1); },
  bite() { tone(1180, 0.1, 'square', 0.09); tone(1180, 0.12, 'square', 0.09, null, 0.13); noise(0.25, 0.16, 900); },
  perfect() { [880, 1174, 1568].forEach((f, i) => tone(f, 0.16, 'triangle', 0.14, null, i * 0.07)); },
  reel() { noise(0.03, 0.05, 2600, 0, 4); },
  surge() { tone(180, 0.4, 'sawtooth', 0.07, 90); noise(0.4, 0.1, 500); },
  splash() { noise(0.3, 0.18, 800); tone(300, 0.2, 'sine', 0.1, 90); },
  catchFish(rarity = 0) {
    const base = [523, 659, 784, 1046, 1318];
    const n = 3 + Math.min(2, rarity);
    for (let i = 0; i < n; i++) tone(base[i], 0.24, 'triangle', 0.15, null, i * 0.09);
    noise(0.35, 0.12, 1000, 0);
  },
  snap() { noise(0.08, 0.25, 3200, 0, 1); tone(1400, 0.25, 'sawtooth', 0.08, 200); },
  escape() { tone(520, 0.35, 'sine', 0.12, 180); noise(0.3, 0.1, 650); },
  coin() { tone(1568, 0.1, 'square', 0.06); tone(2093, 0.18, 'square', 0.06, null, 0.08); },
  quest() { [659, 880, 1108, 1318].forEach((f, i) => tone(f, 0.2, 'triangle', 0.13, null, i * 0.08)); },
  click() { tone(740, 0.05, 'triangle', 0.07); },
  dayEnd() { [784, 659, 523, 392].forEach((f, i) => tone(f, 0.4, 'sine', 0.12, null, i * 0.22)); },
};
