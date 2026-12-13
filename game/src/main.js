// Lantern Tide — a complete lagoon fishing day in the browser.
// Cast with a charged power meter, pick bait and depth, read the bobber's
// nibbles, strike on the plunge, then fight the fish on line tension:
// reel hard in the green zone, ease off when it surges or the line snaps.
// Sell the creel, upgrade tackle, finish quests, fill the species guide,
// and fish from dawn to dusk through changing weather. Keyboard + mouse,
// WebAudio synth, seeded runs (?seed=42), screenshot presets (?shot=fight)
// and a self-playing bot (?bot=42) used for balance testing.

import { SPECIES, BAITS, TACKLE, QUESTS, WEATHERS, DEPTHS, RARITY } from './data.js';
import { sfx, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const seedParam = parseInt(params.get('bot') || params.get('seed') || '7', 10);
const rng = mulberry32(Number.isFinite(seedParam) ? seedParam * 2654435761 : 7);
const rand = (a, b) => a + rng() * (b - a);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

// ---------------------------------------------------------------- state
const S = {
  phase: 'idle', // idle | charging | casting | waiting | bite | fight | caught | dayend
  t: 0, phaseT: 0, frozen: false, bot: params.has('bot'),
  day: 1, clock: 360, weather: WEATHERS[0], weatherT: 0,
  coins: 40, xp: 0, level: 1, streak: 0,
  bait: 'worm', depth: 1,
  baitStock: { worm: 8, crumb: 4, dough: 2, shrimp: 0, spinner: 1, minnowbait: 0 },
  tackle: { rod: 0, reel: 0, line: 0 },
  creel: [], log: [], records: {}, // speciesId -> {count, best}
  stats: { casts: 0, caught: 0, escaped: 0, snapped: 0, perfects: 0, rare: 0, earned: 0, heaviest: 0 },
  questsDone: new Set(),
  power: 0, powerDir: 1, castX: 0, castDistM: 0, lureX: 0, lureY: 0,
  castAnim: null, target: null, biteAt: 0, nibbleAt: [], biteT: 0, strikeQuality: '',
  fight: null, lastCatch: null, tab: 'log', holding: false,
  banner: '', bannerKind: '', bannerT: 0, botDone: false, botWait: 0,
  particles: [], ripples: [], ambient: [], clouds: [], birds: [],
};

for (let i = 0; i < 11; i++) {
  const sp = pick(SPECIES);
  S.ambient.push({ sp, x: rand(0.18, 0.98), depth: pick(sp.depth), dir: rng() < 0.5 ? 1 : -1, speed: rand(0.008, 0.03), phase: rand(0, 6.28), size: rand(0.7, 1.5) });
}
for (let i = 0; i < 7; i++) S.clouds.push({ x: rng(), y: rand(0.04, 0.3), s: rand(0.6, 1.5), v: rand(0.002, 0.006) });
for (let i = 0; i < 5; i++) S.birds.push({ x: rng(), y: rand(0.08, 0.26), v: rand(0.01, 0.02), phase: rand(0, 6.28) });

const clockStr = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const baitDef = () => BAITS.find((b) => b.id === S.bait);
const rodDef = () => TACKLE.rod[S.tackle.rod];
const reelDef = () => TACKLE.reel[S.tackle.reel];
const lineDef = () => TACKLE.line[S.tackle.line];

function banner(text, kind = '', secs = 2.2) {
  S.banner = text; S.bannerKind = kind; S.bannerT = secs;
  const el = $('banner');
  el.textContent = text;
  el.className = kind || '';
  el.classList.remove('hidden');
  $('status').textContent = text;
}
function hideBanner() { $('banner').classList.add('hidden'); S.banner = ''; }

// ---------------------------------------------------------------- fishing logic
function chooseFish() {
  const hour = S.clock;
  const pool = [];
  for (const sp of SPECIES) {
    if (hour < sp.hours[0] - 30 || hour > sp.hours[1] + 30) continue;
    const depthFit = sp.depth.includes(S.depth) ? 1 : (sp.depth.some((d) => Math.abs(d - S.depth) === 1) ? 0.22 : 0.03);
    let w = [62, 27, 10, 2.6][sp.rarity] * depthFit;
    if (sp.baits.includes(S.bait)) w *= 3.2;
    if (S.weather.id === 'rain' && sp.depth.includes(2)) w *= 1.5;
    if (S.weather.id === 'cloudy' && sp.depth.includes(0)) w *= 1.4;
    if (hour > 1020 && sp.rarity >= 2) w *= 1.8; // dusk magic
    if (S.castDistM > 20 && sp.rarity >= 1) w *= 1.35; // far water, bigger fish
    pool.push({ sp, w });
  }
  let total = pool.reduce((s, p) => s + p.w, 0);
  let roll = rng() * total;
  for (const p of pool) { roll -= p.w; if (roll <= 0) return p.sp; }
  return pool[pool.length - 1].sp;
}

function startCharge() {
  if (S.phase !== 'idle') return;
  if (S.baitStock[S.bait] <= 0) { banner(`No ${baitDef().name} left — buy more in the Shop!`, 'danger'); return; }
  S.phase = 'charging'; S.phaseT = 0; S.power = 0; S.powerDir = 1;
  $('power-wrap').classList.remove('hidden');
  updateActionBtn();
}

function releaseCast() {
  if (S.phase !== 'charging') return;
  $('power-wrap').classList.add('hidden');
  const sweet = S.power >= 66 && S.power <= 84;
  S.castDistM = (6 + (S.power / 100) * 22) * rodDef().cast;
  S.phase = 'casting'; S.phaseT = 0;
  S.castAnim = { t: 0, dur: 0.85, sweet };
  S.stats.casts++;
  if (S.bait !== 'spinner') S.baitStock[S.bait]--;
  sfx.cast();
  updateActionBtn(); renderBaitRow();
}

function landCast(geom) {
  const sp = chooseFish();
  S.target = sp;
  const pref = sp.baits.includes(S.bait) ? 0.62 : 1.25;
  S.biteAt = rand(2.6, 6.5) * pref / S.weather.bite;
  if (!sp.baits.includes(S.bait) && rng() < 0.3) S.biteAt = 999; // wrong bait: it may never commit
  S.nibbleAt = [S.biteAt * rand(0.35, 0.5), S.biteAt * rand(0.65, 0.85)];
  S.phase = 'waiting'; S.phaseT = 0;
  S.lureX = geom.castX; S.lureY = geom.depthY(S.depth);
  splash(geom.castX, geom.waterY, 16);
  ripple(geom.castX, geom.waterY);
  sfx.plop(S.castDistM > 20);
  banner(S.castAnim.sweet ? '🎯 Sweet-spot cast! Watch the bobber…' : 'Cast away — watch the bobber…', S.castAnim.sweet ? 'good' : '', 1.8);
  advanceClock(5);
  updateActionBtn();
}

function strike() {
  if (S.phase === 'waiting') {
    // struck at a nibble: scares most fish, occasionally hooks early
    if (rng() < 0.18) { hookFish('early'); banner('Snatched it on the nibble!', 'good'); }
    else { scareOff('Too soon — the fish bolted!'); }
  } else if (S.phase === 'bite') {
    const quality = S.biteT <= 0.38 ? 'perfect' : 'good';
    hookFish(quality);
  }
}

function hookFish(quality) {
  const sp = S.target;
  S.strikeQuality = quality;
  const kgRoll = Math.pow(rng(), 1.6);
  const sizeBonus = quality === 'perfect' ? 0.18 : 0;
  const kg = lerp(sp.kg[0], sp.kg[1], clamp(kgRoll + sizeBonus, 0, 1));
  S.phase = 'fight'; S.phaseT = 0;
  S.fight = {
    sp, kg, dist: Math.max(7, S.castDistM * 0.85), tension: 34,
    stamina: sp.fight * (0.75 + kg / sp.kg[1] * 0.7), staminaMax: 0,
    surgeState: 'calm', surgeT: rand(2.2, 4.2), snapT: 0, slackT: 0, reelClickT: 0, leapT: 0,
  };
  S.fight.staminaMax = S.fight.stamina;
  $('tension-wrap').classList.remove('hidden');
  if (quality === 'perfect') { S.stats.perfects++; S.streak++; sfx.perfect(); banner('⭐ PERFECT STRIKE! Fish on!', 'good', 1.6); }
  else { sfx.bite(); banner('🐟 Fish on! Reel with SPACE — ease off on surges!', '', 1.8); }
  splash(S.lureX, currentGeom().waterY, 22);
  updateActionBtn();
}

function scareOff(msg) {
  S.phase = 'idle'; S.phaseT = 0; S.target = null; S.streak = 0;
  banner(msg, 'danger', 2); sfx.escape(); updateActionBtn(); renderTop();
}

function landFish() {
  const f = S.fight, sp = f.sp;
  const value = Math.max(1, Math.round(sp.value * (0.34 + f.kg / ((sp.kg[0] + sp.kg[1]) / 2) * 0.44) * (1 + Math.min(S.streak, 5) * 0.06)));
  const isNew = !S.records[sp.id];
  const rec = S.records[sp.id] || { count: 0, best: 0 };
  rec.count++; rec.best = Math.max(rec.best, f.kg); S.records[sp.id] = rec;
  const entry = { sp, kg: f.kg, value, when: clockStr(S.clock), quality: S.strikeQuality };
  S.creel.push(entry); S.log.unshift(entry);
  S.stats.caught++; if (sp.rarity >= 2) S.stats.rare++;
  S.stats.heaviest = Math.max(S.stats.heaviest, f.kg);
  gainXp(6 + sp.rarity * 7 + Math.round(f.kg * 2));
  S.lastCatch = { ...entry, isNew };
  S.phase = 'caught'; S.phaseT = 0; S.fight = null;
  $('tension-wrap').classList.add('hidden');
  showCatchCard();
  splash(currentGeom().dockX + 120, currentGeom().waterY, 30);
  sfx.catchFish(sp.rarity);
  advanceClock(4);
  checkQuests();
  updateActionBtn(); renderTop(); renderTab();
}

function loseFish(kind) {
  $('tension-wrap').classList.add('hidden');
  S.fight = null; S.phase = 'idle'; S.phaseT = 0; S.streak = 0;
  if (kind === 'snap') { S.stats.snapped++; banner('💥 The line snapped! Ease off during surges.', 'danger', 2.6); sfx.snap(); }
  else { S.stats.escaped++; banner('🌀 It shook the hook — too much slack.', 'danger', 2.6); sfx.escape(); }
  updateActionBtn(); renderTop();
}

function gainXp(n) {
  S.xp += n;
  const need = S.level * 60;
  if (S.xp >= need) { S.xp -= need; S.level++; banner(`🎉 Level ${S.level}! The lagoon respects you.`, 'good', 2.4); sfx.quest(); }
}

function questProgress(q) {
  const m = q.metric;
  if (m === 'caught') return S.stats.caught;
  if (m === 'species') return Object.keys(S.records).length;
  if (m === 'heaviest') return S.stats.heaviest;
  if (m === 'perfects') return S.stats.perfects;
  if (m === 'rare') return S.stats.rare;
  if (m === 'earned') return S.stats.earned;
  return 0;
}
function checkQuests() {
  for (const q of QUESTS) {
    if (!S.questsDone.has(q.id) && questProgress(q) >= q.goal) {
      S.questsDone.add(q.id); S.coins += q.reward;
      banner(`🎯 Quest done: ${q.name} (+${q.reward} coins)`, 'good', 2.8);
      sfx.quest();
    }
  }
}

function advanceClock(min) {
  S.clock += min;
  if (S.clock >= 1200 && S.phase !== 'dayend') endDay();
}
function endDay() {
  S.phase = 'dayend'; S.clock = 1200;
  $('tension-wrap').classList.add('hidden'); $('power-wrap').classList.add('hidden');
  sfx.dayEnd();
  const kg = S.creel.reduce((s, e) => s + e.kg, 0);
  const val = S.creel.reduce((s, e) => s + e.value, 0);
  showOverlay(`<h2>🌅 Dusk on Lantern Tide — Day ${S.day} done</h2>
    <table>
      <tr><td>Fish in the creel</td><td>${S.creel.length} (${kg.toFixed(1)} kg, worth ${val} coins)</td></tr>
      <tr><td>Caught all-time</td><td>${S.stats.caught} · escaped ${S.stats.escaped} · snapped ${S.stats.snapped}</td></tr>
      <tr><td>Species discovered</td><td>${Object.keys(S.records).length} / ${SPECIES.length}</td></tr>
      <tr><td>Heaviest fish</td><td>${S.stats.heaviest.toFixed(2)} kg</td></tr>
      <tr><td>Coins</td><td>◉ ${S.coins}</td></tr>
    </table>
    <p>Sell the creel in the Shop, restock bait, and come back at dawn — the Golden Lantern Koi only shows at dusk.</p>
    <button class="big-btn" id="next-day">☀ Start Day ${S.day + 1}</button>`);
  const btn = $('next-day');
  if (btn) btn.onclick = () => { hideOverlay(); S.day++; S.clock = 360; S.phase = 'idle'; S.weather = pick(WEATHERS); banner(`☀ Day ${S.day} — ${S.weather.label}, ${S.weather.note}`, '', 2.6); renderTop(); updateActionBtn(); };
  updateActionBtn(); renderTop();
}

// ---------------------------------------------------------------- particles
function splash(x, y, n) {
  for (let i = 0; i < n; i++) S.particles.push({ x: x + rand(-14, 14), y, vx: rand(-70, 70), vy: rand(-190, -40), life: rand(0.35, 0.8), t: 0, r: rand(1.6, 3.6) });
}
function ripple(x, y) { S.ripples.push({ x, y, t: 0, max: rand(46, 78) }); }

// ---------------------------------------------------------------- geometry
const canvas = $('pond');
const ctx = canvas.getContext('2d');
function currentGeom() {
  const W = canvas.width, H = canvas.height;
  const waterY = Math.round(H * 0.44);
  return {
    W, H, waterY, dockX: 150,
    anglerX: 108, anglerY: waterY - 8,
    rodTip: { x: 196, y: waterY - 128 },
    depthY: (d) => [waterY + 16, waterY + (H - waterY) * 0.38, waterY + (H - waterY) * 0.68, H - 44][d],
    castXFor: (power) => lerp(300, W - 64, power / 100),
    fishXFor: (dist) => lerp(268, W - 58, clamp(dist / 30, 0, 1)),
  };
}
function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  canvas.width = Math.max(640, Math.round(r.width));
  canvas.height = Math.max(400, Math.round(r.height));
}
window.addEventListener('resize', resize);

