/* Buzzilion: a daily quizbowl tossup game.
   Data: window.BUZZ_BANK = {epoch, daily:[[itemIdx x7]...], items:[[q, answerHtml, cat, sub, diff, set, year, isIllinois]]}
   Judging: window.checkAnswer (qb-answer-checker, bundled) plus a fuzzy "autocorrect" layer. */
{
const $ = id => document.getElementById(id);
const BANK = window.BUZZ_BANK;
const ITEMS = BANK.items;
const ROUND = 7;
const ANSWER_SECS = 8, GRACE_SECS = 5;
/* Frequency mode: window.BUZZ_FREQ = {epoch, prompts:[[text, stripWords, [[answer, qbreaderCount, [normalized aliases]]...]]], daily:[[promptIdx x5]...]} */
const FREQ = window.BUZZ_FREQ || null;
const FREQ_SECS = 25;
/* item flag it[7]: 0 QBReader HS, 1 Illinois packet (no power mark), 2 hidden Daily bonus question */
const MATHCS = new Set(['Math', 'Computer Science']);
const catKey = it => MATHCS.has(it[3]) ? 'Math/CS' : it[2];
const catName = it => MATHCS.has(it[3]) ? it[3] : it[2];
const isBonus = it => it && it[7] === 2;

/* ---------- storage ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('buzzilion:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('buzzilion:' + k, JSON.stringify(v)); } catch {} }
};
const settings = Object.assign({ speed: 4, ticks: true, muted: false, ambient: true, cats: ['all'], diff: 'mixed' }, store.get('settings', {}));
const saveSettings = () => store.set('settings', settings);

/* ---------- dates ---------- */
const DAY = 86400000;
function localMidnight(d = new Date()) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
const [ey, em, ed] = BANK.epoch.split('-').map(Number);
const EPOCH = new Date(ey, em - 1, ed);
function dayIndex(d = new Date()) { return Math.round((localMidnight(d) - EPOCH) / DAY); }
function dateOf(idx) { return new Date(EPOCH.getFullYear(), EPOCH.getMonth(), EPOCH.getDate() + idx); }
const TILT = ['Warm-up', 'Regular', 'Regular', 'Regular to hard', 'Hard', 'Nationals flavor', 'Regular to hard'];
function tiltFor(idx) { const wd = (dateOf(idx).getDay() + 6) % 7; return TILT[wd]; }

/* ---------- sound (WebAudio synth, no files) ---------- */
let AC = null;
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { AC = null; } } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
function tone(freq, dur, { type = 'sine', vol = 0.2, at = 0, slide = 0, attack = 0.005 } = {}) {
  if (settings.muted) return; const c = ac(); if (!c) return;
  const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, { vol = 0.15, at = 0, hp = 800 } = {}) {
  if (settings.muted) return; const c = ac(); if (!c) return;
  const t = c.currentTime + at, len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
  s.connect(f).connect(g).connect(c.destination); s.start(t);
}
function whoosh(dur, { from = 300, to = 3000, vol = 0.12, at = 0, q = 1.2 } = {}) {
  if (settings.muted) return; const c = ac(); if (!c) return;
  const t = c.currentTime + at, len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(c.destination); s.start(t); s.stop(t + dur + 0.05);
}
/* ambience: a soft pad plus birds (daily) or crickets (night); follows mute and the ambience toggle */
const AMB = { on: false, theme: 'daily', nodes: null, timer: null };
function ambStop() { clearInterval(AMB.timer); AMB.timer = null; }
function ambSync() {
  const want = !settings.muted && settings.ambient && AC && AC.state === 'running';
  if (!want) return ambStop();
  if (AMB.timer && AMB.theme === AMB.cur) return;
  ambStop(); AMB.cur = AMB.theme;
  const night = AMB.theme === 'unl';
  // chord loops (MIDI notes): warm major for the sunset, soft minor/sus for the night
  const prog = night ? [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 64]] : [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const pat = night ? [0, 2, 1, 3, 2, 1, -1, 2] : [0, 1, 2, 3, 2, 1, 3, -1];
  const step = night ? 0.42 : 0.34;
  let i = 0;
  AMB.timer = setInterval(() => {
    if (document.hidden || settings.muted) return;
    const bar = Math.floor(i / 8) % prog.length, chord = prog[bar], s = i % 8;
    if (s === 0) { tone(hz(chord[0] - 24), step * 7, { type: 'triangle', vol: 0.035, attack: 0.04 }); tone(hz(chord[0] - 12), step * 3, { type: 'sine', vol: 0.02, attack: 0.08 }); }
    const n = pat[s];
    if (n >= 0 && Math.random() < 0.85) { const up = (Math.floor(i / 32) % 2) * 12; tone(hz(chord[n] + up), step * 2.4, { type: night ? 'sine' : 'triangle', vol: night ? 0.022 : 0.02, attack: 0.01 }); }
    if (s === 4 && Math.random() < 0.3) tone(hz(chord[3] + 24), step * 3, { type: 'sine', vol: 0.01, attack: 0.02 });
    if (night) { if (Math.random() < 0.18) { const b = 4200 + Math.random() * 600; for (let k = 0; k < 3; k++) tone(b, 0.03, { type: 'sine', vol: 0.008, at: k * 0.07 }); } }
    else if (Math.random() < 0.07) { const b = 2400 + Math.random() * 1400; for (let k = 0; k < 3; k++) tone(b * (1 + k * 0.08), 0.08, { type: 'sine', vol: 0.01, at: k * 0.11, slide: 1.25 }); }
    i++;
  }, step * 1000);
}
const SFX = {
  tick() { if (settings.ticks) tone(1800 + Math.random() * 300, 0.025, { type: 'square', vol: 0.018 }); },
  buzz() { tone(110, 0.35, { type: 'sawtooth', vol: 0.22 }); tone(116, 0.35, { type: 'square', vol: 0.12 }); noise(0.12, { vol: 0.12 }); },
  correct() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.18, at: i * 0.07 })); },
  power() {
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.2, at: i * 0.06 }));
    [1047, 1319, 1568].forEach(f => tone(f, 0.9, { type: 'sine', vol: 0.08, at: 0.4 }));
    noise(0.6, { vol: 0.05, at: 0.35, hp: 5000 });
  },
  zenith() { SFX.power(); [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, 0.5, { type: 'square', vol: 0.04, at: 0.5 + i * 0.07 })); whoosh(1.2, { from: 400, to: 6000, vol: 0.08, at: 0.3 }); },
  landing() { [523, 659, 784].forEach((f, i) => tone(f, 0.2, { type: 'triangle', vol: 0.15, at: i * 0.08 })); },
  deep() { [440, 554, 659, 880, 1109].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.18, at: i * 0.06 })); },
  wrong() { tone(220, 0.25, { type: 'square', vol: 0.12 }); tone(165, 0.4, { type: 'square', vol: 0.12, at: 0.18, slide: 0.8 }); },
  dead() { tone(330, 0.5, { type: 'sine', vol: 0.12, slide: 0.5 }); },
  brick(i) { tone(180 + i * 40, 0.09, { type: 'square', vol: 0.09 }); noise(0.05, { vol: 0.06, hp: 2000 }); },
  roll() { tone(900 + Math.random() * 400, 0.03, { type: 'square', vol: 0.03 }); },
  timer() { tone(1200, 0.05, { type: 'sine', vol: 0.08 }); },
  apex() { [392, 494, 587, 784, 988, 1175, 1568].forEach((f, i) => tone(f, 1.2, { type: 'triangle', vol: 0.1, at: i * 0.05 })); },
  fanfare() {
    const n = [[523, 0], [523, .12], [523, .24], [659, .36], [784, .6], [659, .78], [784, .9], [1047, 1.1]];
    n.forEach(([f, t]) => { tone(f, 0.28, { type: 'square', vol: 0.07, at: t }); tone(f / 2, 0.28, { type: 'triangle', vol: 0.12, at: t }); });
    [523, 659, 784, 1047].forEach(f => tone(f, 1.4, { type: 'sine', vol: 0.07, at: 1.1 }));
  },
  click() { tone(880, 0.035, { type: 'square', vol: 0.045 }); tone(1320, 0.04, { type: 'square', vol: 0.03, at: 0.035 }); },
  hover() { tone(1600, 0.02, { type: 'square', vol: 0.012 }); },
  // big neon button: rising whoosh, sub thump and a bright chord, like casting off
  launch() {
    tone(70, 0.5, { type: 'sine', vol: 0.3, slide: 0.5 }); whoosh(0.9, { from: 200, to: 4000, vol: 0.14 });
    [523, 784, 1047, 1568].forEach((f, i) => tone(f, 0.7, { type: 'triangle', vol: 0.09, at: 0.18 + i * 0.05 }));
    tone(2093, 0.9, { type: 'sine', vol: 0.05, at: 0.4 });
  },
  // the camera climbs: filtered wind plus a rising arpeggio sized to the climb
  climb(sec, n) {
    if (!n) return; whoosh(Math.max(0.6, sec), { from: 250, to: 2600, vol: 0.07, q: 2 });
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    for (let i = 0; i < Math.min(n, 11); i++) tone(392 * Math.pow(2, scale[i] / 12), 0.18, { type: 'triangle', vol: 0.06, at: (i / Math.min(n, 11)) * sec });
  },
  floor(k, tier) { const f = 200 * Math.pow(2, (k % 14) / 12 + Math.floor(k / 14) * 0.5); tone(f, 0.08, { type: 'square', vol: 0.05 }); if (tier === 'POWER' || tier === 'ZENITH') tone(f * 2, 0.12, { type: 'triangle', vol: 0.05, at: 0.03 }); },
  alt() { tone(2400, 0.015, { type: 'square', vol: 0.015 }); },
  tile(i) { tone(330 * Math.pow(2, i / 7), 0.08, { type: 'square', vol: 0.06 }); noise(0.04, { vol: 0.04, hp: 3000 }); },
  // a new question: a soft page-turn swish and a quiet two-note chime (a fifth for tossups, a fourth for Frequency)
  next(i, freq) {
    noise(0.18, { vol: 0.025, hp: 2500 });
    const b = freq ? 784 : 659;
    tone(b, 0.25, { type: 'sine', vol: 0.05, at: 0.06, attack: 0.02 }); tone(b * (freq ? 4 / 3 : 1.5), 0.4, { type: 'sine', vol: 0.045, at: 0.16, attack: 0.02 });
  },
  share() { [1047, 1319, 1568].forEach((f, i) => tone(f, 0.15, { type: 'square', vol: 0.05, at: i * 0.05 })); },
  // the hidden bonus question was answered: a long glittering run up and a big chord
  bonus(lv = 3) {
    tone(60, 0.8, { type: 'sine', vol: 0.3, slide: 0.5 }); whoosh(1.2 + lv * 0.15, { from: 300, to: 7000, vol: 0.1 });
    const run = [523, 659, 784, 1047, 1319, 1568, 2093, 2637].slice(0, 4 + lv);   // the run climbs higher with the tier
    run.forEach((f, i) => tone(f, 0.35, { type: 'square', vol: 0.05, at: 0.2 + i * 0.07 }));
    [1047, 1319, 1568, 2093].forEach(f => tone(f, 2.2, { type: 'triangle', vol: 0.07, at: 0.8 }));
    for (let k = 0; k < 6 + lv * 3; k++) tone(2600 + Math.random() * 2400, 0.06, { type: 'sine', vol: 0.025, at: 0.9 + k * 0.09 });
    if (lv >= 4) { tone(40, 1.2, { type: 'sine', vol: 0.3, at: 0.75, slide: 0.6 }); [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.6, { type: 'square', vol: 0.04, at: 1.5 + i * 0.1 })); }
    if (lv === 5) { [2093, 2637, 3136, 4186].forEach((f, i) => tone(f, 1.4, { type: 'sine', vol: 0.04, at: 2.0 + i * 0.08 })); whoosh(1.4, { from: 6000, to: 400, vol: 0.06, at: 2.0 }); }
  }
};