// ---------------------------------------------------------------- update
function update(dt) {
  S.t += dt; S.phaseT += dt;
  if (S.bannerT > 0) { S.bannerT -= dt; if (S.bannerT <= 0 && !S.frozen) hideBanner(); }
  // clock + weather drift (not while a fish is on: time slows in a fight)
  if (!['dayend', 'caught'].includes(S.phase)) {
    S.clock += dt * (S.phase === 'fight' ? 0.25 : 0.55);
    if (S.clock >= 1200) { endDay(); return; }
    S.weatherT += dt;
    if (S.weatherT > 95) { S.weatherT = 0; S.weather = pick(WEATHERS); banner(`${S.weather.label} — ${S.weather.note}`, '', 2.2); renderTop(); }
  }
  for (const c of S.clouds) { c.x += c.v * dt * (S.weather.id === 'windy' ? 3 : 1); if (c.x > 1.15) c.x = -0.15; }
  for (const b of S.birds) { b.x += b.v * dt; if (b.x > 1.05) { b.x = -0.05; b.y = rand(0.06, 0.26); } }
  for (const f of S.ambient) {
    f.x += f.dir * f.speed * dt;
    if (f.x > 1.02) f.dir = -1; if (f.x < 0.16) f.dir = 1;
  }
  S.particles = S.particles.filter((p) => (p.t += dt) < p.life);
  for (const p of S.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; }
  S.ripples = S.ripples.filter((r) => (r.t += dt) < 1.6);

  const g = currentGeom();
  if (S.phase === 'charging') {
    S.power += S.powerDir * dt * 95;
    if (S.power >= 100) { S.power = 100; S.powerDir = -1; }
    if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
    $('power-fill').style.width = S.power + '%';
  } else if (S.phase === 'casting') {
    S.castAnim.t += dt;
    if (S.castAnim.t >= S.castAnim.dur) { S.castX = g.castXFor(clamp((S.castDistM / rodDef().cast - 6) / 22 * 100, 0, 100)); landCast(g); }
  } else if (S.phase === 'waiting') {
    const t = S.phaseT;
    while (S.nibbleAt.length && t >= S.nibbleAt[0]) {
      S.nibbleAt.shift(); ripple(S.lureX, g.waterY); sfx.nibble();
      banner('…nibble… wait for the plunge', '', 0.9);
    }
    if (t >= S.biteAt) {
      S.phase = 'bite'; S.biteT = 0;
      splash(S.lureX, g.waterY, 14); ripple(S.lureX, g.waterY);
      sfx.bite(); banner('❗ BITE — STRIKE NOW! (SPACE)', 'danger', 1.1);
      updateActionBtn();
    } else if (t > 13) scareOff('It lost interest and drifted away.');
  } else if (S.phase === 'bite') {
    S.biteT += dt;
    if (S.biteT > 1.05) scareOff('Too late — it spat the hook!');
  } else if (S.phase === 'fight') {
    updateFight(dt, g);
  }
  if (S.bot && !S.botDone) botTick(dt);
}

function updateFight(dt, g) {
  const f = S.fight, sp = f.sp;
  // surge cycle: calm -> telegraph (shaking, banner) -> surge -> calm
  f.surgeT -= dt;
  if (f.surgeState === 'calm' && f.surgeT <= 0) {
    f.surgeState = 'telegraph'; f.surgeT = 0.85;
    banner('⚠ It is gathering itself — SURGE coming, ease off!', 'danger', 1.1);
  } else if (f.surgeState === 'telegraph' && f.surgeT <= 0) {
    f.surgeState = 'surge'; f.surgeT = rand(1.3, 2.1); f.leapT = 0.9; f.tension += 15 * sp.surge; // the lunge itself loads the line
    sfx.surge(); splash(g.fishXFor(f.dist), g.waterY, 18);
  } else if (f.surgeState === 'surge' && f.surgeT <= 0) {
    f.surgeState = 'calm'; f.surgeT = rand(2.6, 4.6) / (0.6 + sp.surge);
  }
  if (f.leapT > 0) f.leapT -= dt;
  const tired = f.stamina <= 0;
  const pull = (f.surgeState === 'surge' ? 70 * sp.surge + 22 : 11 + 17 * sp.fight) * (tired ? 0.42 : 1) / lineDef().strength;
  if (S.holding) {
    f.tension += (pull + 15) * dt;
    const gain = reelDef().speed * (tired ? 3.4 : 2.15) * clamp(1.25 - f.tension / 130, 0.25, 1.2);
    f.dist -= gain * dt;
    f.reelClickT -= dt;
    if (f.reelClickT <= 0) { f.reelClickT = 0.09; sfx.reel(); }
    if (f.tension >= 32 && f.tension <= 84) f.stamina -= dt * (0.16 + f.tension / 420);
  } else {
    f.tension -= 44 * dt;
    if (f.surgeState === 'surge') f.dist += (2.1 + 2.6 * sp.surge) * (tired ? 0.4 : 1) * dt;
    else f.dist += 0.35 * dt;
    if (f.tension > 45) f.stamina -= dt * 0.05;
  }
  f.tension = clamp(f.tension, 0, 108);
  f.dist = clamp(f.dist, 0, 34);
  if (f.tension > 93) { f.snapT += dt; if (f.snapT > 0.35) return loseFish('snap'); }
  else f.snapT = Math.max(0, f.snapT - dt * 2);
  if (f.tension < 7 && S.phaseT > 2) { f.slackT += dt; if (f.slackT > 2.4) return loseFish('slack'); }
  else f.slackT = Math.max(0, f.slackT - dt * 2);
  // HUD
  $('tension-fill').style.width = clamp(f.tension, 0, 100) + '%';
  $('tension-needle').style.left = clamp(f.tension, 0, 100) + '%';
  const stam = clamp(f.stamina / f.staminaMax, 0, 1);
  const bars = '▓'.repeat(Math.round(stam * 10)) + '░'.repeat(10 - Math.round(stam * 10));
  $('fight-line').textContent = `${f.kg.toFixed(2)} kg · ${f.dist.toFixed(1)} m out · stamina ${bars}${tired ? ' · TIRED — reel it in!' : ''}${f.surgeState === 'surge' ? ' · 💨 SURGING' : ''}`;
  if (f.dist <= 2.1) landFish();
}

// ---------------------------------------------------------------- bot (balance testing)
function botTick(dt) {
  S.botWait -= dt;
  if (S.stats.casts >= 70 || S.phase === 'dayend') return finishBot();
  if (S.baitStock[S.bait] <= 0) {
    const any = BAITS.find((b) => S.baitStock[b.id] > 0);
    if (any) { S.bait = any.id; renderBaitRow(); }
    else if (S.creel.length) { sellCreel(); }
    else if (S.coins >= 2) { buyBait('worm'); }
    else return finishBot();
  }
  if (S.creel.length >= 9) sellCreel();
  switch (S.phase) {
    case 'idle':
      S.depth = Math.floor(rand(0, 4));
      if (rng() < 0.5) { const pref = BAITS.filter((b) => S.baitStock[b.id] > 0); if (pref.length) S.bait = pick(pref).id; }
      startCharge(); S.botTarget = rand(58, 90); renderBaitRow(); renderDepth();
      break;
    case 'charging':
      if (S.power >= (S.botTarget || 75) && S.powerDir > 0) releaseCast();
      break;
    case 'bite':
      if (S.biteT > 0.3) strike();
      break;
    case 'fight': {
      const f = S.fight;
      S.holding = !(f.tension > 82 || (f.surgeState === 'surge' && f.tension > 58));
      break;
    }
    case 'caught':
      if (S.phaseT > 0.3) dismissCatch();
      break;
    default: break;
  }
}
function finishBot() {
  if (S.botDone) return;
  S.botDone = true;
  const r = `BOT seed=${seedParam} casts=${S.stats.casts} caught=${S.stats.caught} escaped=${S.stats.escaped} snapped=${S.stats.snapped} perfects=${S.stats.perfects} rare=${S.stats.rare} species=${Object.keys(S.records).length} heaviest=${S.stats.heaviest.toFixed(2)} coins=${S.coins} creel=${S.creel.length} clock=${clockStr(S.clock)}`;
  document.title = r;
  $('status').textContent = r;
  console.log(r);
}