/* ---------- question prep ---------- */
const ABBR = /^(?:[A-Z]\.)+$|^(?:Mt|St|Dr|Mr|Mrs|Ms|Jr|Sr|vs|v|No|Vol|Gen|Col|Lt|Capt|Rev|Ft|ca|c|e\.g|i\.e|etc|Co|Inc|Ltd|op|pp|Prof|Sgt|Gov|Sen|Rep|Pres|Ave|Blvd|U\.S|U\.K|D\.C|a\.m|p\.m)\.$/i;
function isEnd(w, next) {
  if (!next) return true;
  if (!/[.?!]["”’)]*$/.test(w)) return false;
  if (ABBR.test(w.replace(/["”’)]+$/, ''))) return false;
  return /^["“‘(]?[A-Z0-9]/.test(next);
}
function prep(idx) {
  const it = ITEMS[idx];
  const toks = it[0].replace(/\s+/g, ' ').trim().split(' ');
  const words = []; let P = -1;
  for (const t of toks) {
    if (t === '(*)') { P = words.length; continue; }
    if (t.includes('(*)')) { const s = t.replace('(*)', ''); if (t.startsWith('(*)')) { P = words.length; if (s) words.push(s); } else { if (s) words.push(s); P = words.length; } continue; }
    words.push(t);
  }
  const N = words.length;
  const ends = []; words.forEach((w, i) => { if (isEnd(w, words[i + 1])) ends.push(i); });
  if (ends[ends.length - 1] !== N - 1) ends.push(N - 1);
  // giveaway: "For 10 points"/"For ten points" if present, else start of last sentence
  let G = -1;
  for (let i = N - 3; i >= 0; i--) { if (/^For$/i.test(words[i]) && /^(10|ten)$/i.test(words[i + 1]) && /^points/i.test(words[i + 2])) { G = i; break; } }
  if (G < 0) G = ends.length > 1 ? ends[ends.length - 2] + 1 : Math.floor(N * 0.8);
  if (P < 0) { // no power mark (Illinois packets): mark the sentence end nearest 45% of the pre-giveaway text
    const target = G * 0.45; let best = ends[0] + 1;
    for (const e of ends) { if (e + 1 < G && Math.abs(e + 1 - target) < Math.abs(best - target)) best = e + 1; }
    P = Math.min(best, G - 1);
  }
  if (G <= P) G = Math.min(N - 1, P + 1);
  return { idx, it, words, N, P, G, ends, firstEnd: ends[0] + 1 };
}
function sentenceOf(q, b) { let s = 0; while (s < q.ends.length && q.ends[s] + 1 < b) s++; return s; }

/* ---------- scoring ---------- */
// floors climbed per tier (Daily Buzz, Unlimited and Frequency). The roof is 70 floors: 7 powers (63) fall short, so the top
// takes a near-perfect day, about 4 zeniths and 3 powers, or 3 zeniths, 4 powers and the Buzzilion.
const GAIN = { ZENITH: 11, POWER: 9, UPDRAFT: 7, DEEP: 7, GLIDE: 4, LANDING: 2, GIVEAWAY: 2, BEATER: 1 };
const BONUS_FLOORS = 5;
const FLOORS_V = 3;   // records saved before the 70-floor tower get their floors re-counted from their logs (v1: 28 floors, v2: 63)
const r10 = x => Math.round(x / 10) * 10;
function scoreBuzz(q, b) { // b = words heard when buzzing (N+1 means after the question ended)
  const clue = Math.min(sentenceOf(q, b), q.ends.length - 1) + 1;
  if (b <= q.P) {
    const f = 1 - (b - 1) / Math.max(1, q.P);
    if (b <= q.firstEnd && q.firstEnd < q.P) return { tier: 'ZENITH', pts: 15, bricks: GAIN.ZENITH, clue, note: 'Buzzed on the very first line' };
    return { tier: 'POWER', pts: 15, bricks: GAIN.POWER, clue, note: 'Before the power mark' };
  }
  if (b <= q.G) {
    const span = Math.max(1, q.G - q.P), u = (b - q.P - 1) / span;
    if (u < 0.5) { const f = 1 - u / 0.5; return { tier: 'UPDRAFT', pts: 10, bricks: GAIN.UPDRAFT, clue, note: 'Just after the power mark' }; }
    const f = 1 - (u - 0.5) / 0.5; return { tier: 'GLIDE', pts: 10, bricks: GAIN.GLIDE, clue, note: 'Late in the clues, before the giveaway' };
  }
  if (b <= q.N) {
    const f = 1 - (b - q.G - 1) / Math.max(1, q.N - q.G);
    return { tier: 'LANDING', pts: 10, bricks: GAIN.LANDING, clue, note: 'On the giveaway' };
  }
  return { tier: 'BEATER', pts: 10, bricks: GAIN.BEATER, clue, note: 'After the question ended' };
}
// DEEP and GIVEAWAY are kept so results saved by older versions still show
const TIER_LABEL = { ZENITH: 'ZENITH', POWER: 'POWER', UPDRAFT: 'UPDRAFT', GLIDE: 'GLIDE', LANDING: 'LANDING', BEATER: 'LAST GASP', MISS: 'STUNG', DEAD: 'NO BUZZ', DEEP: 'UPDRAFT', GIVEAWAY: 'LANDING' };
const TIER_SHORT = { ZENITH: 'ZEN', POWER: 'PWR', UPDRAFT: 'UPDR', GLIDE: 'GLDE', LANDING: 'LAND', BEATER: 'GASP', MISS: 'STUNG', DEAD: 'NONE', DEEP: 'UPDR', GIVEAWAY: 'LAND' };
const TIER_ICON = { ZENITH: '★', POWER: 'P', UPDRAFT: 'U', GLIDE: 'G', LANDING: 'L', BEATER: '!', MISS: '✕', DEAD: '–', DEEP: 'U', GIVEAWAY: 'L' };
const SHARE_ICON = { ZENITH: '🌟', POWER: '🟨', UPDRAFT: '🟩', GLIDE: '🟦', LANDING: '⬜', BEATER: '⬜', MISS: '🟥', DEAD: '⬛', DEEP: '🟩', GIVEAWAY: '⬜' };
const isPower = t => t === 'POWER' || t === 'ZENITH';
// Daily Buzz / Unlimited score like a real match: 15 for a power, 10 for a get, and the hidden bonus pays twice that on top.
// Worked out from the tiers so older saves (from the big-number days) read the same way.
function qbPts(r) { const base = isPower(r.tier) ? 15 : ['UPDRAFT', 'DEEP', 'GLIDE', 'LANDING', 'GIVEAWAY', 'BEATER'].includes(r.tier) ? 10 : 0; return base + (r.bonus && r.bonusPts ? base * 2 : 0); }
const metersOf = R => Scene.meters(Math.min((R.bricks || []).length, TOTAL_BRICKS));
const isFreqRec = R => R.freq || R.mode === 'fdaily' || R.mode === 'funl';
// the number that sums up a round: points for the Daily Buzz, altitude for Frequency (the climb tells the story)
function recScore(R) { return isFreqRec(R) ? metersOf(R) : (R.log || []).reduce((a, r) => a + qbPts(r), 0); }
function fmtScore(R, v = recScore(R)) { return isFreqRec(R) ? `${v.toLocaleString()} M` : `${v} PTS`; }

/* ---------- judging with autocorrect ---------- */
function norm(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(the|a|an)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
function dlev(a, b) {   // Damerau-Levenshtein (optimal string alignment)
  const m = a.length, n = b.length, D = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) D[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1; D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) D[i][j] = Math.min(D[i][j], D[i - 2][j - 2] + 1);
  }
  return D[m][n];
}
function lev(a, b) {
  if (a === b) return 0; const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j), cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) { cur[0] = i; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); [prev, cur] = [cur, prev]; }
  return prev[n];
}
function candidates(ansHtml) {
  const out = new Set();
  const plain = ansHtml.replace(/<[^>]+>/g, '');
  (ansHtml.match(/<u>(.*?)<\/u>/g) || []).forEach(u => out.add(u.replace(/<[^>]+>/g, '')));
  const main = plain.split(/[\[(]/)[0]; if (main.trim()) out.add(main);
  out.add(plain.replace(/\[.*?\]|\(.*?\)/g, ' '));
  out.add(plain.split('[')[0].replace(/[()]/g, ''));
  const br = plain.match(/\[(.*?)\]/);
  if (br) br[1].split(/;|,? or |accept |also accept /i).forEach(p => { if (!/reject|do not|prompt|before|after/i.test(p) && p.trim()) out.add(p.replace(/[()]/g, '')); });
  return [...out].map(norm).filter(Boolean);
}
function judgeOne(ansHtml, guess) {
  const g = guess.trim(); if (!g) return { d: 'reject' };
  let r; try { r = window.checkAnswer(ansHtml, g); } catch { r = { directive: 'reject' }; }
  if (r.directive === 'accept' || r.directive === 'prompt') return { d: r.directive, dp: r.directedPrompt };
  // autocorrect: closest candidate within a small edit distance, re-validated by the checker
  const ng = norm(g); if (ng.length < 3) return { d: 'reject' };
  let best = null;
  // surname rule: a full underlined person-like name ("Antonín Dvořák") also accepts the last name alone
  for (const u of (ansHtml.match(/<u>(.*?)<\/u>/g) || []).map(x => x.replace(/<[^>]+>/g, '').trim())) {
    if (!/^(\p{Lu}[\p{L}'’.-]*)( \p{Lu}[\p{L}'’.-]*){1,2}$/u.test(u)) continue;
    const last = norm(u.split(' ').pop());
    if (last.length >= 4 && lev(ng, last) <= (last.length <= 7 ? 1 : 2)) return { d: 'accept', fixed: ng === last ? undefined : last };
  }
  for (const c of candidates(ansHtml)) {
    const forms = [c]; const parts = c.split(' '); if (parts.length > 1) forms.push(parts[parts.length - 1]);
    for (const f of forms) {
      if (f.length < 3) continue;
      const d = lev(ng, f), tol = f.length <= 4 ? 0 : f.length <= 7 ? 1 : f.length <= 12 ? 2 : 3;
      if (d <= tol && (!best || d < best.d)) best = { d, f };
    }
  }
  if (best) {
    let ok; try { ok = window.checkAnswer(ansHtml, best.f).directive; } catch { ok = 'accept'; }
    if (ok === 'accept') return { d: 'accept', fixed: best.f };
    if (ok === 'prompt') return { d: 'prompt' };
  }
  return { d: 'reject' };
}


/* alias table: common shorthands players type, expanded before judging */
const ALIASES = [
  ['ww1|wwi|world war 1|world war one|first world war|great war', 'world war i'],
  ['ww2|wwii|world war 2|world war two|second world war', 'world war ii'],
  ['usa|us|u s|u s a|america|united states of america', 'united states'],
  ['uk|u k|britain|great britain', 'united kingdom'],
  ['ussr|soviet union|soviets', 'union of soviet socialist republics'],
  ['prc|mainland china', 'china'], ['drc|congo kinshasa', 'democratic republic of the congo'],
  ['fdr', 'franklin delano roosevelt'], ['jfk', 'john f kennedy'], ['lbj', 'lyndon b johnson'], ['mlk', 'martin luther king'],
  ['teddy roosevelt|tr', 'theodore roosevelt'], ['abe lincoln', 'abraham lincoln'],
  ['dna', 'deoxyribonucleic acid'], ['rna', 'ribonucleic acid'], ['atp', 'adenosine triphosphate'], ['er', 'endoplasmic reticulum'],
  ['nyc', 'new york city'], ['la', 'los angeles'], ['dc', 'washington dc'], ['nz', 'new zealand'], ['sa', 'south africa'],
  ['st', 'saint'], ['mt', 'mount'], ['ft', 'fort'], ['jr', 'junior'], ['dr', 'doctor'],
  ['shakespeare', 'william shakespeare'], ['bach', 'johann sebastian bach'], ['mozart', 'wolfgang amadeus mozart']
];
const ALIAS_MAP = new Map(); ALIASES.forEach(([ks, v]) => ks.split('|').forEach(k => ALIAS_MAP.set(k, v)));
const ROMAN = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'];
function variants(g) {
  const base = g.toLowerCase().replace(/[.]/g, '').replace(/\s+/g, ' ').trim();
  const out = new Set([g]);
  if (ALIAS_MAP.has(base)) out.add(ALIAS_MAP.get(base));
  // word-level swaps: aliases inside a longer answer, and numbers <-> roman numerals
  const words = base.split(' ');
  const swap = words.map(w => ALIAS_MAP.has(w) && w.length <= 3 ? ALIAS_MAP.get(w) : /^\d+$/.test(w) && +w <= 20 && +w > 0 ? ROMAN[+w] : ROMAN.indexOf(w) > 0 && words.length > 1 ? String(ROMAN.indexOf(w)) : w);
  out.add(swap.join(' '));
  out.add(base.replace(/^the /, ''));
  out.add(base.replace(/'s\b/g, '').replace(/s$/, '')); // plural / possessive slips
  return [...out].filter(Boolean);
}
function judge(ansHtml, guess) {
  let prompt = null;
  for (const v of variants(guess)) {
    const r = judgeOne(ansHtml, v);
    if (r.d === 'accept') return v === guess ? r : { d: 'accept', fixed: r.fixed || v };
    if (r.d === 'prompt' && !prompt) prompt = r;
  }
  return prompt || { d: 'reject' };
}
/* what the moderator would accept, for the reveal screen */
function acceptedList(ansHtml) {
  const plain = ansHtml.replace(/<[^>]+>/g, '');
  const req = (ansHtml.match(/<u>(.*?)<\/u>/g) || []).map(u => u.replace(/<[^>]+>/g, '').trim());
  const list = new Set(req.length ? req : [plain.split(/[\[(]/)[0].trim()]);
  const br = plain.match(/\[(.*?)\]/);
  if (br) br[1].split(';').forEach(cl => {
    const c = cl.trim(); if (/^(reject|do not|don't|prompt)/i.test(c)) return;
    c.replace(/^(also )?accept(ing)?\s+/i, '').replace(/^or\s+/i, '').split(/,? or |, /).forEach(p => { p = p.replace(/\s*(before|after|until|since)\b.*$/i, '').replace(/[“”"]/g, '').trim(); if (p && p.length < 60) list.add(p); });
  });
  return [...list].filter(Boolean).slice(0, 8);
}
function promptList(ansHtml) { const m = ansHtml.replace(/<[^>]+>/g, '').match(/prompt on ([^;\]]+)/i); return m ? m[1].trim() : ''; }


/* ---------- tower ranks (the tower itself is drawn in scene.js) ---------- */
const ROWS = [18, 15, 12, 10, 8, 5, 2];   // floors per rank band, 70 in all
const TOTAL_BRICKS = Scene.FLOORS;   // 70
const RANKS = ['GROUND FLOOR', 'LANDING PAD', 'CLUE CLIMBER', 'UPDRAFT RIDER', 'LEAD-IN READER', 'CLOUD WALKER', 'THE SPIRE', 'APEX'];
function rankFor(n) { if (n >= TOTAL_BRICKS) return RANKS[7]; let acc = 0; for (let r = 0; r < ROWS.length; r++) { acc += ROWS[r]; if (n < acc) return RANKS[r]; } return RANKS[7]; }
function rowOf(n) { let acc = 0; for (let r = 0; r < ROWS.length; r++) { acc += ROWS[r]; if (n < acc) return r; } return 6; }
function towerLabel(n) { return `${rankFor(n)} · ${Math.min(n, TOTAL_BRICKS)}/${TOTAL_BRICKS}`; }

/* ---------- daily bookkeeping ---------- */
function dailyResults() { return store.get('daily', {}); }
function saveDaily(idx, rec) { const d = dailyResults(); d[idx] = rec; store.set('daily', d); }
function streak() {
  const d = dailyResults(); let s = 0, i = dayIndex();
  if (!(d[i] && d[i].done && !d[i].late)) i--;
  while (i >= 0 && d[i] && d[i].done && !d[i].late) { s++; i--; }
  return s;
}
function futureDailySet() { const t = dayIndex(), s = new Set(); BANK.daily.forEach((r, i) => { if (i >= t) r.forEach(x => s.add(x)); }); return s; }

/* ---------- layout / views ---------- */
let G = null, VIEW = 'title';
let readTimer = null, graceTimer = null, rafId = null;
function clearTimers() { clearTimeout(readTimer); clearTimeout(graceTimer); cancelAnimationFrame(rafId); readTimer = graceTimer = null; }
function theme(t) { document.body.classList.toggle('unl', t === 'unl'); document.body.classList.toggle('daily', t !== 'unl'); Scene.setTheme(t === 'unl' ? 'unl' : 'daily'); AMB.theme = t === 'unl' ? 'unl' : 'daily'; ambSync(); }
function relayout() {
  const narrow = innerWidth < 700, H = innerHeight;
  if (VIEW === 'title') return Scene.setLayout('title', H * (narrow ? 0.58 : 0.66), 60);
  const top = ($('hud').getBoundingClientRect().bottom || 60) + 10;
  if (VIEW === 'results') return Scene.setLayout('results', narrow ? H * 0.34 : H * 0.86, narrow ? top + 70 : H * 0.42);
  // tower in the middle; the ground sits just above the caption card and the bee rides in the middle of the open sky
  const card = $('dock').hidden ? H * 0.75 : $('qPanel').getBoundingClientRect().top;
  const base = Math.min(H * 0.9, card - 6);
  Scene.setLayout('game', base, top + (base - top) * 0.5);
}
function setView(v) {
  VIEW = v;
  document.body.classList.toggle('view-title', v === 'title');
  $('title').hidden = v !== 'title';
  $('hud').hidden = v === 'title';
  $('dock').hidden = v !== 'game';
  $('rPanel').hidden = v !== 'results'; $('rPanel').classList.remove('landed');
  $('btnQuit').hidden = v !== 'game';
  closeMenu(); closeModal(); closePage();
  requestAnimationFrame(relayout);
}
function openMenu() { document.body.classList.add('menu'); $('scrim').hidden = false; $('menuBtn').setAttribute('aria-expanded', 'true'); }
function closeMenu() { document.body.classList.remove('menu'); $('scrim').hidden = true; $('menuBtn').setAttribute('aria-expanded', 'false'); }
function openModal(id) { closeMenu(); for (const m of document.querySelectorAll('.mview')) m.hidden = m.id !== id; $('modal').hidden = false; $('modalClose').focus(); }
function closeModal() { $('modal').hidden = true; }
function leaveGame() {
  if (G && G.mode === 'daily' && ['reading', 'grace', 'answering'].includes(G.state)) { G.log[G.i] = { idx: G.q.idx, tier: 'DEAD', pts: 0, b: null, n: G.q.N, guess: '', ...(isBonus(G.q.it) ? { bonus: true, bonusPts: 0 } : {}) }; persist(); toast('LEFT MID-TOSSUP: COUNTED AS DEAD'); }
  if (G && G.mode === 'fdaily' && G.state === 'answering') { G.log[G.i] = { idx: G.ids[G.i], tier: 'DEAD', pts: 0, guess: '', ans: null, c: 0 }; persist(); toast('LEFT MID-PROMPT: COUNTED AS NO ANSWER'); }
  clearTimers(); G = null;
}
function go(where) {
  if (where === 'daily') { if (VIEW === 'game') leaveGame(); HOME = 'buzz'; store.set('home', 'buzz'); return renderTitle(); }
  if (where === 'unl') { if (VIEW === 'game' && G && (G.mode === 'daily' || G.mode === 'fdaily')) { leaveGame(); renderTitle(); } return renderUnl(); }
  if (where === 'freq') { if (VIEW === 'game') leaveGame(); HOME = 'freq'; store.set('home', 'freq'); return renderTitle(); }
  if (where === 'archive') return openPage('archive');
  if (where === 'stats') return openPage('stats');
  if (where === 'help') return renderHelp();
}

/* ---------- round flow ---------- */
function startDaily(idx) {
  const ids = BANK.daily[idx]; if (!ids) return;
  const prev = dailyResults()[idx];
  if (prev && prev.done) return showResults({ mode: 'daily', day: idx, ...prev });
  G = { mode: 'daily', day: idx, ids, i: 0, score: 0, bricks: [], log: [], late: idx !== dayIndex() };
  if (prev && prev.log) { G.log = prev.log; G.i = prev.log.length; G.score = prev.log.reduce((a, r) => a + qbPts(r), 0); G.bricks = prev.bricks || []; }
  theme('daily');
  $('gTitle').textContent = `DAILY BUZZ #${idx + 1}${G.late ? ' · ARCHIVE' : ''}`;
  beginRound();
}
function pickUnlimited() {
  const fut = futureDailySet();
  const seen = new Set(store.get('seen', []));
  const cats = settings.cats.includes('all') ? null : new Set(settings.cats.flatMap(c => CAT_GROUPS[c]));
  const dOK = DIFFS[settings.diff].ok;
  const pool = []; ITEMS.forEach((it, i) => { if (!fut.has(i) && !isBonus(it) && (!cats || cats.has(catKey(it))) && dOK(it[4])) pool.push(i); });
  let fresh = pool.filter(i => !seen.has(i)); if (fresh.length < ROUND) { store.set('seen', []); fresh = pool; }
  const pick = [], subs = new Set();
  const order = cats ? null : ['Literature', 'History', 'Science', 'Fine Arts', ['Religion', 'Mythology', 'Philosophy', 'Social Science', 'Math/CS'], null, null];
  for (let k = 0; k < ROUND; k++) {
    let cand = fresh.filter(i => !pick.includes(i) && !subs.has(ITEMS[i][3]));
    if (order && order[k]) { const want = [].concat(order[k]); const c2 = cand.filter(i => want.includes(catKey(ITEMS[i]))); if (c2.length) cand = c2; }
    else if (order) { const wild = k === 5 && Math.random() < 0.3 ? ['Pop Culture'] : ['Literature', 'History', 'Science', 'Geography', 'Fine Arts', 'Current Events']; const c2 = cand.filter(i => wild.includes(catKey(ITEMS[i]))); if (c2.length) cand = c2; }
    if (!cand.length) cand = fresh.filter(i => !pick.includes(i)); if (!cand.length) break;
    const x = cand[Math.floor(Math.random() * cand.length)]; pick.push(x); subs.add(ITEMS[x][3]);
  }
  for (let i = pick.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pick[i], pick[j]] = [pick[j], pick[i]]; }
  store.set('seen', [...seen, ...pick].slice(-3000));
  return pick;
}
function startUnlimited() {
  const ids = pickUnlimited(); if (ids.length < ROUND) { toast('NOT ENOUGH QUESTIONS. ADD CATEGORIES.'); return; }
  const runs = store.get('unlRuns', 0) + 1; store.set('unlRuns', runs);
  G = { mode: 'unl', ids, i: 0, score: 0, bricks: [], log: [], run: runs };
  theme('unl');
  $('gTitle').textContent = `UNLIMITED · RUN ${runs}`;
  beginRound();
}
function beginRound() {
  setView('game');
  Scene.setBricks(G.bricks);
  $('towerRank').textContent = towerLabel(G.bricks.length);
  $('score').textContent = G.freq ? metersOf(G).toLocaleString() : G.score;
  nextTossup();
}
function renderPips() {
  $('pips').innerHTML = G.ids.map((_, k) => { const r = G.log[k]; const cls = ['pip']; if (r) cls.push(r.tier); else if (k === G.i) cls.push('cur'); return `<span class="${cls.join(' ')}">${r ? TIER_ICON[r.tier] : k + 1}</span>`; }).join('');
}
function nextTossup() {
  clearTimers();
  if (G.i >= G.ids.length) return finish();
  $('dock').classList.toggle('freqmode', !!G.freq);
  if (G.freq) return nextPrompt();
  const q = prep(G.ids[G.i]);
  Object.assign(G, { q, shown: 0, buzzAt: null, prompted: false, state: 'reading', guess: '', fixed: null });
  renderPips();
  $('qCat').textContent = catName(q.it).toUpperCase();
  $('qNum').textContent = `TOSSUP ${G.i + 1} OF ${G.ids.length}`;
  $('qText').innerHTML = '';
  $('btnBuzz').classList.remove('last'); $('btnBuzz').querySelector('small').textContent = 'SPACE';
  $('answerZone').hidden = true; $('reveal').hidden = true; $('buzzRow').hidden = false; $('buzzRow').classList.remove('held'); $('graceMsg').hidden = true; $('dock').classList.remove('revealing', 'bbhide'); clearTimeout(bonusHold.t);
  requestAnimationFrame(relayout);
  dealCard(false);
  readTimer = setTimeout(readWord, 800);
}
// new question: the card's contents fade up in place with a soft chime
function dealCard(freq) {
  SFX.next(G.i, freq);
  const panel = $('qPanel'); panel.classList.remove('deal'); void panel.offsetWidth; panel.classList.add('deal');
}
function readWord() {
  if (!G || G.state !== 'reading') return;
  const q = G.q;
  if (G.shown >= q.N) return startGrace();
  const w = q.words[G.shown];
  const span = document.createElement('span'); span.textContent = (G.shown ? ' ' : '') + w;
  const qt = $('qText'); qt.appendChild(span); qt.scrollTop = qt.scrollHeight; G.shown++;
  SFX.tick();
  let ms = 1000 / settings.speed;
  if (/[.?!;:]["”’)]*$/.test(w)) ms *= 1.9; else if (/,["”’)]*$/.test(w)) ms *= 1.3;
  ms *= Math.min(1.6, Math.max(0.8, w.length / 6));
  readTimer = setTimeout(readWord, ms);
}
function startGrace() {
  // last gasp: the card stays exactly as it is (no new line that would widen the buzzer column and push the text);
  // the buzzer's own label just turns into a blinking LAST CHANCE
  G.state = 'grace'; $('btnBuzz').classList.add('last'); $('btnBuzz').querySelector('small').textContent = 'LAST CHANCE';
  graceTimer = setTimeout(() => { if (G && G.state === 'grace') resolve({ tier: 'DEAD', pts: 0, bricks: 0, note: 'Nobody buzzed' }); }, GRACE_SECS * 1000);
}
function buzz() {
  if (!G || (G.state !== 'reading' && G.state !== 'grace')) return;
  clearTimers();
  G.buzzAt = G.state === 'grace' ? G.q.N + 1 : Math.max(1, G.shown);
  G.state = 'answering';
  SFX.buzz(); const b = $('btnBuzz'); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 160);
  const mark = document.createElement('span'); mark.className = 'bz'; mark.textContent = 'BUZZ'; const qt = $('qText'); qt.appendChild(mark);
  // the buzzer keeps its space (just invisible) so the question text doesn't reflow wider and jump when you buzz
  $('buzzRow').classList.add('held'); $('answerZone').hidden = false;
  requestAnimationFrame(() => { qt.scrollTop = qt.scrollHeight; }); $('promptMsg').hidden = true;
  $('ansInput').value = ''; $('ansInput').focus();
  requestAnimationFrame(relayout);
  runAnswerTimer();
}
function runAnswerTimer(fresh = true) {
  const secs = G.freq ? FREQ_SECS : ANSWER_SECS;
  if (fresh || !G.deadline) G.deadline = performance.now() + secs * 1000;
  cancelAnimationFrame(rafId);
  const bar = $('timerBar'); let lastSec = Math.ceil((G.deadline - performance.now()) / 1000);
  const step = now => {
    const left = (G.deadline - now) / 1000;
    bar.style.transform = `scaleX(${Math.max(0, Math.ceil(left * 4) / (secs * 4))})`;
    if (left <= 3 && Math.ceil(left) < lastSec) { lastSec = Math.ceil(left); SFX.timer(); }
    if (left <= 0) return submit(true);
    rafId = requestAnimationFrame(step);
  };
  rafId = requestAnimationFrame(step);
}
function submit(timedOut) {
  if (!G || G.state !== 'answering') return;
  cancelAnimationFrame(rafId);
  if (G.freq) return submitFreq(timedOut === true);
  const guess = $('ansInput').value; G.guess = (G.guess ? G.guess + ' → ' : '') + guess;
  const r = judge(G.q.it[1], guess);
  if (r.d === 'prompt' && !G.prompted) {
    G.prompted = true; $('promptMsg').hidden = false;
    $('promptMsg').textContent = r.dp ? `PROMPT: ${r.dp}` : 'PROMPT: MORE SPECIFIC?';
    $('ansInput').value = ''; $('ansInput').focus(); SFX.timer(); runAnswerTimer(); return;
  }
  if (r.d === 'accept') { G.fixed = r.fixed; resolve(scoreBuzz(G.q, G.buzzAt)); }
  else resolve({ tier: 'MISS', pts: 0, bricks: 0, note: guess.trim() ? 'Not accepted' : 'No answer' });
}
function resolve(res) {
  clearTimers();
  G.state = 'reveal';
  const q = G.q, b = G.buzzAt;
  const qt = $('qText'); qt.innerHTML = '';
  q.words.forEach((w, i) => {
    if (i === q.P && q.it[7] !== 1) { const pm = document.createElement('span'); pm.className = 'pm'; pm.textContent = '(*)'; qt.appendChild(pm); }
    const s = document.createElement('span'); s.className = (b != null ? i >= b : i >= G.shown) ? 'rest' : ''; s.textContent = (i ? ' ' : '') + w; qt.appendChild(s);
    if (b != null && i === Math.min(b, q.N) - 1) { const m = document.createElement('span'); m.className = 'bz'; m.textContent = 'BUZZ'; qt.appendChild(m); }
  });
  qt.scrollTop = 0;
  // the revealed box is short: scroll it to where the reading stopped (the BUZZ mark, or the end if nobody buzzed or you
  // buzzed on the last words), so a last-gasp buzz shows the end of the question rather than its first lines
  requestAnimationFrame(() => {
    if (qt.scrollHeight <= qt.clientHeight + 2) return;
    const m = qt.querySelector('.bz');
    qt.scrollTop = !m || b >= q.N - 1 ? qt.scrollHeight : Math.max(0, m.offsetTop - qt.offsetTop - qt.clientHeight + m.offsetHeight + 4);
  });
  // the hidden bonus question: correct answers earn twice their buzz score on top, plus bonus floors
  const bonusQ = isBonus(q.it);
  if (bonusQ && res.pts) { res.bonusPts = res.pts * 2; res.pts += res.bonusPts; res.bricks += BONUS_FLOORS; res.note = `You found the Buzzilion · +${res.bonusPts} bonus points`; }
  else if (bonusQ) res.note += ' · that was the Buzzilion';
  G.log[G.i] = { idx: q.idx, tier: res.tier, pts: res.pts, b: b ?? null, n: q.N, guess: G.guess, fixed: G.fixed || null, ...(bonusQ ? { bonus: true, bonusPts: res.bonusPts || 0 } : {}) };
  const from = G.bricks.length;
  for (let k = 0; k < res.bricks && G.bricks.length < TOTAL_BRICKS; k++) G.bricks.push(res.tier);
  const prevScore = G.score; G.score += res.pts;
  persist();
  $('answerZone').hidden = true; $('buzzRow').hidden = true; $('reveal').hidden = false; $('dock').classList.add('revealing');
  const slam = $('tierSlam'); slam.className = 'slam ' + res.tier;
  slam.innerHTML = `${TIER_LABEL[res.tier]}<small>${res.note}${res.clue ? ` · clue ${res.clue} of ${q.ends.length}` : ''}</small>`;
  void slam.offsetWidth; slam.classList.add('go');
  $('ansLine').innerHTML = sanitizeAnswer(q.it[1]);
  const acc = acceptedList(q.it[1]), pr = promptList(q.it[1]);
  $('accList').innerHTML = `<b>ACCEPTS</b>${acc.map(esc).join(' · ')}${pr ? `<b class="pr">PROMPT</b>${esc(pr)}` : ''}`;
  $('yourAns').textContent = G.guess.trim() ? `You said: ${G.guess}${G.fixed ? ` (read as "${G.fixed}")` : ''}` : '';
  $('setLine').textContent = `${q.it[5]}${String(q.it[5]).includes(q.it[6]) ? '' : ' · ' + q.it[6]}${q.it[7] === 1 ? ' · Illinois packet (no power mark, so power = first ~45% of clues)' : ''}${bonusQ ? ' · THE BUZZILION (college difficulty)' : ''}`;
  $('btnNext').textContent = G.i + 1 >= G.ids.length ? 'RESULTS ▶' : 'NEXT ▶';
  ({ ZENITH: SFX.zenith, POWER: SFX.power, UPDRAFT: SFX.deep, GLIDE: SFX.correct, LANDING: SFX.landing, BEATER: SFX.landing, MISS: SFX.wrong, DEAD: SFX.dead })[res.tier]();
  if (res.bonusPts) celebrateBonus(`+${res.bonusPts} BONUS POINTS`, res.tier);
  else if (res.pts) climbPopup('+' + res.pts, from);
  rollNumber($('score'), prevScore, G.score, 900);
  requestAnimationFrame(relayout);
  setTimeout(() => {
    const ms = Scene.setBricks(G.bricks, from);
    if (res.bonusPts) bonusHold(ms);
    SFX.climb(ms / 1000, Math.min(G.bricks.length, TOTAL_BRICKS) - Math.min(from, TOTAL_BRICKS));
    $('towerRank').textContent = towerLabel(G.bricks.length);
  }, 350);
  renderPips();
  $('btnNext').focus({ preventScroll: true });
}
// the reveal popup: points (or floors) with the altitude this answer climbed underneath
function climbPopup(big, from) {
  const p = $('popup'), up = Scene.meters(Math.min(G.bricks.length, TOTAL_BRICKS)) - Scene.meters(Math.min(from, TOTAL_BRICKS));
  p.innerHTML = `${esc(big)}${up > 0 ? `<small>▲ ${up.toLocaleString()} M</small>` : ''}`;
  p.className = 'popup'; void p.offsetWidth; p.className = 'popup go' + (up >= 900 ? ' high' : '');
}
function sanitizeAnswer(h) {
  const tmp = document.createElement('div'); tmp.textContent = h.replace(/<(\/?)(b|u|i)>/g, '\u0001$1$2\u0002').replace(/<[^>]*>/g, '');
  return tmp.innerHTML.replace(/\u0001(\/?)(b|u|i)\u0002/g, '<$1$2>');
}
function persist() { if (G && G.mode === 'daily') saveDaily(G.day, { done: false, log: G.log, bricks: G.bricks, score: G.score, late: G.late, fv: FLOORS_V }); else if (G && G.mode === 'fdaily') saveFDaily(G.day, { done: false, log: G.log, bricks: G.bricks, score: G.score, late: G.late, fv: FLOORS_V }); }
// the finished question slides out to the left, then the next one slides in from the right
function advance() {
  if (!G || G.state !== 'reveal') return;
  G.state = 'leaving';
  const panel = $('qPanel'); panel.classList.remove('deal'); void panel.offsetWidth; panel.classList.add('leave');
  setTimeout(() => { panel.classList.remove('leave'); if (!G || G.state !== 'leaving') return; G.i++; nextTossup(); }, 240);
}
function rollNumber(el, from, to, ms, prefix = '', quiet = false) {
  if (!el) return; const t0 = performance.now(); let last = 0;
  const step = now => { const p = Math.min(1, (now - t0) / ms), v = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))); el.textContent = prefix + v.toLocaleString(); if (!quiet && now - last > 45 && p < 1) { SFX.roll(); last = now; } if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------- frequency mode: name the rarest valid answer ---------- */
function fdailyResults() { return store.get('fdaily', {}); }
function saveFDaily(idx, rec) { const d = fdailyResults(); d[idx] = rec; store.set('fdaily', d); }
function startFreqDaily(idx) {
  if (!FREQ) return; const ids = FREQ.daily[idx]; if (!ids) return;
  const prev = fdailyResults()[idx];
  if (prev && prev.done) return showResults({ mode: 'fdaily', day: idx, ...prev });
  G = { mode: 'fdaily', freq: true, day: idx, ids, bonus: (FREQ.bonus && FREQ.bonus[idx]) || null, i: 0, score: 0, bricks: [], log: [], late: idx !== dayIndex() };
  if (prev && prev.log) { G.log = prev.log; G.i = prev.log.length; G.score = prev.log.reduce((a, r) => a + r.pts, 0); G.bricks = prev.bricks || []; }
  theme('daily');
  $('gTitle').textContent = `DAILY FREQUENCY #${idx + 1}${G.late ? ' · ARCHIVE' : ''}`;
  beginRound();
}
function startFreqUnl() {
  if (!FREQ) return;
  const today = new Set(FREQ.daily[dayIndex()] || []), seen = new Set(store.get('fSeen', []));
  let pool = FREQ.prompts.map((_, i) => i).filter(i => !today.has(i) && !seen.has(i));
  if (pool.length < 7) { store.set('fSeen', []); pool = FREQ.prompts.map((_, i) => i).filter(i => !today.has(i)); }
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const ids = pool.slice(0, 7); store.set('fSeen', [...seen, ...ids].slice(-200));
  const runs = store.get('fRuns', 0) + 1; store.set('fRuns', runs);
  G = { mode: 'funl', freq: true, ids, i: 0, score: 0, bricks: [], log: [], run: runs };
  theme('unl');
  $('gTitle').textContent = `FREQUENCY · RUN ${runs}`;
  beginRound();
}
function nextPrompt() {
  const P = FREQ.prompts[G.ids[G.i]];
  Object.assign(G, { fp: P, q: null, buzzAt: null, prompted: false, state: 'answering', guess: '', fixed: null, tries: [] });
  renderPips();
  $('qCat').textContent = 'FREQUENCY';
  $('qNum').textContent = `PROMPT ${G.i + 1} OF ${G.ids.length}`;
  $('qText').innerHTML = `<span class="fprompt">${esc(P[0])}</span>`;
  $('reveal').hidden = true; $('buzzRow').hidden = true; $('graceMsg').hidden = true; $('dock').classList.remove('revealing', 'bbhide'); clearTimeout(bonusHold.t);
  $('answerZone').hidden = false; $('promptMsg').hidden = true;
  $('ansInput').value = ''; $('ansInput').focus();
  requestAnimationFrame(relayout);
  dealCard(true);
  runAnswerTimer();
}
// mirrors norm() in tools/make_freq.py
function fnorm(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/’/g, "'").replace(/'s\b/g, 's').replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(the|a|an)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
function fcore(s, strip) { let x = ' ' + fnorm(s) + ' '; for (const w of strip) x = x.split(' ' + w + ' ').join(' '); return x.replace(/\s+/g, ' ').trim(); }
const PERSON_PROMPT = /\b(figure|person|people|author|writer|poet|playwright|novelist|composer|scientist|philosopher|thinker|economist|president|vice president|secretary|justice|founding|monarch|emperor|ruler|king|queen|tsar|pharaoh|leader|musician|singer|rapper|athlete|architect|mathematician|computer scientist|director|painter|artist|sculptor|photographer|filmmaker|saint|pope|theologian|explorer|inventor|general|character|hero|villain|detective|narrator|actor|actress|reformer|activist|caliph|sultan|shah)s?\b/i;
let KNOWN = null, LOWER = null;
// a word that shows up in lowercase all over the question text is an ordinary word ("children", "pigs"), not a surname
function commonWord(w) {
  if (!LOWER) { LOWER = new Map(); for (const it of ITEMS) for (const m of it[0].matchAll(/(?:^|[\s(])([a-z]{4,})(?=[\s.,;:)?!]|$)/g)) LOWER.set(m[1], (LOWER.get(m[1]) || 0) + 1); }
  return (LOWER.get(w) || 0) >= 3;
}
function knownAnswer(x) { if (!KNOWN) { KNOWN = new Set(); for (const P of FREQ.prompts) for (const a of P[2]) for (const y of a[2]) KNOWN.add(y); } return KNOWN.has(x); }
function freqMatchOne(P, guess) {
  const [, strip, ans] = P, g = fnorm(guess), c = fcore(guess, strip);
  if (!g) return null;
  for (const a of ans) if (a[2].includes(g) || a[2].includes(c)) return { a };
  // last name alone for a full name ("Brahms" for Johannes Brahms): only on prompts that ask for people, and only when it points to one answer
  const sur = !PERSON_PROMPT.test(P[0]) || c.length < 4 || commonWord(c) ? [] : ans.filter(a => { const x = fnorm(a[0]); return !/^(the|a|an) /i.test(a[0]) && x.includes(' ') && !/\b(in|and|at|on|to|for|with|from|of)\b/.test(x) && x.split(' ').pop() === c; });
  if (sur.length === 1) return { a: sur[0], fixed: sur[0][0] };
  // close typos only: never when the guess is itself a real answer somewhere (Plautus is not a typo of Plutus),
  // same first letter, similar length, same numerals, and a small edit distance (a swap of two letters counts as one)
  if (c.length < 5 || knownAnswer(g) || knownAnswer(c) || (!c.includes(' ') && commonWord(c))) return null;
  const nums = x => x.split(' ').filter(w => /^\d+$/.test(w) || ROMAN.includes(w)).join(' ');
  let best = null;
  for (const a of ans) for (const x of a[2]) {
    if (x.length < 6 || x[0] !== c[0] || Math.abs(x.length - c.length) > (x.length >= 11 ? 2 : 1) || nums(x) !== nums(c)) continue;
    const d = dlev(c, x), tol = x.length <= 6 ? 0 : x.length <= 11 ? 1 : 2;
    if (d === 1 && x.length <= 7 && c.length === x.length && lev(c, x) === 1) continue;   // one swapped letter in a short name is usually a different name (Ronaldo/Rinaldo)
    if (d <= tol && (!best || d < best.d)) best = { d, a };
  }
  return best ? { a: best.a, fixed: best.a[0] } : null;
}
function freqMatch(P, guess) { for (const v of variants(guess)) { const r = freqMatchOne(P, v); if (r) return r; } return null; }
function scoreFreq(P, a) {
  const ans = P[2], max = ans[0][1], min = ans[ans.length - 1][1], c = a[1];
  const rank = ans.findIndex(x => x[1] === c) + 1, n = ans.length;
  const note = `#${rank} most common of ${n} answers`;   // the count itself is on the answer line
  if (c === min) return { tier: 'ZENITH', pts: 6000, bricks: GAIN.ZENITH, note: `The rarest answer on the list (of ${n})` };
  const f = max > 1 ? 1 - Math.log(c) / Math.log(max) : 1, pts = Math.min(5000, r10(200 + 4800 * f));
  if (f >= 0.7) return { tier: 'POWER', pts, bricks: GAIN.POWER, note };
  if (f >= 0.45) return { tier: 'UPDRAFT', pts, bricks: GAIN.UPDRAFT, note };
  if (f >= 0.2) return { tier: 'GLIDE', pts, bricks: GAIN.GLIDE, note };
  return { tier: 'LANDING', pts, bricks: GAIN.LANDING, note };
}
function submitFreq(timedOut) {
  const guess = $('ansInput').value.trim();
  const m = guess ? freqMatch(G.fp, guess) : null;
  if (m) { G.guess = guess; G.fixed = m.fixed && fnorm(m.fixed) !== fnorm(guess) ? m.fixed : null; return resolveFreq(scoreFreq(G.fp, m.a), m.a); }
  if (!timedOut) { // no sting in Frequency: a miss just bounces and the clock keeps running
    if (guess) { G.tries.push(guess); SFX.wrong(); $('promptMsg').hidden = false; $('promptMsg').textContent = `"${guess}" ISN'T ON THE LIST · TRY ANOTHER`; }
    $('ansInput').value = ''; $('ansInput').focus(); runAnswerTimer(false); return;
  }
  G.guess = guess || G.tries[G.tries.length - 1] || '';
  resolveFreq({ tier: 'DEAD', pts: 0, bricks: 0, note: G.tries.length ? `Out of time · ${G.tries.length} guess${G.tries.length > 1 ? 'es' : ''} not on the list` : 'Out of time' }, null);
}
function resolveFreq(res, a) {
  clearTimers(); G.state = 'reveal';
  const P = G.fp, ans = P[2];
  $('qText').innerHTML = `<span class="fprompt">${esc(P[0])}</span>`;
  // One in a Buzzilion: the Daily Frequency hides one secret rare answer in one prompt
  const bonusP = G.mode === 'fdaily' && G.bonus && G.bonus[0] === G.i, bonusHit = bonusP && a && a[0] === G.bonus[1];
  if (bonusHit) { res.bonusPts = 2; res.bricks += BONUS_FLOORS; res.note = `The hidden One in a Buzzilion answer · +${BONUS_FLOORS} bonus floors`; }
  G.log[G.i] = { idx: G.ids[G.i], tier: res.tier, pts: res.pts, guess: G.guess, ans: a ? a[0] : null, c: a ? a[1] : 0, tries: G.tries.length ? G.tries : undefined, ...(bonusP ? { bonus: true, bonusPts: res.bonusPts || 0, secret: G.bonus[1] } : {}) };
  const from = G.bricks.length;
  for (let k = 0; k < res.bricks && G.bricks.length < TOTAL_BRICKS; k++) G.bricks.push(res.tier);
  const prevScore = G.score; G.score += res.pts;
  persist();
  $('answerZone').hidden = true; $('buzzRow').hidden = true; $('reveal').hidden = false; $('dock').classList.add('revealing');
  const slam = $('tierSlam'); slam.className = 'slam ' + res.tier;
  slam.innerHTML = `${res.tier === 'ZENITH' ? 'RAREST!' : TIER_LABEL[res.tier]}<small>${esc(res.note)}</small>`;
  void slam.offsetWidth; slam.classList.add('go');
  $('ansLine').innerHTML = a ? `<b>${esc(a[0])}</b> · in ${a[1]} QBReader question${a[1] === 1 ? '' : 's'}` : 'No answer counted';
  $('accList').innerHTML = '';   // the full answer board stays hidden until the results screen
  $('yourAns').textContent = (G.tries.length ? `Bounced: ${G.tries.join(', ')} · ` : '') + (a ? `You said: ${G.guess}${G.fixed ? ` (read as "${G.fixed}")` : ''}` : '');
  $('setLine').textContent = 'Counts = QBReader tossups and bonuses that mention it. Full board on the Answers screen.';
  $('btnNext').textContent = G.i + 1 >= G.ids.length ? 'RESULTS ▶' : 'NEXT ▶';
  ({ ZENITH: SFX.zenith, POWER: SFX.power, UPDRAFT: SFX.deep, GLIDE: SFX.correct, LANDING: SFX.landing, MISS: SFX.wrong, DEAD: SFX.dead })[res.tier]();
  if (res.bonusPts) celebrateBonus(`+${BONUS_FLOORS} BONUS FLOORS`, res.tier);
  else if (res.bricks) climbPopup(`+${Math.min(G.bricks.length, TOTAL_BRICKS) - Math.min(from, TOTAL_BRICKS)} FLOORS`, from);
  rollNumber($('score'), Scene.meters(Math.min(from, TOTAL_BRICKS)), metersOf(G), 900);
  requestAnimationFrame(relayout);
  setTimeout(() => {
    const ms = Scene.setBricks(G.bricks, from);
    if (res.bonusPts) bonusHold(ms);
    SFX.climb(ms / 1000, Math.min(G.bricks.length, TOTAL_BRICKS) - Math.min(from, TOTAL_BRICKS));
    $('towerRank').textContent = towerLabel(G.bricks.length);
  }, 350);
  renderPips();
  $('btnNext').focus({ preventScroll: true });
}
/* the hidden bonus question landed: full-screen "one in a buzzilion" moment */
// same moment for every tier, but it grows with the buzz: a Landing gets a clean flash, a Zenith gets the works
const BB_LEVEL = { LANDING: 1, GIVEAWAY: 1, BEATER: 1, GLIDE: 2, UPDRAFT: 3, DEEP: 3, POWER: 4, ZENITH: 5 };
const BB_TIER = { 1: 'ON THE GIVEAWAY', 2: 'GLIDE', 3: 'UPDRAFT', 4: 'POWERED', 5: 'ZENITH' };
function celebrateBonus(label, tier) {
  const el = $('bigBonus'); if (!el) return;
  const lv = BB_LEVEL[tier] || 1;
  if ($('bbKick')) $('bbKick').textContent = G && G.freq ? (lv === 5 ? '◆ RAREST AND SECRET ◆' : '◆ SECRET ANSWER FOUND ◆') : lv >= 4 ? `◆ ${BB_TIER[lv]} BUZZILION ◆` : '◆ YOU FOUND THE BUZZILION ◆';
  $('bbPts').textContent = label;
  el.className = 'bigbonus lv' + lv; el.style.setProperty('--bbout', (2.6 + lv * 0.3).toFixed(1) + 's');
  const sp = $('bbSpark'); sp.innerHTML = '';
  for (let k = 0; k < 16 + lv * 14; k++) { const s = document.createElement('i'); s.style.left = Math.random() * 100 + '%'; s.style.top = Math.random() * 100 + '%'; s.style.animationDelay = (Math.random() * 1.2).toFixed(2) + 's'; s.style.background = ['#ffec27', '#ff77a8', '#29adff', '#fff1e8', '#2ee6c9'][k % 5]; sp.appendChild(s); }
  $('dock').classList.add('bbhide'); celebrateBonus.end = performance.now() + (3 + lv * 0.3) * 1000;
  el.hidden = false; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  SFX.bonus(lv);
  clearTimeout(celebrateBonus.t); celebrateBonus.t = setTimeout(() => { el.hidden = true; el.classList.remove('go'); }, (3 + lv * 0.3) * 1000);
}
// the answer card fades out while the Buzzilion celebration plays and the bee climbs, then fades back in
function bonusHold(climbMs) {
  const until = Math.max(celebrateBonus.end || 0, performance.now() + climbMs + 500);
  clearTimeout(bonusHold.t);
  bonusHold.t = setTimeout(() => $('dock').classList.remove('bbhide'), Math.max(0, until - performance.now()));
}
/* ---------- results ---------- */
function finish() {
  clearTimers(); G.state = 'done';
  const rank = rankFor(G.bricks.length);
  if (G.mode === 'daily') saveDaily(G.day, { done: true, log: G.log, bricks: G.bricks, score: G.score, late: G.late, rank, fv: FLOORS_V });
  else if (G.mode === 'fdaily') saveFDaily(G.day, { done: true, log: G.log, bricks: G.bricks, score: G.score, late: G.late, rank, fv: FLOORS_V });
  else {
    // a run's best is its altitude in both games (Unlimited keeps its old points best too, just not on show)
    if (G.mode === 'unl') { const p = recScore(G); if (p > store.get('unlBest15', 0)) store.set('unlBest15', p); }
    const k = G.mode === 'funl' ? 'fBestM' : 'unlBestM', v = metersOf(G), best = store.get(k, 0); if (v > best) store.set(k, v); G.newBest = v > best;
  }
  if (G.freq) return showResults(G, true);
  const st = store.get('stats', { tossups: 0, tiers: {}, cats: {} });
  G.log.forEach(r => { st.tossups++; st.tiers[r.tier] = (st.tiers[r.tier] || 0) + 1; const c = catName(ITEMS[r.idx]); st.cats[c] = st.cats[c] || { n: 0, ok: 0, pts: 0 }; st.cats[c].n++; if (r.pts) st.cats[c].ok++; st.cats[c].pts += r.pts; });
  store.set('stats', st);
  showResults(G, true);
}
function rScoreRoll(R, ms) { if (R.freq) { $('rScore').textContent = `${R.log.filter(r => r.ans).length}/${R.log.length}`; return; } rollNumber($('rScore'), 0, recScore(R), ms); }
function modeTitle(R) { return { daily: `DAILY BUZZ #${R.day + 1}`, fdaily: `DAILY FREQUENCY #${R.day + 1}`, funl: `FREQUENCY · RUN ${R.run}`, unl: `UNLIMITED · RUN ${R.run}` }[R.mode]; }
let LASTR = null;
function showResults(R, live) {
  LASTR = R;
  const isDaily = R.mode === 'daily' || R.mode === 'fdaily';
  R.freq = R.mode === 'fdaily' || R.mode === 'funl';
  theme(isDaily ? 'daily' : 'unl');
  setView('results');
  $('gTitle').textContent = modeTitle(R);
  $('pips').innerHTML = R.log.map(r => `<span class="pip ${r.tier}">${TIER_ICON[r.tier]}</span>`).join('');
  const RS = recScore(R);
  $('score').textContent = R.freq ? RS.toLocaleString() : RS;
  $('rScoreLab').textContent = R.freq ? 'ANSWERED' : 'POINTS';
  const n = Math.min(R.bricks.length, TOTAL_BRICKS);
  $('towerRank').textContent = towerLabel(n);
  $('rKicker').textContent = isDaily ? `${modeTitle(R)} · ${dateOf(R.day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()}${R.late ? ' · ARCHIVE' : ''}` : `${modeTitle(R)}${R.newBest ? ' · NEW BEST!' : ''}`;
  $('rRank').textContent = rankFor(n) + (n >= TOTAL_BRICKS ? '!' : '');
  $('rAlt').textContent = '0';
  $('rScore').textContent = '0';
  $('rFloors').textContent = `${n}/${TOTAL_BRICKS}`;
  $('rPowers').textContent = R.log.filter(r => R.freq ? r.tier === 'ZENITH' : isPower(r.tier)).length;
  $('rPowLab').textContent = R.freq ? 'RAREST' : 'POWERS';
  $('rTiles').innerHTML = R.log.map(r => `<span class="pip ${r.tier}${r.bonus ? ' bonusq' + (r.bonusPts ? ' hit' : '') : ''}">${TIER_ICON[r.tier]}<small>${r.bonus ? '◆' : TIER_SHORT[r.tier]}</small></span>`).join('');
  $('btnAns').textContent = 'ANSWERS ▶';
  $('btnAgain').hidden = isDaily;
  $('btnRUnl').hidden = R.mode === 'unl' || R.freq;
  $('btnAgain').textContent = R.mode === 'funl' ? 'NEW RUN ◆' : 'NEW RUN';
  $('shareLabel').textContent = 'SHARE CLIMB';
  const bq = R.log.find(r => r.bonus);
  $('rFoot').innerHTML = (bq ? (R.freq ? `◆ ONE IN A BUZZILION ANSWER WAS ${esc(bq.secret || '')} (#${R.log.indexOf(bq) + 1})` : `◆ THE BUZZILION WAS #${R.log.indexOf(bq) + 1}`) + `: <b>${bq.bonusPts ? (R.freq ? `+${BONUS_FLOORS} FLOORS` : `+${qbPts(bq) / 3 * 2} POINTS`) : 'MISSED'}</b><br>` : '') + (R.mode === 'daily' ? `STREAK <b>${streak()}</b> · NEXT BUZZ IN <b>${countdown()}</b>` : R.mode === 'fdaily' ? `NEXT FREQUENCY IN <b>${countdown()}</b>` : `BEST RUN <b>${store.get(R.mode === 'funl' ? 'fBestM' : 'unlBestM', 0).toLocaleString()} M</b>`);
  const tiles = [...$('rTiles').children];
  tiles.forEach((el, i) => setTimeout(() => { el.classList.add('in'); SFX.tile(i); }, 250 + i * 110));
  const t0 = 250 + tiles.length * 110 + 250, same = Scene.bricks() === R.bricks.slice(0, TOTAL_BRICKS).join(',');
  if (live || same) {
    // the tower already shows this climb (you just played it, or it's today's on the title screen): keep it lit and just count up
    if (!live) Scene.setBricks(R.bricks);
    setTimeout(() => {
      if (VIEW !== 'results') return;
      const ms = 1400;
      rScoreRoll(R, ms); rollNumber($('rAlt'), 0, Scene.meters(n), ms, '', true);
      setTimeout(() => { if (VIEW === 'results') { $('rPanel').classList.add('landed'); if (live) SFX.fanfare(); } }, ms + 100);
    }, t0 - 300);
  } else {
    // a different day's climb: glide the bee down to the meadow, then ride it up
    Scene.setBricks([], 'down');
    setTimeout(() => {
      if (VIEW !== 'results') return;
      const ms = Scene.setBricks(R.bricks, 0);
      SFX.climb(ms / 1000, n);
      rScoreRoll(R, Math.max(900, ms)); rollNumber($('rAlt'), 0, Scene.meters(n), Math.max(900, ms), '', true);
      setTimeout(() => { if (VIEW === 'results') { $('rPanel').classList.add('landed'); } }, ms + 100);
    }, t0);
  }
  G = R;
}
function shareText(R) {
  const head = { daily: `Buzzilion Daily #${R.day + 1}`, fdaily: `Buzzilion Frequency #${R.day + 1}`, funl: 'Buzzilion Frequency', unl: 'Buzzilion Unlimited' }[R.mode];
  const tw = Math.min(R.bricks.length, TOTAL_BRICKS);
  return `${head} 🐝\n${fmtScore(R).toLowerCase()} · ${rankFor(R.bricks.length)} (${tw}/${TOTAL_BRICKS})\n${R.log.map(r => r.bonus && r.bonusPts ? '💎' : SHARE_ICON[r.tier]).join('')}\n${R.freq ? `${R.log.filter(r => r.tier === 'ZENITH').length} rarest-possible answers` : `${R.log.filter(r => isPower(r.tier)).length} powers`}${R.log.some(r => r.bonus && r.bonusPts) ? ' · 💎 one in a buzzilion' : ''}${R.mode === 'daily' ? ` · streak ${streak()}` : ''}`;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- title + panels ---------- */
const CAT_GROUPS = { all: [], lit: ['Literature'], hist: ['History'], sci: ['Science'], mathcs: ['Math/CS'], arts: ['Fine Arts'], rmpss: ['Religion', 'Mythology', 'Philosophy', 'Social Science'], geo: ['Geography', 'Current Events', 'Other Academic'], pop: ['Pop Culture'] };
const CAT_NAMES = { all: 'EVERYTHING', lit: 'LITERATURE', hist: 'HISTORY', sci: 'SCIENCE', mathcs: 'MATH · COMP SCI', arts: 'FINE ARTS', rmpss: 'RELIGION · MYTH · PHIL · SOC SCI', geo: 'GEO · CURRENT EVENTS', pop: 'POP CULTURE' };
const DIFFS = { mixed: { name: 'REGULAR + HARD', ok: d => d === 3 || d === 4 }, all: { name: 'ALL HS', ok: () => true }, easy: { name: 'EASY', ok: d => d <= 2 }, reg: { name: 'REGULAR', ok: d => d === 3 }, hard: { name: 'HARD', ok: d => d === 4 }, nats: { name: 'NATIONALS', ok: d => d >= 5 } };
function countdown() { const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), s = Math.max(0, Math.floor((next - now) / 1000)); return `${Math.floor(s / 3600)}H ${String(Math.floor(s / 60) % 60).padStart(2, '0')}M`; }
let HOME = store.get('home', 'buzz') === 'freq' && FREQ ? 'freq' : 'buzz';
function setHome(h) { HOME = h; store.set('home', h); renderTitle(); }
function renderTitle() {
  if (G && VIEW === 'game') leaveGame();
  G = null; theme('daily'); setView('title');
  document.body.classList.toggle('home-freq', HOME === 'freq');
  if (HOME === 'freq') return renderFreqTitle();
  $('tSub').textContent = 'THE DAILY BUZZ'; $('tTag').textContent = '7 tossups · buzz early · climb higher';
  $('btnMode').textContent = 'FREQUENCY ◆'; $('btnTUnl').textContent = 'UNLIMITED ∞';
  const t = dayIndex(), rec = dailyResults()[t], has = !!BANK.daily[t];
  Scene.setBricks(rec ? rec.bricks || [] : []);
  $('tDaily').textContent = has ? `BUZZ #${t + 1} · ${tiltFor(t).toUpperCase()}` : '';
  $('btnStart').disabled = !has;
  $('startLabel').textContent = !has ? 'COME BACK SOON' : rec && rec.done ? 'SEE TODAY\'S CLIMB' : rec && rec.log && rec.log.length ? `CONTINUE ${rec.log.length}/7` : 'BEGIN CLIMB';
  const played = Object.values(dailyResults()).filter(r => r.done);
  const best = played.reduce((a, r) => Math.max(a, recScore(r)), 0);
  $('tInfo').innerHTML = rec && rec.done ? `TODAY <b>${fmtScore(rec)}</b> · STREAK <b>${streak()}</b> · NEXT IN <b>${countdown()}</b>` : `STREAK <b>${streak()}</b> · BEST <b>${best} PTS</b> · NEW BUZZ IN <b>${countdown()}</b>`;
  $('navDaily').textContent = has ? `#${t + 1} · ${rec && rec.done ? 'done today' : 'ready'}` : '';
  const fr = FREQ && fdailyResults()[t];
  $('navFreq').textContent = FREQ && FREQ.daily[t] ? `daily #${t + 1} · ${fr && fr.done ? fmtScore({ ...fr, freq: true }).toLowerCase() : 'ready'}` : 'name the rarest answer';
}
function renderFreqTitle() {
  const t = dayIndex(), rec = fdailyResults()[t], has = !!FREQ.daily[t];
  $('tSub').textContent = 'THE DAILY FREQUENCY'; $('tTag').textContent = '7 prompts · name the rarest answer · climb higher';
  $('btnMode').textContent = 'DAILY BUZZ ▲'; $('btnTUnl').textContent = 'ENDLESS ◆';
  Scene.setBricks(rec ? rec.bricks || [] : []);
  $('tDaily').textContent = has ? `FREQUENCY #${t + 1}` : '';
  $('btnStart').disabled = !has;
  $('startLabel').textContent = !has ? 'COME BACK SOON' : rec && rec.done ? 'SEE TODAY\'S CLIMB' : rec && rec.log && rec.log.length ? `CONTINUE ${rec.log.length}/${FREQ.daily[t].length}` : 'BEGIN CLIMB';
  const best = Object.values(fdailyResults()).filter(r => r.done).reduce((a, r) => Math.max(a, metersOf(r)), 0);
  $('tInfo').innerHTML = rec && rec.done ? `TODAY <b>${fmtScore({ ...rec, freq: true })}</b> · NEXT IN <b>${countdown()}</b>` : `BEST DAILY <b>${best.toLocaleString()} M</b> · BEST RUN <b>${store.get('fBestM', 0).toLocaleString()} M</b> · NEW SET IN <b>${countdown()}</b>`;
  $('navFreq').textContent = has ? `daily #${t + 1} · ${rec && rec.done ? fmtScore({ ...rec, freq: true }).toLowerCase() : 'ready'}` : 'name the rarest answer';
  const dr = dailyResults()[t];
  $('navDaily').textContent = BANK.daily[t] ? `#${t + 1} · ${dr && dr.done ? 'done today' : 'ready'}` : '';
}
function renderUnl() {
  $('unlBest').textContent = `${store.get('unlBestM', 0).toLocaleString()} M`;
  $('catChips').innerHTML = Object.keys(CAT_NAMES).map(k => `<button class="chip${settings.cats.includes(k) ? ' on' : ''}" data-cat="${k}">${CAT_NAMES[k]}</button>`).join('');
  $('diffChips').innerHTML = Object.keys(DIFFS).map(k => `<button class="chip${settings.diff === k ? ' on' : ''}" data-diff="${k}">${DIFFS[k].name}</button>`).join('');
  openModal('mUnl');
}
/* ---------- full-screen pages: archive and stats ---------- */
let PAGE = null;
const TIER_ROWS = {
  buzz: [['ZENITH', 'ZENITH', ['ZENITH']], ['POWER', 'POWER', ['POWER']], ['UPDRAFT', 'UPDRAFT', ['UPDRAFT', 'DEEP']], ['GLIDE', 'GLIDE', ['GLIDE']], ['LANDING', 'LANDING', ['LANDING', 'GIVEAWAY', 'BEATER']], ['MISS', 'STUNG', ['MISS']], ['DEAD', 'NO BUZZ', ['DEAD']]],
  freq: [['ZENITH', 'RAREST', ['ZENITH']], ['POWER', 'POWER', ['POWER']], ['UPDRAFT', 'UPDRAFT', ['UPDRAFT']], ['GLIDE', 'GLIDE', ['GLIDE']], ['LANDING', 'LANDING', ['LANDING']], ['DEAD', 'NO ANSWER', ['DEAD', 'MISS']]],
};
function openPage(kind, tab, R) {
  closeMenu(); closeModal();
  PAGE = { kind, tab: tab || (HOME === 'freq' ? 'freq' : 'buzz'), R };
  renderPage();
  const pg = $('page'); pg.hidden = false; pg.classList.remove('in'); void pg.offsetWidth; pg.classList.add('in');
  document.body.classList.add('paged'); $('pageBody').scrollTop = 0; $('pageBack').focus({ preventScroll: true });
}
function closePage() { if ($('page').hidden) return; $('page').hidden = true; document.body.classList.remove('paged'); PAGE = null; }
function dayCard(i, r, sched, isF, t) {
  const n = sched[i].length, log = (r && r.log) || [];
  const pips = Array.from({ length: n }, (_, k) => { const x = log[k]; return `<i class="mp${x ? ' ' + x.tier : ''}${x && x.bonus && x.bonusPts ? ' gem' : ''}"></i>`; }).join('');
  const d = dateOf(i), date = `${d.toLocaleDateString(undefined, { weekday: 'short' })} · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`.toUpperCase();
  const state = r && r.done ? 'done' : log.length ? 'part' : 'open';
  const big = state === 'done' ? fmtScore({ ...r, freq: isF }) : state === 'part' ? `CONTINUE ${log.length}/${n}` : i === t ? 'PLAY TODAY ▶' : 'PLAY ▶';
  const sub = state === 'done' ? (r.rank || rankFor(Math.min((r.bricks || []).length, TOTAL_BRICKS))) + (r.late ? ' · LATE' : '') : isF ? `${n} PROMPTS` : tiltFor(i).toUpperCase();
  return `<button class="acard ${state}${i === t ? ' today' : ''}" data-aday="${i}"><span class="ahead"><span class="anum">#${i + 1}</span><span class="adate">${date}</span></span><span class="apips">${pips}</span><b class="ascore">${big}</b><small class="asub">${esc(sub)}</small></button>`;
}
function tiles(list) { return `<div class="ptiles">${list.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>`; }
function maxStreak(rec) { let best = 0, cur = 0; const keys = Object.keys(rec).map(Number).sort((a, b) => a - b); let prev = -2; for (const i of keys) { const r = rec[i]; if (r && r.done && !r.late) { cur = i === prev + 1 ? cur + 1 : 1; prev = i; best = Math.max(best, cur); } } return best; }
function renderPage() {
  const { kind, tab } = PAGE, isF = tab === 'freq', t = dayIndex();
  $('pageTitle').textContent = kind === 'archive' ? 'ARCHIVE ↺' : kind === 'stats' ? 'STATS ★' : 'ANSWERS';
  $('page').classList.toggle('answers', kind === 'answers');
  if (kind === 'answers') return renderAnswers(PAGE.R);
  document.querySelectorAll('[data-ptab]').forEach(b => { const on = b.dataset.ptab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  $('page').classList.toggle('freq', isF);
  const sched = isF ? (FREQ ? FREQ.daily : []) : BANK.daily, rec = isF ? fdailyResults() : dailyResults();
  const days = []; for (let i = Math.min(t, sched.length - 1); i >= 0; i--) if (sched[i]) days.push(i);
  const done = days.filter(i => rec[i] && rec[i].done), scores = done.map(i => recScore({ ...rec[i], freq: isF }));
  const best = scores.length ? Math.max(...scores) : 0, avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const bonusLogs = done.map(i => (rec[i].log || []).find(x => x.bonus)).filter(Boolean), bonusHit = bonusLogs.filter(x => x.bonusPts).length;
  let html = '';
  if (kind === 'archive') {
    html += tiles([[`${done.length}<small>/${days.length}</small>`, 'PLAYED'], [`${best.toLocaleString()}<small>${isF ? ' M' : ' PTS'}</small>`, 'BEST'], [`${avg.toLocaleString()}<small>${isF ? ' M' : ' PTS'}</small>`, 'AVERAGE'], isF ? [`${bonusHit}`, 'BUZZILIONS FOUND'] : [streak(), 'STREAK']]);
    html += `<p class="plede">${isF ? 'Every Daily Frequency so far. Play any you missed: same 7 prompts everyone got that day, secret answer included.' : 'Every Daily Buzz so far. Play any you missed. Archive plays count for your record but not your streak.'}</p>`;
    let month = '';
    for (const i of days) {
      const m = dateOf(i).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }).toUpperCase();
      if (m !== month) { html += `${month ? '</div>' : ''}<h3 class="pmonth">${m}</h3><div class="agrid">`; month = m; }
      html += dayCard(i, rec[i], sched, isF, t);
    }
    if (month) html += '</div>';
    if (!days.length) html += '<p class="plede">The archive fills up as days go by.</p>';
  } else {
    // tier counts: Daily Buzz uses the lifetime tally (dailies + unlimited); Frequency adds up its daily logs
    const T = {};
    if (isF) done.forEach(i => (rec[i].log || []).forEach(x => { T[x.tier] = (T[x.tier] || 0) + 1; }));
    else Object.assign(T, (store.get('stats', { tiers: {} }).tiers) || {});
    const rows = TIER_ROWS[tab].map(([cls, lab, ks]) => [cls, lab, ks.reduce((a, k) => a + (T[k] || 0), 0)]), tot = rows.reduce((a, r) => a + r[2], 0), mx = Math.max(1, ...rows.map(r => r[2]));
    html += tiles(isF
      ? [[done.length, 'DAILIES'], [`${best.toLocaleString()}<small> M</small>`, 'BEST DAILY'], [`${avg.toLocaleString()}<small> M</small>`, 'AVERAGE'], [`${store.get('fBestM', 0).toLocaleString()}<small> M</small>`, 'BEST ENDLESS'], [T.ZENITH || 0, 'RAREST ANSWERS'], [`${bonusHit}<small>/${bonusLogs.length}</small>`, 'BUZZILIONS FOUND']]
      : [[done.length, 'DAILIES'], [streak(), 'STREAK'], [maxStreak(rec), 'MAX STREAK'], [`${best}<small> PTS</small>`, 'BEST DAILY'], [`${avg}<small> PTS</small>`, 'AVERAGE'], [`${bonusHit}<small>/${bonusLogs.length}</small>`, 'BUZZILIONS']]);
    html += `<div class="pcols"><section class="psec"><h3>${isF ? 'HOW RARE YOU GO' : 'HOW YOU BUZZ'}<small>${tot} ${isF ? 'prompts' : 'tossups'}</small></h3>${rows.map(([cls, lab, n]) => `<div class="hbar"><span>${lab}</span><i><em class="${cls}" style="width:${(100 * n / mx).toFixed(1)}%"></em></i><b>${n}</b></div>`).join('')}</section>`;
    const last = []; for (let i = t; i >= 0 && last.length < 14; i--) if (sched[i]) last.unshift(i);
    // both games chart altitude by day: points top out at a few hundred a day, metres tell the story better
    const sc = i => rec[i] && rec[i].done ? metersOf(rec[i]) : 0, lmx = Math.max(1, ...last.map(sc));
    html += `<section class="psec"><h3>ALTITUDE BY DAY<small>your last ${last.length === 1 ? 'daily' : last.length + ' dailies'}</small></h3><div class="cols">${last.map(i => { const v = sc(i); return `<div class="col${v ? '' : ' none'}${i === t ? ' today' : ''}" title="#${i + 1}: ${v ? v.toLocaleString() : 'not played'}"><b>${v ? v.toLocaleString() + 'm' : '–'}</b><i style="height:${v ? Math.max(4, 82 * v / lmx).toFixed(1) : 0}%"></i><span>#${i + 1}</span></div>`; }).join('')}</div></section></div>`;
    if (isF) {
      const finds = []; done.forEach(i => (rec[i].log || []).forEach(x => { if (x.ans && FREQ.prompts[x.idx]) finds.push([x.c, x.ans, FREQ.prompts[x.idx][0]]); }));
      finds.sort((a, b) => a[0] - b[0]);
      html += `<section class="psec"><h3>YOUR RAREST FINDS</h3>${finds.length ? `<table class="ptable"><tr><th>ANSWER</th><th>PROMPT</th><th>MENTIONS</th></tr>${finds.slice(0, 8).map(f => `<tr><td><b>${esc(f[1])}</b></td><td>${esc(f[2])}</td><td>${f[0]}</td></tr>`).join('')}</table>` : '<p class="plede">Play a Daily Frequency to start your list.</p>'}</section>`;
    } else {
      const st = store.get('stats', { tossups: 0, tiers: {}, cats: {} });
      const cats = Object.entries(st.cats || {}).sort((a, b) => b[1].n - a[1].n);
      html += `<section class="psec"><h3>BY CATEGORY<small>tossups heard · right</small></h3>${cats.length ? cats.map(([c, v]) => { const pct = Math.round(100 * v.ok / v.n); return `<div class="hbar cat"><span>${esc(c)}</span><i><em style="width:${pct}%"></em></i><b>${pct}%</b><small>${v.n} heard</small></div>`; }).join('') : '<p class="plede">Play a round to see category stats.</p>'}</section>`;
      html += `<p class="plede">Unlimited: <b>${store.get('unlRuns', 0)}</b> runs · best run <b>${store.get('unlBestM', 0).toLocaleString()} m</b></p>`;
    }
  }
  $('pageBody').innerHTML = html;
}
function tierChip(t, label) { return `<span class="tchip ${t}">${label || (t === 'ZENITH' && PAGE && PAGE.tab === 'freq' ? 'RAREST' : TIER_LABEL[t])}</span>`; }
function renderAnswers(R) {
  const head = `<div class="anshead"><b>${esc(modeTitle(R))}</b><span>${fmtScore(R)} · ${rankFor(Math.min(R.bricks.length, TOTAL_BRICKS))}</span></div>`;
  if (!R.freq) {
    $('pageBody').innerHTML = head + R.log.map((r, k) => {
      const q = prep(r.idx), it = q.it, b = r.b;
      const txt = q.words.map((w, i) => `${i === q.P && it[7] !== 1 ? '<span class="pm">(*)</span> ' : ''}<span${b != null && i >= b ? ' class="rest"' : ''}>${esc(w)}</span>${b != null && i === Math.min(b, q.N) - 1 ? ' <span class="bz">BUZZ</span>' : ''}`).join(' ');
      return `<article class="acardx${r.bonus ? ' bonus' : ''}">
        <header><span class="anum">${k + 1}</span><span class="acat">${esc(catName(it))}${r.bonus ? ' · <em>◆ BUZZILION</em>' : ''}</span>${tierChip(r.tier)}<b class="apts">${qbPts(r) ? '+' + qbPts(r) : '0'}</b></header>
        <div class="aline">${sanitizeAnswer(it[1])}</div>
        <p class="ayou">${r.guess && r.guess.trim() ? `You said <b>${esc(r.guess)}</b>${r.fixed ? ` (read as "${esc(r.fixed)}")` : ''}` : 'No answer given'}${b != null ? ` · buzzed at word ${Math.min(b, q.N)} of ${q.N}` : ''}</p>
        <details><summary>READ THE TOSSUP</summary><p class="atext">${txt}</p><small>${esc(String(it[5]))}${String(it[5]).includes(it[6]) ? '' : ' · ' + esc(String(it[6]))}</small></details>
      </article>`;
    }).join('');
    return;
  }
  $('pageBody').innerHTML = head + `<p class="plede">Every answer on each list, with how many QBReader tossups and bonuses mention it and the tier it would have scored. Search to check any answer.</p>` + R.log.map((r, k) => {
    const P = FREQ.prompts[r.idx]; if (!P) return '';
    return `<article class="acardx freq${r.bonus ? ' bonus' : ''}" data-fk="${k}">
      <header><span class="anum">${k + 1}</span><span class="acat">${esc(P[0])}</span>${tierChip(r.tier)}</header>
      <p class="ayou">${r.ans ? `You said <b>${esc(r.ans)}</b> · in ${r.c} question${r.c === 1 ? '' : 's'} · #${P[2].findIndex(x => x[1] === r.c) + 1} most common of ${P[2].length}` : 'No answer counted'}${r.tries ? ` · bounced: ${r.tries.map(esc).join(', ')}` : ''}</p>
      ${r.bonus ? `<p class="asecret">◆ SECRET ANSWER: <b>${esc(r.secret)}</b> ${r.bonusPts ? '· FOUND IT!' : '· missed'}</p>` : ''}
      <input class="fsearch" type="search" placeholder="Search all ${P[2].length} answers" aria-label="Search answers for ${esc(P[0])}" autocomplete="off">
      <ol class="fboardx">${boardRows(P, r, '')}</ol>
    </article>`;
  }).join('');
}
function boardRows(P, r, qry) {
  const g = qry.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(), ans = P[2];
  const hit = x => (' ' + x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')).includes(' ' + g);   // match from the start of any word, like a search box
  const rows = ans.map((a, i) => [a, i]).filter(([a]) => !g || hit(a[0]) || a[2].some(hit));
  if (!rows.length) return `<li class="none">Not on the list${(() => { const m = freqMatch(P, qry); return m ? ` as typed; closest is <b>${esc(m.a[0])}</b>` : ''; })()}</li>`;
  return rows.map(([a, i]) => { const t = scoreFreq(P, a).tier; return `<li class="${a[0] === r.ans ? 'mine' : ''}${r.bonus && a[0] === r.secret ? ' secret' : ''}"><span class="rk">${i + 1}</span><span class="nm">${esc(a[0])}${r.bonus && a[0] === r.secret ? ' ◆' : ''}</span><span class="ct">${a[1]}</span><span class="tchip sm ${t}">${t === 'ZENITH' ? 'RAREST' : TIER_LABEL[t]}</span></li>`; }).join('');
}
function renderHelp() {
  $('helpBody').innerHTML = `<p>Each round is 7 tossups from real high school packets, read one word at a time at the bottom of the screen. Hit <b>BUZZ</b> (or SPACE) the moment you know it, type the answer and press ENTER. You get ${ANSWER_SECS} seconds, and one prompt if the moderator wants more. A wrong answer ends that tossup at 0.</p>
  <h3>SCORING</h3>
  <table><tr><th>TIER</th><th>WHEN</th><th>POINTS</th><th>FLOORS</th></tr>
  <tr><td>Zenith</td><td>In the first sentence (and before the hidden (*))</td><td>15</td><td>${GAIN.ZENITH}</td></tr>
  <tr><td>Power</td><td>Before the hidden (*)</td><td>15</td><td>${GAIN.POWER}</td></tr>
  <tr><td>Updraft</td><td>First half of the clues after (*)</td><td>10</td><td>${GAIN.UPDRAFT}</td></tr>
  <tr><td>Glide</td><td>Second half of the clues after (*), before the giveaway</td><td>10</td><td>${GAIN.GLIDE}</td></tr>
  <tr><td>Landing</td><td>On the giveaway ("For 10 points" or the last line)</td><td>10</td><td>${GAIN.LANDING}</td></tr>
  <tr><td>Last gasp</td><td>${GRACE_SECS}s after it ends</td><td>10</td><td>${GAIN.BEATER}</td></tr>
  <tr><td>Stung</td><td>Wrong answer</td><td>0</td><td>0</td></tr>
  <tr><td>No buzz</td><td>You never buzzed</td><td>0</td><td>0</td></tr></table>
  <p>Points work like a real match: 15 for a power, 10 for any other correct answer, 0 for a miss. The floors are where buzzing early really pays: the earlier the tier, the higher you climb. The (*) stays hidden while you play, so you only find out you powered it at the reveal.</p>
  <h3>THE TOWER</h3>
  <p>Your points meter. Every correct buzz lights floors of the tower and the bee flies up past them. Light all ${TOTAL_BRICKS} floors to fire the beacon on the roof, 8,848 m up, as high as Everest. Each floor climbs farther than the last, so a single updraft late in a round can be worth a kilometre. On the way up you pass real landmarks (the Eiffel Tower, Mt Fuji, Mont Blanc...), punch through the cloud deck at 2,000 m, and watch the mountains sink below the horizon once you're taller than they are.</p>
  <h3>ANSWERS</h3>
  <p>Close typos, plurals and last names count, and so do common shorthands (WWI, USA, FDR, DNA, Louis 16). After each tossup you see what the answer line accepts and prompts on.</p>
  <h3>THE BUZZILION</h3>
  <p>One tossup in every Daily Buzz is secretly a <b>Buzzilion</b>: a truly hard one from college-level sets, in any category (pop culture included). Nothing tells you which one it is. Get it right and you hit <b>ONE IN A BUZZILION</b>: twice your tossup points on top (30 more for a power, 20 for a regular get) and ${BONUS_FLOORS} extra floors. It's not in Unlimited.</p>
  <h3>FREQUENCY</h3>
  <p>A different game, with its own home screen (switch with the FREQUENCY ◆ / DAILY BUZZ ▲ button). Each prompt asks for something like "Name an African empire or kingdom". Name the <b>rarest</b> answer you can. Every answer is scored by how many QBReader tossups and bonuses mention it, as the answer or in a clue: the rarest answer on the list climbs ${GAIN.ZENITH} floors and the most common climbs just ${GAIN.LANDING}. You can't get stung: a guess that isn't on the list just bounces and you try again until the ${FREQ_SECS} seconds run out. The full answer board for each prompt is on the results screen. There's a Daily Frequency (7 prompts, same for everyone) and endless runs. Each Daily Frequency also hides one secret, very rare answer in one of its prompts: name it and you get the ◆ One in a Buzzilion bonus (${BONUS_FLOORS} extra floors). You find out which answer it was on the results screen.</p>
  <h3>MODES</h3>
  <p><b>Daily Buzz</b> (sunset): one shot a day, the same 7 tossups for everyone, from 2018+ sets, getting harder from Monday to Saturday. Every Daily has at least one pure science tossup; math and computer science rotate in with religion, myth, philosophy and social science, and pop culture shows up about as often as it does in packets. <b>Unlimited</b> (night): endless practice from the full archive with filters, and never a question from an upcoming Daily Buzz.</p>`;
  openModal('mHelp');
}
function setToggles() { $('btnMute').textContent = settings.muted ? '🔇' : '🔊'; $('btnMute2').textContent = settings.muted ? 'SOUND: OFF' : 'SOUND: ON'; $('btnTicks').textContent = settings.ticks ? 'READING TICKS: ON' : 'READING TICKS: OFF'; $('btnAmb').textContent = settings.ambient ? 'AMBIENCE: ON' : 'AMBIENCE: OFF'; $('speed').value = String(settings.speed); }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, 2200); }

/* ---------- events ---------- */
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
$('menuBtn').addEventListener('click', () => document.body.classList.contains('menu') ? closeMenu() : openMenu());
$('scrim').addEventListener('click', closeMenu);
$('btnHelp2').addEventListener('click', () => go('help'));
$('btnStart').addEventListener('click', () => { ac(); SFX.launch(); if (HOME === 'freq') startFreqDaily(dayIndex()); else startDaily(dayIndex()); });
$('btnMode').addEventListener('click', () => setHome(HOME === 'freq' ? 'buzz' : 'freq'));
$('btnTUnl').addEventListener('click', () => { if (HOME === 'freq') { ac(); SFX.launch(); startFreqUnl(); } else renderUnl(); });
$('btnUnl').addEventListener('click', () => { ac(); SFX.launch(); if (VIEW === 'game') leaveGame(); startUnlimited(); });
$('pageBody').addEventListener('click', e => { const d = e.target.closest('[data-aday]'); if (!d || !PAGE) return; const isF = PAGE.tab === 'freq'; ac(); SFX.launch(); closePage(); if (VIEW === 'game') leaveGame(); HOME = isF ? 'freq' : 'buzz'; store.set('home', HOME); (isF ? startFreqDaily : startDaily)(+d.dataset.aday); });
document.querySelectorAll('[data-ptab]').forEach(b => b.addEventListener('click', () => { if (PAGE && PAGE.tab !== b.dataset.ptab) { PAGE.tab = b.dataset.ptab; renderPage(); $('pageBody').scrollTop = 0; } }));
$('pageBack').addEventListener('click', closePage);
$('pageBody').addEventListener('input', e => { const inp = e.target.closest('.fsearch'); if (!inp || !PAGE || !PAGE.R) return; const card = inp.closest('[data-fk]'), r = PAGE.R.log[+card.dataset.fk]; card.querySelector('.fboardx').innerHTML = boardRows(FREQ.prompts[r.idx], r, inp.value); });
$('catChips').addEventListener('click', e => { const k = e.target.dataset.cat; if (!k) return; if (k === 'all') settings.cats = ['all']; else { let c = settings.cats.filter(x => x !== 'all'); c = c.includes(k) ? c.filter(x => x !== k) : [...c, k]; settings.cats = c.length ? c : ['all']; } saveSettings(); renderUnl(); });
$('diffChips').addEventListener('click', e => { const k = e.target.dataset.diff; if (!k) return; settings.diff = k; saveSettings(); renderUnl(); });
$('speed').addEventListener('change', e => { settings.speed = +e.target.value; saveSettings(); });
for (const id of ['btnMute', 'btnMute2']) $(id).addEventListener('click', () => { settings.muted = !settings.muted; saveSettings(); setToggles(); ac(); ambSync(); });
$('btnTicks').addEventListener('click', () => { settings.ticks = !settings.ticks; saveSettings(); setToggles(); });
$('btnQuit').addEventListener('click', () => { leaveGame(); renderTitle(); });
$('modalClose').addEventListener('click', closeModal);
$('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
$('btnBuzz').addEventListener('click', () => { ac(); buzz(); });
$('ansForm').addEventListener('submit', e => { e.preventDefault(); submit(); });
$('btnNext').addEventListener('click', advance);
$('btnAgain').addEventListener('click', () => { ac(); SFX.launch(); if (G && G.mode === 'funl') startFreqUnl(); else startUnlimited(); });
$('btnMenu').addEventListener('click', () => { if (G && G.freq) HOME = 'freq'; else if (G && G.mode) HOME = 'buzz'; store.set('home', HOME); renderTitle(); });
$('btnRArch').addEventListener('click', () => openPage('archive', LASTR && LASTR.freq ? 'freq' : 'buzz'));
$('btnRUnl').addEventListener('click', () => renderUnl());
$('btnAns').addEventListener('click', () => { if (LASTR) openPage('answers', LASTR.freq ? 'freq' : 'buzz', LASTR); });
$('btnAmb').addEventListener('click', () => { settings.ambient = !settings.ambient; saveSettings(); setToggles(); ac(); ambSync(); });
const SPECIAL = new Set(['btnStart', 'btnUnl', 'btnAgain', 'btnBuzz', 'btnShare', 'btnMute', 'btnMute2', 'btnTUnl']);
document.addEventListener('click', e => { const b = e.target.closest('button'); ac(); ambSync(); if (b && !SPECIAL.has(b.id) && !b.closest('#pageBody')) SFX.click(); }, true);
document.addEventListener('pointerover', e => { const b = e.target.closest('.neon,.navbtn,.chip,.day,.iconbtn'); if (b && b !== e.relatedTarget?.closest?.('.neon,.navbtn,.chip,.day,.iconbtn') && AC) SFX.hover(); });
Scene.onFloor((k, tier) => { SFX.floor(k, tier); if (k === TOTAL_BRICKS - 1) setTimeout(SFX.apex, 150); });
let lastAlt = -1;
let lastStep = -1;
let lastZone = '';
Scene.onAltitude((m, f, rising) => {
  if (m === lastAlt) return;
  const prev = lastAlt; lastAlt = m; const txt = m.toLocaleString(); $('altM').textContent = txt;
  const z = Scene.zoneOf(m); if (z !== lastZone) { lastZone = z; $('altZone').textContent = z; }
  const step = Math.floor(f * 2); if (step > lastStep && VIEW !== 'title') SFX.alt(); lastStep = step;
  // climbing past a real landmark: a banner, and a chime that rises with the altitude
  if (rising && VIEW !== 'title' && prev >= 0 && m > prev) {
    const passed = Scene.LANDMARKS.filter(([a]) => prev < a && a <= m).pop();
    if (passed) altBanner(passed);
  }
});
function altBanner([a, name]) {
  const el = $('altBanner'); if (!el) return;
  const msg = name === 'CLOUD DECK' ? 'THROUGH THE CLOUDS' : name === 'DEATH ZONE' ? 'ENTERING THE DEATH ZONE' : name === 'MILE HIGH' ? 'A MILE HIGH' : `HIGHER THAN ${name}`;
  el.innerHTML = `<b>▲ ${msg}</b><small>${a.toLocaleString()} M</small>`;
  el.className = 'altbanner'; void el.offsetWidth; el.className = 'altbanner go';
  const k = Scene.LANDMARKS.findIndex(x => x[0] === a);
  [0, 4, 7].forEach((s, i) => tone(523 * Math.pow(2, (s + k) / 12), 0.18, { type: 'triangle', vol: 0.06, at: i * 0.06 }));
}
$('btnShare').addEventListener('click', async () => { SFX.share(); const txt = shareText(G); try { await navigator.clipboard.writeText(txt); toast('COPIED!'); $('shareLabel').textContent = 'COPIED!'; } catch { $('mMsg').innerHTML = `<h2 class="h">YOUR RESULT</h2><pre>${esc(txt)}</pre>`; openModal('mMsg'); } });
document.addEventListener('keydown', e => {
  if (!$('modal').hidden) { if (e.key === 'Escape') closeModal(); return; }
  if (!$('page').hidden) { if (e.key === 'Escape') closePage(); return; }
  if (e.key === 'Escape') { closeMenu(); return; }
  if (document.body.classList.contains('menu')) return;
  const typing = document.activeElement === $('ansInput');
  if (VIEW === 'title' && (e.key === 'Enter' || e.code === 'Space') && (document.activeElement === document.body || document.activeElement === $('btnStart'))) { e.preventDefault(); $('btnStart').click(); return; }
  if (VIEW !== 'game') return;
  if ((e.code === 'Space' || e.key === ' ') && !typing && G && (G.state === 'reading' || G.state === 'grace')) { e.preventDefault(); ac(); buzz(); }
  else if (e.key === 'Enter' && !typing && G && G.state === 'reveal') { e.preventDefault(); advance(); }
});
addEventListener('resize', () => requestAnimationFrame(relayout));
// keep the ground and the bee just above the question card whenever the card changes size (answer box, reveal, new question)
/* ---------- phones: the on-screen keyboard ----------
   iOS Safari doesn't resize the page for the keyboard: it slides over the bottom and pans the visible area, and no window
   resize fires. So we track the visual viewport (the part you can actually see) and publish it as CSS variables:
   --vvh visible height, --vvt how far it is panned down, --kb how much of the page the keyboard covers. The phone CSS docks
   the question card on top of the keyboard and pins the HUD to the top of what's visible, and the scene is re-placed so the
   tower and bee fill the gap in between. Android Chrome resizes the page itself (interactive-widget in the viewport tag). */
function syncViewport() {
  const vv = window.visualViewport, root = document.documentElement;
  const layoutH = root.clientHeight || innerHeight;
  // the keyboard only exists while a text box has focus. The moment it loses focus (answer sent) treat the keyboard as gone,
  // even though iOS still reports it for the ~300ms it takes to slide away: otherwise the card hangs in mid-air over the gap.
  const a = document.activeElement, typing = !!a && a.tagName === 'INPUT' && a.type === 'text' && a.offsetParent !== null;
  const vh = vv && typing ? vv.height : layoutH, top = vv && typing ? Math.max(0, vv.offsetTop) : 0;
  const kb = Math.max(0, Math.round(layoutH - top - vh));
  root.style.setProperty('--vvh', Math.round(vh) + 'px');
  root.style.setProperty('--vvt', Math.round(top) + 'px');
  root.style.setProperty('--kb', kb + 'px');
  document.body.classList.toggle('kb', kb > 80);
  // the page itself never scrolls; undo any scroll iOS does to bring the input into view
  if (scrollX || scrollY) scrollTo(0, 0);
  relayout();
}
syncViewport();
addEventListener('resize', syncViewport);
addEventListener('scroll', () => { if (scrollX || scrollY) scrollTo(0, 0); }, { passive: true });
if (window.visualViewport) { visualViewport.addEventListener('resize', syncViewport); visualViewport.addEventListener('scroll', syncViewport); }
// the keyboard animates; catch the final size in case the browser fires its last event early
document.addEventListener('focusin', () => { for (const ms of [60, 300, 650]) setTimeout(syncViewport, ms); });
document.addEventListener('focusout', () => { setTimeout(syncViewport, 0); for (const ms of [300, 650]) setTimeout(syncViewport, ms); });
if (window.ResizeObserver) new ResizeObserver(() => { if (VIEW === 'game') syncViewport(); }).observe($('qPanel'));
setInterval(() => { if (VIEW === 'title' && $('modal').hidden && $('page').hidden) renderTitle(); }, 30000);

/* ---------- boot ---------- */
// the tower grew (28 floors, then 63, now 70): re-count saved climbs from their logs (points never change), once
function migrateFloors() {
  const floorsFor = log => { const b = []; for (const r of log || []) { const n = (GAIN[r.tier] || 0) + (r.bonus && r.bonusPts ? BONUS_FLOORS : 0); for (let k = 0; k < n && b.length < TOTAL_BRICKS; k++) b.push(r.tier); } return b; };
  for (const key of ['daily', 'fdaily']) {
    const all = store.get(key, {}); let changed = false;
    for (const i in all) { const r = all[i]; if (!r || (r.fv || 1) >= FLOORS_V) continue; r.bricks = floorsFor(r.log); if (r.done) r.rank = rankFor(r.bricks.length); r.fv = FLOORS_V; changed = true; }
    if (changed) store.set(key, all);
  }
  const was = store.get('floorsV', 1);
  if (was < FLOORS_V) {
    // best runs are saved in metres on the old tower's curve: turn them back into floors, then into metres on this tower
    const floorsOn = (m, n) => { const A = n === 28 ? 100 : 60, B = (8848 - A * n) / (n * n); return (-A + Math.sqrt(A * A + 4 * B * m)) / (2 * B); };
    const oldN = was <= 1 ? 28 : 63, scale = was <= 1 ? 2.25 : 1;
    for (const k of ['fBestM', 'unlBestM']) {
      const old = store.get(k, 0);
      if (old > 0 && (k === 'fBestM' || was >= 2)) store.set(k, Scene.meters(Math.min(TOTAL_BRICKS, Math.round(floorsOn(old, oldN) * scale))));
    }
    store.set('floorsV', FLOORS_V);
  }
}
migrateFloors();
$('sideBee').innerHTML = Scene.beeSVG();
setToggles();
$('loading').hidden = true;
renderTitle();
window.__buzz = { prep, scoreBuzz, judge, acceptedList, ITEMS, BANK, celebrateBonus };
}