// ---------------------------------------------------------------- rendering
function skyPalette(clock) {
  const stops = [
    [360, ['#ffd9a0', '#ffb59d', '#7fd4e8']],
    [540, ['#bfeaff', '#e8fbff', '#63c7e0']],
    [780, ['#8fdcff', '#e6fbff', '#4db8d9']],
    [1020, ['#a8e2f2', '#ffe9bd', '#45a8c9']],
    [1140, ['#ffb59d', '#ff8a7a', '#2e7fa8']],
    [1200, ['#5a6bb0', '#c97a8a', '#1d5a7d']],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i], [t1, c1] = stops[i + 1];
    if (clock >= t0 && clock <= t1) {
      const k = (clock - t0) / (t1 - t0);
      return c0.map((c, j) => mixColor(c, c1[j], k));
    }
  }
  return stops[stops.length - 1][1];
}
function mixColor(a, b, k) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], k))).join(',')})`;
}

function drawFish(x, y, len, sp, dir, wag, alpha = 1, rot = 0) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(dir, 1);
  ctx.globalAlpha = alpha;
  const h = len * 0.34;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.lineTo(-len * 0.68, -h * 0.75 + Math.sin(wag) * len * 0.08);
  ctx.lineTo(-len * 0.62, 0);
  ctx.lineTo(-len * 0.68, h * 0.75 + Math.sin(wag) * len * 0.08);
  ctx.closePath(); ctx.fill();
  // body
  const grad = ctx.createLinearGradient(0, -h, 0, h);
  grad.addColorStop(0, sp.color); grad.addColorStop(0.55, sp.color); grad.addColorStop(1, sp.belly);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-len * 0.48, 0);
  ctx.quadraticCurveTo(-len * 0.1, -h, len * 0.34, -h * 0.42);
  ctx.quadraticCurveTo(len * 0.55, 0, len * 0.34, h * 0.42);
  ctx.quadraticCurveTo(-len * 0.1, h, -len * 0.48, 0);
  ctx.fill();
  // dorsal + pectoral fins
  ctx.fillStyle = sp.fin;
  ctx.beginPath(); ctx.moveTo(-len * 0.12, -h * 0.72); ctx.quadraticCurveTo(len * 0.08, -h * 1.35, len * 0.24, -h * 0.55); ctx.quadraticCurveTo(len * 0.02, -h * 0.5, -len * 0.12, -h * 0.72); ctx.fill();
  ctx.beginPath(); ctx.moveTo(len * 0.08, h * 0.3); ctx.quadraticCurveTo(-len * 0.08, h * 1.05, -len * 0.2, h * 0.95); ctx.quadraticCurveTo(-len * 0.02, h * 0.45, len * 0.08, h * 0.3); ctx.fill();
  // stripes + gill + eye
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1.4, len * 0.035);
  for (const sx of [-0.22, -0.02, 0.18]) {
    ctx.beginPath(); ctx.moveTo(len * sx, -h * 0.72); ctx.quadraticCurveTo(len * (sx + 0.07), 0, len * sx, h * 0.72); ctx.stroke();
  }
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(len * 0.36, -h * 0.18, len * 0.075, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#12303a'; ctx.beginPath(); ctx.arc(len * 0.38, -h * 0.18, len * 0.04, 0, 6.29); ctx.fill();
  ctx.restore();
}

function render() {
  const g = currentGeom(), { W, H, waterY } = g;
  const [skyTop, skyBot, waterCol] = skyPalette(S.clock);
  // sky
  let grad = ctx.createLinearGradient(0, 0, 0, waterY);
  grad.addColorStop(0, skyTop); grad.addColorStop(1, skyBot);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, waterY);
  // sun on its arc
  const dayK = clamp((S.clock - 360) / 840, 0, 1);
  const sunX = lerp(W * 0.16, W * 0.9, dayK), sunY = waterY - 26 - Math.sin(dayK * Math.PI) * (waterY - 90);
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
  sunGlow.addColorStop(0, 'rgba(255,240,180,.95)'); sunGlow.addColorStop(0.35, 'rgba(255,214,110,.55)'); sunGlow.addColorStop(1, 'rgba(255,214,110,0)');
  ctx.fillStyle = sunGlow; ctx.beginPath(); ctx.arc(sunX, sunY, 90, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(sunX, sunY, 25, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(sunX, sunY, 20, 0, 6.29); ctx.fill();
  // clouds
  ctx.fillStyle = S.weather.id === 'rain' ? 'rgba(120,140,160,.85)' : 'rgba(255,255,255,.92)';
  for (const c of S.clouds) {
    const cx = c.x * W, cy = c.y * waterY, s = c.s;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52 * s, 17 * s, 0, 0, 6.29);
    ctx.ellipse(cx - 34 * s, cy + 5 * s, 34 * s, 13 * s, 0, 0, 6.29);
    ctx.ellipse(cx + 36 * s, cy + 5 * s, 38 * s, 14 * s, 0, 0, 6.29);
    ctx.fill();
  }
  // birds
  ctx.strokeStyle = 'rgba(20,70,90,.75)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  for (const b of S.birds) {
    const bx = b.x * W, by = b.y * waterY, flap = Math.sin(S.t * 7 + b.phase) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by + flap); ctx.quadraticCurveTo(bx - 4, by - 4, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 4, bx + 11, by + flap);
    ctx.stroke();
  }
  // far islands + lighthouse
  ctx.fillStyle = 'rgba(46,125,110,.55)';
  ctx.beginPath(); ctx.ellipse(W * 0.62, waterY + 2, W * 0.17, 30, 0, Math.PI, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(38,105,95,.7)';
  ctx.beginPath(); ctx.ellipse(W * 0.93, waterY + 2, W * 0.11, 42, 0, Math.PI, 6.29); ctx.fill();
  const lhX = W * 0.93, lhY = waterY - 40;
  ctx.fillStyle = '#fff8e2'; ctx.fillRect(lhX - 9, lhY - 52, 18, 54);
  ctx.fillStyle = '#e4572e'; ctx.fillRect(lhX - 9, lhY - 40, 18, 11); ctx.fillRect(lhX - 9, lhY - 18, 18, 11);
  ctx.fillStyle = '#37474f'; ctx.beginPath(); ctx.moveTo(lhX - 12, lhY - 52); ctx.lineTo(lhX, lhY - 68); ctx.lineTo(lhX + 12, lhY - 52); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe082'; ctx.fillRect(lhX - 6, lhY - 62, 12, 9);
  if (S.clock > 1050) { // dusk beam
    const beam = ctx.createLinearGradient(lhX, lhY - 58, lhX - 300, lhY - 20);
    beam.addColorStop(0, 'rgba(255,236,160,.5)'); beam.addColorStop(1, 'rgba(255,236,160,0)');
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.moveTo(lhX - 6, lhY - 62); ctx.lineTo(lhX - 310, lhY - 66 + Math.sin(S.t * 0.7) * 26); ctx.lineTo(lhX - 310, lhY + 6 + Math.sin(S.t * 0.7) * 26); ctx.lineTo(lhX - 6, lhY - 52); ctx.closePath(); ctx.fill();
  }
  // underwater
  grad = ctx.createLinearGradient(0, waterY, 0, H);
  grad.addColorStop(0, waterCol); grad.addColorStop(0.55, '#1b7f9e'); grad.addColorStop(1, '#0a4a63');
  ctx.fillStyle = grad; ctx.fillRect(0, waterY, W, H - waterY);
  // light rays
  ctx.fillStyle = 'rgba(255,255,220,.10)';
  for (let i = 0; i < 5; i++) {
    const rx = W * (0.3 + i * 0.16) + Math.sin(S.t * 0.4 + i) * 12;
    ctx.beginPath(); ctx.moveTo(rx, waterY); ctx.lineTo(rx + 34, waterY); ctx.lineTo(rx + 92, H); ctx.lineTo(rx + 30, H); ctx.closePath(); ctx.fill();
  }
  // depth zone guides + labels
  ctx.font = '700 11.5px Trebuchet MS, sans-serif'; ctx.textAlign = 'right';
  for (let d = 0; d < 4; d++) {
    const y = g.depthY(d);
    ctx.strokeStyle = d === S.depth ? 'rgba(255,209,102,.75)' : 'rgba(255,255,255,.16)';
    ctx.setLineDash([7, 7]); ctx.lineWidth = d === S.depth ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(190, y); ctx.lineTo(W - 10, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = d === S.depth ? '#ffd166' : 'rgba(255,255,255,.55)';
    ctx.fillText(DEPTHS[d].toUpperCase() + (d === S.depth ? ' ◀ your lure' : ''), W - 14, y - 6);
  }
  // lagoon floor: sand, rocks, coral, seaweed
  ctx.fillStyle = '#e8cf96';
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, H - 16 - Math.sin(x * 0.012 + 2) * 9);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  const floraRng = mulberry32(99);
  for (let i = 0; i < 26; i++) {
    const fx = 190 + floraRng() * (W - 210), fh = 26 + floraRng() * 52;
    ctx.strokeStyle = i % 3 ? 'rgba(38,166,120,.85)' : 'rgba(255,122,89,.9)';
    ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(fx, H - 14);
    ctx.quadraticCurveTo(fx + Math.sin(S.t * 1.3 + i * 1.7) * 9, H - 14 - fh * 0.6, fx + Math.sin(S.t * 1.3 + i * 1.7 + 0.6) * 13, H - 14 - fh);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(90,110,120,.8)';
  for (let i = 0; i < 8; i++) {
    const rx = 220 + floraRng() * (W - 260);
    ctx.beginPath(); ctx.ellipse(rx, H - 16, 16 + floraRng() * 22, 9 + floraRng() * 8, 0, Math.PI, 6.29); ctx.fill();
  }
  // ambient fish
  for (const f of S.ambient) {
    const fx = f.x * W, fy = g.depthY(f.depth) + Math.sin(S.t * 1.6 + f.phase) * 7;
    drawFish(fx, fy, 44 * f.size, f.sp, f.dir, S.t * 9 + f.phase, 0.82);
  }
  // surface waves + sparkles
  ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 14) {
    const y = waterY + Math.sin(x * 0.045 + S.t * 2.4) * 2.6;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,244,190,.8)';
  const sparkRng = mulberry32(7);
  for (let i = 0; i < 42; i++) {
    const sx = sparkRng() * W, sy = waterY + 4 + sparkRng() * 26;
    if (Math.sin(S.t * 3 + i * 2.4) > 0.35) ctx.fillRect(sx, sy, 9, 2.2);
  }
  // distance buoys
  ctx.font = '800 11px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
  for (const m of [10, 20, 28]) {
    const bx = g.fishXFor(m), by = waterY + Math.sin(S.t * 2.2 + m) * 2.5;
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(bx, by, 7, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(bx - 7, by - 2, 14, 4);
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillText(m + 'm', bx, by - 13);
  }
  drawDockAndAngler(g);
  drawLineAndLure(g);
  // ripples + particles + rain
  for (const r of S.ripples) {
    ctx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - r.t / 1.6)})`; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, 8 + r.max * (r.t / 1.6), (8 + r.max * (r.t / 1.6)) * 0.3, 0, 0, 6.29); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(230,250,255,.95)';
  for (const p of S.particles) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill(); }
  if (S.weather.id === 'rain') {
    ctx.strokeStyle = 'rgba(210,240,255,.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    const rainRng = mulberry32(Math.floor(S.t * 14));
    for (let i = 0; i < 90; i++) {
      const rx = rainRng() * W, ry = rainRng() * waterY;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 15);
    }
    ctx.stroke();
  }
}

function drawDockAndAngler(g) {
  const { waterY } = g;
  // posts + planks
  ctx.fillStyle = '#7a5230';
  for (const px of [18, 78, 138]) ctx.fillRect(px, waterY - 6, 13, 92);
  ctx.fillStyle = '#a9743f'; ctx.fillRect(0, waterY - 16, 168, 15);
  ctx.fillStyle = '#c08a4e';
  for (let x = 2; x < 166; x += 24) ctx.fillRect(x, waterY - 16, 20, 15);
  ctx.strokeStyle = 'rgba(90,55,25,.6)'; ctx.lineWidth = 1.6;
  ctx.strokeRect(0, waterY - 16, 168, 15);
  // lantern posts (glow at dawn/dusk)
  for (const lx of [26, 152]) {
    ctx.fillStyle = '#6b4423'; ctx.fillRect(lx - 3, waterY - 96, 6, 82);
    const glowK = S.clock < 480 || S.clock > 1020 ? 1 : 0.25;
    const glow = ctx.createRadialGradient(lx, waterY - 104, 2, lx, waterY - 104, 44);
    glow.addColorStop(0, `rgba(255,196,86,${0.75 * glowK})`); glow.addColorStop(1, 'rgba(255,196,86,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(lx, waterY - 104, 44, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffca66'; ctx.strokeStyle = '#8a5a1e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(lx - 10, waterY - 118, 20, 27, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(lx, waterY - 104, 5.5, 0, 6.29); ctx.fill();
  }
  // bucket + creel basket
  ctx.fillStyle = '#2e8b9a'; ctx.beginPath(); ctx.moveTo(30, waterY - 16); ctx.lineTo(36, waterY - 44); ctx.lineTo(62, waterY - 44); ctx.lineTo(68, waterY - 16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#bfeaf2'; ctx.beginPath(); ctx.ellipse(49, waterY - 44, 13, 4, 0, 0, 6.29); ctx.fill();
  if (S.creel.length) drawFish(49, waterY - 47, 30, S.creel[S.creel.length - 1].sp, 1, S.t * 6, 1, -0.25);
  // angler
  const ax = g.anglerX, ay = waterY - 16;
  const lean = S.phase === 'fight' ? -0.1 : S.phase === 'charging' ? 0.07 : 0;
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(lean);
  ctx.strokeStyle = '#33565f'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -44); ctx.lineTo(-9, 0); ctx.moveTo(2, -44); ctx.lineTo(13, -2); ctx.stroke(); // legs
  ctx.fillStyle = '#e4572e'; // coat
  ctx.beginPath(); ctx.moveTo(-13, -88); ctx.quadraticCurveTo(0, -96, 14, -88); ctx.lineTo(11, -40); ctx.quadraticCurveTo(0, -34, -11, -40); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd166'; ctx.fillRect(-12, -58, 25, 7); // belt sash
  ctx.fillStyle = '#f2c29b'; ctx.beginPath(); ctx.arc(3, -102, 13, 0, 6.29); ctx.fill(); // head
  ctx.fillStyle = '#2bb3a3'; // hat
  ctx.beginPath(); ctx.ellipse(3, -112, 21, 6, -0.08, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -113, 12, Math.PI, 6.29); ctx.fill();
  ctx.fillStyle = '#12303a'; ctx.beginPath(); ctx.arc(11, -101, 2, 0, 6.29); ctx.fill(); // eye
  ctx.strokeStyle = '#c63d17'; ctx.lineWidth = 8; // arm to rod grip
  ctx.beginPath(); ctx.moveTo(8, -80); ctx.quadraticCurveTo(26, -72, 38, -62); ctx.stroke();
  ctx.restore();
  // rod (bends with tension / charge)
  const bend = S.phase === 'fight' ? S.fight.tension / 100 : S.phase === 'charging' ? S.power / 130 : 0.12;
  const grip = { x: ax + 38, y: ay - 62 };
  const tip = { x: g.rodTip.x + bend * 26, y: g.rodTip.y + bend * 44 };
  ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(grip.x - 14, grip.y + 9);
  ctx.quadraticCurveTo((grip.x + tip.x) / 2 + 8, (grip.y + tip.y) / 2 - 16, tip.x, tip.y);
  ctx.stroke();
  ctx.fillStyle = '#37474f'; ctx.beginPath(); ctx.arc(grip.x + 4, grip.y + 7, 7, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(grip.x + 4, grip.y + 7, 3, 0, 6.29); ctx.fill();
  g._tip = tip;
}

function drawLineAndLure(g) {
  const tip = g._tip || g.rodTip;
  ctx.lineCap = 'round';
  if (S.phase === 'charging') {
    // dotted trajectory preview
    const tx = g.castXFor(S.power);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (let i = 1; i <= 14; i++) {
      const k = i / 14;
      const x = lerp(tip.x, tx, k), y = lerp(tip.y, g.waterY, k) - Math.sin(k * Math.PI) * 92;
      ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 6.29); ctx.fill();
    }
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(tx, g.waterY + 2, 20, 6, 0, 0, 6.29); ctx.stroke();
    return;
  }
  if (S.phase === 'casting') {
    const k = clamp(S.castAnim.t / S.castAnim.dur, 0, 1);
    const tx = g.castXFor(clamp((S.castDistM / rodDef().cast - 6) / 22 * 100, 0, 100));
    const x = lerp(tip.x, tx, k), y = lerp(tip.y, g.waterY, k) - Math.sin(k * Math.PI) * 105;
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.quadraticCurveTo((tip.x + x) / 2, Math.min(tip.y, y) - 24, x, y); ctx.stroke();
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(x, y, 6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - 3, 3.4, 0, 6.29); ctx.fill();
    return;
  }
  if (['waiting', 'bite'].includes(S.phase)) {
    const bob = S.phase === 'bite' ? 13 : Math.sin(S.t * 2.6) * 3;
    const bx = S.lureX, by = g.waterY + bob;
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + bx) / 2, Math.max(tip.y, by) + 34, bx, by);
    ctx.stroke();
    // underwater lure + approaching target fish
    const ly = g.depthY(S.depth) + Math.sin(S.t * 2) * 4;
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(bx, by + 4); ctx.lineTo(bx, ly); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(bx, ly, 5, 0, 6.29); ctx.fill();
    if (S.target) {
      const approach = clamp(S.phaseT / Math.max(0.1, S.biteAt), 0, 1);
      const fx = bx + lerp(150, 34, approach) * (S.phase === 'bite' ? 0.4 : 1);
      drawFish(fx, ly + Math.sin(S.t * 3) * 5, 58, S.target, -1, S.t * 10, 0.95);
    }
    // bobber
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(bx, by, 8.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, by - 4, 5.2, 0, 6.29); ctx.fill();
    if (S.phase === 'bite') {
      ctx.font = '900 34px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#e4572e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5;
      ctx.strokeText('!', bx, by - 26); ctx.fillText('!', bx, by - 26);
    }
    return;
  }
  if (S.phase === 'fight' && S.fight) {
    const f = S.fight;
    const fx = g.fishXFor(f.dist);
    const leap = f.leapT > 0 ? Math.sin(clamp(1 - f.leapT / 0.9, 0, 1) * Math.PI) : 0;
    const fy = lerp(g.depthY(f.sp.depth[0]), g.waterY - 56, leap) + Math.sin(S.t * 5) * 4;
    const shake = f.surgeState === 'telegraph' ? Math.sin(S.t * 42) * 4 : 0;
    // taut line, colour by tension
    ctx.strokeStyle = f.tension > 84 ? '#ff3b1f' : f.tension > 62 ? '#ffb03a' : 'rgba(255,255,255,.95)';
    ctx.lineWidth = f.tension > 62 ? 3 : 2.2;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    const sag = clamp(46 - f.tension * 0.5, 2, 46);
    ctx.quadraticCurveTo((tip.x + fx) / 2, Math.max(tip.y, fy) + sag, fx - 30, fy - 6);
    ctx.stroke();
    drawFish(fx + shake, fy, 96 + f.kg * 7, f.sp, -1, S.t * 16, 1, leap * -0.5 + (f.surgeState === 'surge' ? 0.18 : 0));
    if (leap > 0.25 && rng() < 0.5) splash(fx, g.waterY, 2);
    if (f.surgeState === 'telegraph') {
      ctx.font = '900 25px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#e4572e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5;
      ctx.strokeText('⚠ SURGE', fx, fy - 62); ctx.fillText('⚠ SURGE', fx, fy - 62);
    }
  }
}

// ---------------------------------------------------------------- DOM panels
function renderTop() {
  $('st-day').textContent = S.day;
  $('st-clock').textContent = clockStr(S.clock);
  $('st-weather').textContent = S.weather.label;
  $('st-coins').textContent = '◉ ' + S.coins;
  const kg = S.creel.reduce((s, e) => s + e.kg, 0);
  $('st-creel').textContent = `${S.creel.length} fish · ${kg.toFixed(1)} kg`;
  $('st-level').textContent = 'Lv ' + S.level;
  $('xp-fill').style.width = clamp(S.xp / (S.level * 60) * 100, 0, 100) + '%';
  $('st-streak').textContent = S.streak > 1 ? `⭐ ×${S.streak}` : '—';
  $('tackle-lines').innerHTML =
    `🎣 ${rodDef().name} · cast ×${rodDef().cast.toFixed(2)}<br>` +
    `🧵 ${lineDef().name} · strength ×${lineDef().strength.toFixed(2)}<br>` +
    `⚙ ${reelDef().name} · speed ×${reelDef().speed.toFixed(2)}`;
}
function renderDepth() { $('depth-name').textContent = DEPTHS[S.depth]; }
function renderBaitRow() {
  $('bait-row').innerHTML = BAITS.map((b) => {
    const n = S.baitStock[b.id];
    const label = b.id === 'spinner' ? `${b.name} ∞` : `${b.name} ×${n}`;
    return `<button class="bait-chip ${S.bait === b.id ? 'sel' : ''}" data-bait="${b.id}" ${n <= 0 ? 'disabled' : ''} title="${b.note}">${label}</button>`;
  }).join('');
}
function updateActionBtn() {
  const btn = $('action-btn');
  const map = {
    idle: '🎣 HOLD TO CAST', charging: '🎯 RELEASE TO CAST!', casting: '…flying…',
    waiting: '👀 WAIT FOR IT…', bite: '❗ STRIKE!', fight: '🧵 HOLD TO REEL',
    caught: '🐟 KEEP FISHING', dayend: '🌅 DAY DONE',
  };
  btn.textContent = map[S.phase] || '🎣';
  btn.classList.toggle('reel', S.phase === 'fight');
}

function renderTab() {
  const el = $('tab-body');
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === S.tab));
  if (S.tab === 'log') {
    const kg = S.creel.reduce((s, e) => s + e.kg, 0);
    const val = S.creel.reduce((s, e) => s + e.value, 0);
    el.innerHTML = `<h3>📖 Catch log — today is worth ◉ ${val}</h3>` +
      (S.log.length ? S.log.slice(0, 14).map((e) => `
        <div class="log-row"><span class="dot" style="background:${e.sp.color}"></span>
          <span><b>${e.sp.name}</b> ${e.quality === 'perfect' ? '⭐' : ''}<span class="when">${e.when} · ${RARITY[e.sp.rarity].label.toLowerCase()}</span></span>
          <span class="meta">${e.kg.toFixed(2)} kg<span class="when">◉ ${e.value} at market</span></span></div>`).join('')
        : '<p class="empty">No fish yet. Hold SPACE to charge a cast, release in the gold zone, pick a depth with W/S, and strike the instant the bobber plunges.</p>') +
      `<p class="empty">Creel: ${S.creel.length} fish · ${kg.toFixed(1)} kg · sell in the Shop. Caught ${S.stats.caught} · escaped ${S.stats.escaped} · snapped ${S.stats.snapped}.</p>`;
  } else if (S.tab === 'shop') {
    const val = S.creel.reduce((s, e) => s + e.value, 0);
    let html = `<h3>🛒 Market stall — you have ◉ ${S.coins}</h3>
      <div class="shop-row"><div class="grow"><b>Sell the whole creel</b><small>${S.creel.length} fish, fresh this morning</small></div>
      <button class="buy-btn sell" data-act="sell" ${S.creel.length ? '' : 'disabled'}>Sell ◉ ${val}</button></div>
      <h3>Bait</h3>`;
    for (const b of BAITS) {
      html += `<div class="shop-row"><div class="grow"><b>${b.name}</b> <span>×${S.baitStock[b.id]}</span><small>${b.note}</small></div>
        <button class="buy-btn" data-act="bait" data-id="${b.id}" ${S.coins < b.price ? 'disabled' : ''}>Buy ◉ ${b.price}</button></div>`;
    }
    html += '<h3>Tackle upgrades</h3>';
    for (const kind of ['rod', 'reel', 'line']) {
      const cur = S.tackle[kind], next = TACKLE[kind][cur + 1];
      html += `<div class="shop-row"><div class="grow"><b>${TACKLE[kind][cur].name}</b><small>${next ? 'next: ' + next.name : 'best in the lagoon'}</small></div>` +
        (next ? `<button class="buy-btn" data-act="tackle" data-id="${kind}" ${S.coins < next.price ? 'disabled' : ''}>◉ ${next.price}</button>` : '<span>★ MAX</span>') + '</div>';
    }
    el.innerHTML = html;
  } else if (S.tab === 'quests') {
    el.innerHTML = '<h3>🎯 Lagoon quests</h3>' + QUESTS.map((q) => {
      const p = questProgress(q), done = S.questsDone.has(q.id);
      const shown = q.metric === 'heaviest' ? p.toFixed(2) + ' kg' : Math.floor(p);
      const goal = q.metric === 'heaviest' ? q.goal + ' kg' : q.goal;
      return `<div class="quest-row ${done ? 'done' : ''}"><b>${done ? '✅' : '🎯'} ${q.name}</b> <span style="float:right">◉ ${q.reward}</span>
        <small>${q.desc} — ${shown} / ${goal}</small>
        <div class="bar"><i style="width:${clamp(p / q.goal * 100, 0, 100)}%"></i></div></div>`;
    }).join('');
  } else {
    const found = Object.keys(S.records).length;
    el.innerHTML = `<h3>🐠 Species guide — ${found} / ${SPECIES.length} discovered</h3><div class="sp-grid">` +
      SPECIES.map((sp) => {
        const rec = S.records[sp.id];
        return rec
          ? `<div class="sp-row"><div class="dot" style="background:${sp.color}"></div><b>${sp.name}</b><small>${RARITY[sp.rarity].label} · best ${rec.best.toFixed(2)} kg · ×${rec.count}<br>${sp.depth.map((d) => DEPTHS[d]).join(' / ')}</small></div>`
          : `<div class="sp-row locked"><div class="dot"></div><b>???</b><small>${RARITY[sp.rarity].label}<br>${sp.depth.map((d) => DEPTHS[d]).join(' / ')} · loves ${sp.baits.map((b) => BAITS.find((x) => x.id === b).name.split(' ').slice(1).join(' ')).join(', ')}</small></div>`;
      }).join('') + '</div>';
  }
}

function sellCreel() {
  if (!S.creel.length) return;
  const val = S.creel.reduce((s, e) => s + e.value, 0);
  S.coins += val; S.stats.earned += val; S.creel = [];
  banner(`◉ Sold the creel for ${val} coins!`, 'good', 2.2);
  sfx.coin(); checkQuests(); renderTop(); renderTab();
}
function buyBait(id) {
  const b = BAITS.find((x) => x.id === id);
  if (S.coins < b.price) return;
  S.coins -= b.price; S.baitStock[id] += id === 'spinner' ? 1 : 3;
  sfx.coin(); renderTop(); renderTab(); renderBaitRow();
}
function buyTackle(kind) {
  const next = TACKLE[kind][S.tackle[kind] + 1];
  if (!next || S.coins < next.price) return;
  S.coins -= next.price; S.tackle[kind]++;
  banner(`🎣 ${next.name} equipped!`, 'good', 2.2);
  sfx.quest(); renderTop(); renderTab();
}

function showCatchCard() {
  const c = S.lastCatch, sp = c.sp;
  const el = $('catch-card');
  el.innerHTML = `${c.isNew ? '<span class="newtag">✦ NEW SPECIES ✦</span>' : ''}
    <h2>${sp.name}</h2>
    <div class="rarity" style="color:${RARITY[sp.rarity].color}">${RARITY[sp.rarity].label}${c.quality === 'perfect' ? ' · ⭐ PERFECT STRIKE' : ''}</div>
    <div class="nums"><span>⚖ <b>${c.kg.toFixed(2)} kg</b></span><span>◉ <b>${c.value}</b> coins</span><span>🏆 best <b>${S.records[sp.id].best.toFixed(2)} kg</b></span></div>
    <p>${sp.blurb}</p><div class="press">SPACE / CLICK — KEEP FISHING</div>`;
  el.classList.remove('hidden');
}
function dismissCatch() {
  $('catch-card').classList.add('hidden');
  if (S.phase === 'caught') { S.phase = 'idle'; S.phaseT = 0; }
  updateActionBtn();
}
function showOverlay(html) { const o = $('overlay'); o.innerHTML = `<div class="sheet">${html}</div>`; o.classList.remove('hidden'); }
function hideOverlay() { $('overlay').classList.add('hidden'); }
function showHelp() {
  showOverlay(`<h2>🏮 How to fish Lantern Tide</h2>
    <ul>
      <li><b>Cast:</b> hold <b>SPACE</b> or mouse — the power meter sweeps; release in the <b>gold zone</b> for a sweet-spot cast into far, richer water. Arrow keys / W,S choose the <b>depth</b> your lure sinks to.</li>
      <li><b>Bait matters:</b> every species has favourites (see the Species tab). Dough tempts koi, shrimp the deep, spinners the hunters. Bait is used up — restock at the market stall.</li>
      <li><b>Strike:</b> small nibbles are lies. When the bobber <b>plunges</b> and ❗ shows, strike fast — under 0.4 s is a ⭐ PERFECT strike: bigger fish, streak bonus.</li>
      <li><b>Fight:</b> hold to reel, but watch <b>line tension</b>. Reel in the green zone to tire the fish. When it shakes (⚠ SURGE), <b>ease off</b> or the line snaps; leave it slack too long and it shakes the hook.</li>
      <li><b>The day:</b> 06:00–20:00, weather rolls through, dusk wakes the rare ones. Sell the creel, upgrade rod/reel/line, finish quests, complete the species guide.</li>
      <li>Keys: <b>1–6</b> bait · <b>W/S</b> depth · <b>L</b> log · <b>B</b> shop · <b>Q</b> quests · <b>G</b> species · <b>M</b> mute · <b>H</b> help.</li>
    </ul>
    <button class="big-btn" id="help-close">🎣 Back to the dock</button>`);
  $('help-close').onclick = hideOverlay;
}

// ---------------------------------------------------------------- input
function press() {
  if (!$('overlay').classList.contains('hidden')) return;
  S.holding = true;
  if (S.phase === 'idle') startCharge();
  else if (S.phase === 'waiting' || S.phase === 'bite') strike();
  else if (S.phase === 'caught') dismissCatch();
}
function release() {
  S.holding = false;
  if (S.phase === 'charging') releaseCast();
}
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
window.addEventListener('pointerup', release);
const actionBtn = $('action-btn');
actionBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'enter') { e.preventDefault(); press(); }
  else if (k === 'w' || k === 'arrowup') { S.depth = clamp(S.depth - 1, 0, 3); renderDepth(); sfx.click(); }
  else if (k === 's' || k === 'arrowdown') { S.depth = clamp(S.depth + 1, 0, 3); renderDepth(); sfx.click(); }
  else if (k >= '1' && k <= '6') { const b = BAITS[Number(k) - 1]; if (S.baitStock[b.id] > 0) { S.bait = b.id; renderBaitRow(); } }
  else if (k === 'l') { S.tab = 'log'; renderTab(); }
  else if (k === 'b') { S.tab = 'shop'; renderTab(); }
  else if (k === 'q') { S.tab = 'quests'; renderTab(); }
  else if (k === 'g') { S.tab = 'species'; renderTab(); }
  else if (k === 'm') toggleMute();
  else if (k === 'h' || k === '?') showHelp();
  else if (k === 'escape') hideOverlay();
});
window.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') release(); });
$('bait-row').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-bait]');
  if (btn && !btn.disabled) { S.bait = btn.dataset.bait; renderBaitRow(); sfx.click(); }
});
$('tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tab]');
  if (btn) { S.tab = btn.dataset.tab; renderTab(); sfx.click(); }
});
$('tab-body').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  if (btn.dataset.act === 'sell') sellCreel();
  else if (btn.dataset.act === 'bait') buyBait(btn.dataset.id);
  else if (btn.dataset.act === 'tackle') buyTackle(btn.dataset.id);
});
function toggleMute() { setMuted(!isMuted()); $('mute-btn').textContent = isMuted() ? '🔇' : '🔊'; }
$('mute-btn').onclick = toggleMute;
$('help-btn').onclick = showHelp;

// ---------------------------------------------------------------- screenshot presets
function presetCatch(id, kg, when, quality = 'good') {
  const sp = SPECIES.find((s) => s.id === id);
  const value = Math.max(1, Math.round(sp.value * (0.55 + kg / ((sp.kg[0] + sp.kg[1]) / 2) * 0.55)));
  const e = { sp, kg, value, when, quality };
  S.creel.push(e); S.log.unshift(e);
  const rec = S.records[id] || { count: 0, best: 0 };
  rec.count++; rec.best = Math.max(rec.best, kg); S.records[id] = rec;
  S.stats.caught++; if (sp.rarity >= 2) S.stats.rare++;
  S.stats.heaviest = Math.max(S.stats.heaviest, kg);
  return e;
}
function applyShot(name) {
  S.frozen = true; S.t = 12.4;
  if (name === 'fight') {
    S.clock = 1062; S.weather = WEATHERS[1]; S.coins = 186; S.level = 4; S.xp = 150; S.streak = 3;
    S.bait = 'dough'; S.depth = 1; S.tackle = { rod: 1, reel: 1, line: 1 };
    S.baitStock = { worm: 6, crumb: 3, dough: 4, shrimp: 2, spinner: 1, minnowbait: 1 };
    presetCatch('perch', 0.84, '07:12'); presetCatch('carp', 2.31, '09:40', 'perfect');
    presetCatch('trout', 1.62, '11:05'); presetCatch('bream', 2.04, '14:22');
    presetCatch('pike', 3.18, '16:03', 'perfect'); presetCatch('koi', 2.87, '17:21', 'perfect');
    S.stats.perfects = 4; S.stats.casts = 11;
    const sp = SPECIES.find((s) => s.id === 'koi');
    S.phase = 'fight'; S.phaseT = 9; S.holding = true; S.strikeQuality = 'perfect';
    S.fight = { sp, kg: 3.42, dist: 11.4, tension: 68, stamina: 0.34, staminaMax: 0.85, surgeState: 'telegraph', surgeT: 0.6, snapT: 0, slackT: 0, reelClickT: 0, leapT: 0.55 };
    $('tension-wrap').classList.remove('hidden');
    $('tension-fill').style.width = '68%'; $('tension-needle').style.left = '68%';
    $('fight-line').textContent = '3.42 kg · 11.4 m out · stamina ▓▓▓▓░░░░░░ · ⚠ SURGE';
    banner('⚠ It is gathering itself — SURGE coming, ease off!', 'danger', 99);
    S.tab = 'log';
  } else if (name === 'cast') {
    S.clock = 435; S.weather = WEATHERS[0]; S.coins = 64; S.level = 2; S.xp = 55;
    S.bait = 'spinner'; S.depth = 0;
    S.baitStock = { worm: 7, crumb: 4, dough: 2, shrimp: 1, spinner: 1, minnowbait: 0 };
    presetCatch('minnow', 0.22, '06:31'); presetCatch('perch', 0.71, '06:58', 'perfect');
    S.phase = 'charging'; S.power = 74; S.holding = true;
    $('power-wrap').classList.remove('hidden');
    $('power-fill').style.width = '74%';
    banner('🎯 Release in the gold zone — far water, bigger fish', '', 99);
    S.tab = 'quests';
  } else if (name === 'shop') {
    S.clock = 1105; S.weather = WEATHERS[2]; S.coins = 142; S.level = 3; S.xp = 96; S.streak = 2;
    S.bait = 'shrimp'; S.depth = 2; S.tackle = { rod: 1, reel: 0, line: 1 };
    S.baitStock = { worm: 3, crumb: 1, dough: 2, shrimp: 3, spinner: 1, minnowbait: 2 };
    presetCatch('carp', 1.94, '10:14'); presetCatch('catfish', 4.26, '15:47', 'perfect');
    presetCatch('eel', 1.31, '17:52'); presetCatch('bream', 1.58, '18:09'); presetCatch('trout', 2.12, '18:21');
    S.stats.perfects = 3;
    S.phase = 'waiting'; S.phaseT = 2.6; S.biteAt = 4.4; S.nibbleAt = [9];
    S.target = SPECIES.find((s) => s.id === 'sturgeon');
    S.castDistM = 21;
    banner('🌧 Rain rings wake the lagoon — something deep is coming…', '', 99);
    S.tab = 'shop';
    requestAnimationFrame(() => { const g = currentGeom(); S.lureX = g.castXFor(72); S.lureY = g.depthY(2); render(); });
  } else if (name === 'species') {
    S.clock = 1152; S.weather = WEATHERS[1]; S.coins = 231; S.level = 5; S.xp = 190; S.streak = 4;
    S.bait = 'dough'; S.depth = 1; S.tackle = { rod: 2, reel: 1, line: 1 };
    S.baitStock = { worm: 5, crumb: 2, dough: 3, shrimp: 2, spinner: 1, minnowbait: 1 };
    for (const [id, kg, when] of [['minnow', 0.3, '06:20'], ['perch', 1.02, '07:02'], ['dace', 0.66, '08:15'], ['carp', 2.9, '09:44'], ['trout', 2.2, '10:31'], ['bream', 2.4, '12:08'], ['pike', 4.1, '13:57'], ['catfish', 5.2, '15:26'], ['koi', 3.3, '17:40']]) presetCatch(id, kg, when);
    const e = presetCatch('goldkoi', 4.68, '19:12', 'perfect');
    S.stats.perfects = 6; S.lastCatch = { ...e, isNew: true };
    S.phase = 'caught';
    showCatchCard();
    banner('✦ LEGENDARY — the Golden Lantern Koi! ✦', 'good', 99);
    S.tab = 'species';
  }
  renderTop(); renderBaitRow(); renderDepth(); renderTab(); updateActionBtn();
}

// ---------------------------------------------------------------- boot
resize();
const shot = params.get('shot');
if (shot) applyShot(shot);
else {
  renderTop(); renderBaitRow(); renderDepth(); renderTab(); updateActionBtn();
  if (!S.bot) banner('🏮 Dawn on the lagoon — hold SPACE to cast!', '', 3.2);
}
if (S.bot) { let guard = 0; while (!S.botDone && guard++ < 400000) update(1 / 30); if (!S.botDone) finishBot(); renderTop(); renderTab(); }
let last = performance.now();
function frame(now) {
  const rawDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!S.frozen) {
    if (S.bot) { for (let i = 0; i < 16 && !S.botDone; i++) update(1 / 30); }
    else { update(rawDt); renderTopClock(); }
  }
  render();
  requestAnimationFrame(frame);
}
let clockTick = 0;
function renderTopClock() {
  clockTick += 1;
  if (clockTick % 20 === 0) { $('st-clock').textContent = clockStr(S.clock); }
}
requestAnimationFrame(frame);
