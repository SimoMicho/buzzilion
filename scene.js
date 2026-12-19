/* Buzzilion scene: a low-res pixel world on one canvas, scaled up.
   A tall stone tower rises from a meadow. Each earned brick lights a floor,
   the bee flies up to it, and the camera climbs with the bee from the meadow,
   through the clouds, to the stars. Sunset palette for the Daily Buzz, night for Unlimited. */
window.Scene = (() => {
  const cv = document.getElementById('scene'), ctx = cv.getContext('2d');
  const FLOORS = 63, FLOOR_H = 16, BASE_H = 22, TW = 46;
  // altitude grows faster the higher you climb: 61 m for the first floor, 8,848 m (Everest) at the roof
  const ALT_A = 60, ALT_B = (8848 - ALT_A * FLOORS) / (FLOORS * FLOORS);
  const altOf = f => Math.round(ALT_A * f + ALT_B * f * f);
  const floorOfAlt = m => (-ALT_A + Math.sqrt(ALT_A * ALT_A + 4 * ALT_B * m)) / (2 * ALT_B);
  const TOP = BASE_H + FLOORS * FLOOR_H;
  const wyOfAlt = m => BASE_H + (floorOfAlt(m) - 1) * FLOOR_H + 3;   // the bee's height when the altimeter reads m
  // real heights to climb past: a flag on the left edge, a banner as you pass, and the matching peaks sink below the horizon
  const LANDMARKS = [[330, 'EIFFEL TOWER'], [828, 'BURJ KHALIFA'], [1609, 'MILE HIGH'], [2000, 'CLOUD DECK'], [2917, 'MT OLYMPUS'], [3776, 'MT FUJI'], [4478, 'MATTERHORN'], [4808, 'MONT BLANC'], [5895, 'KILIMANJARO'], [6961, 'ACONCAGUA'], [8000, 'DEATH ZONE'], [8611, 'K2']];
  const DECK = wyOfAlt(2000);   // a layer of cloud the bee punches through
  const ZONES = [[0, 'MEADOW'], [400, 'FOOTHILLS'], [1700, 'CLOUD DECK'], [2300, 'ABOVE THE CLOUDS'], [3500, 'ALPINE'], [5500, 'GLACIER'], [8000, 'DEATH ZONE'], [8848, 'SUMMIT']];
  const zoneOf = m => { let z = ZONES[0][1]; for (const [a, n] of ZONES) if (m >= a) z = n; return z; };
  const S = {
    theme: 'daily', layout: 'title', W: 0, H: 0, P: 4,
    baseCss: null, focusCss: null, towerX: 0.13, towerXT: 0.13,
    bricks: [], pend: {}, shake: 0, flash: 0, lines: [], arrived: true, cam: 0, camT: 0,
    bee: { fromY: 6, toY: 6, t0: 0, dur: 0 },
    clouds: [], stars: [], flowers: [], flyers: [], birds: [], motes: [], shoot: null, onFrame: null,
    ridge: [[], []], deck: [], lights: [], balloons: [], hy: 0, curve: 0, eye: 0, fog: 0
  };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const PAL = {
    daily: { sky: [[0, '#ffc45c'], [.06, '#ff9a4d'], [.16, '#f06a5f'], [.3, '#c93d6e'], [.46, '#8f2a6e'], [.62, '#5e2272'], [.8, '#2e1450'], [1, '#140a2c'], [1.4, '#07040f']],
      far: '#7a3068', near: '#4c2152', g: ['#3d8a3a', '#2f7334', '#245c2e', '#1a4726', '#12351e'], cloud: ['#ffe3ee', '#ffb8d0', '#e0849f'], sun: ['#fff1a8', '#ffd25e', '#ff9a3c'],
      wall: '#6a5688', wallHi: '#9a86bc', wallLo: '#45375f', mortar: '#57466f', win: '#1a1030', rim: '#ffd25e', roof: '#b0305c', roofLo: '#7e2553', starAt: .55,
      land: ['#ffb08a', '#c8607a', '#8a3a6c', '#5a2560', '#3a1747'], limb: '#ffe0a0', lights: '#ffd27a',
      mtn: [['#a8577f', '#b86a8c', '#8e4670', '#e8b0c4'], ['#6e2f63', '#80406f', '#57244f', '#d79ab6']] },
    unl: { sky: [[0, '#2a5798'], [.1, '#21488a'], [.25, '#1a3a7a'], [.45, '#122a5e'], [.65, '#0b1b42'], [.85, '#060f2a'], [1, '#03071a'], [1.4, '#010208']],
      far: '#16305e', near: '#0d2046', g: ['#16422f', '#113626', '#0c2a1e', '#082017', '#051710'], cloud: ['#4a5f9a', '#33477c', '#25365f'], sun: ['#f4f8ff', '#cfdcff', '#9fb4e8'],
      wall: '#56689c', wallHi: '#8197d0', wallLo: '#34426e', mortar: '#46578a', win: '#0a1024', rim: '#cfdcff', roof: '#5a3d8a', roofLo: '#3a2860', starAt: 0,
      land: ['#5a7cc0', '#2e4a86', '#1e3466', '#13244c', '#0a1532'], limb: '#8fc0ff', lights: '#ffe08a',
      mtn: [['#34508a', '#4a68a4', '#26406e', '#b8c8f0'], ['#1e3466', '#2c4680', '#152852', '#8ea4d8']] }
  };
  const T_UP = ['#2ee6c9', '#b9fff3', '#13917f'], T_LAND = ['#d9dbe6', '#ffffff', '#83769c'];
  const TIER = { ZENITH: ['#ff9ac4', '#fff1f8', '#e0407a'], POWER: ['#ffec27', '#fff7a8', '#ffa300'], UPDRAFT: T_UP, DEEP: T_UP, GLIDE: ['#29adff', '#c2e8ff', '#1d5f9e'], LANDING: T_LAND, GIVEAWAY: T_LAND, BEATER: T_LAND };
  const BANNER = { ZENITH: '#ffec27', POWER: '#ff4d8d', UPDRAFT: '#29adff', DEEP: '#29adff', GLIDE: '#2ee6c9' };
  const BEE = ['......WW.WW.....', '.....WWWWWWW....', '.....WWWWWWW....', '......WWWWW.....', '...KYYKKYYKKK...', '..KYYYKKYYKKKK..', '.KYYYYKKYYKKEKK.', 'KKYYYYKKYYKKKKK.', '.KYYYYKKYYKKKK..', '..KYYYKKYYKKK...', '...KKKKKKKKK....', '....K....K......'];
  const BEE_COL = { W: '#d8f6ff', K: '#1a1022', Y: '#ffec27', E: '#fff1e8' };

  function resize() {
    S.P = innerWidth < 700 ? 3 : 4;
    S.W = Math.ceil(innerWidth / S.P); S.H = Math.ceil(innerHeight / S.P);
    cv.width = S.W; cv.height = S.H; seed();
  }
  function seed() {
    const W = S.W, top = TOP + 160;
    S.clouds = Array.from({ length: 24 }, (_, i) => ({ x: rnd(-80, W + 40), wy: 50 + (i / 24) * top + rnd(-15, 15), w: rnd(30, 80), sp: rnd(1.5, 6), par: i % 5 === 0 ? 1.2 : rnd(0.6, 0.85) }));
    S.stars = Array.from({ length: Math.round(W * 1.4) }, () => ({ x: Math.floor(rnd(0, W)), wy: rnd(-40, top * 1.15), p: rnd(0, 6), big: Math.random() < 0.07 }));
    S.flowers = Array.from({ length: Math.round(W / 5) }, () => ({ x: Math.floor(rnd(0, W)), d: Math.random(), c: ['#ff77a8', '#ffec27', '#fff1e8', '#ff004d', '#c2c3c7', '#29adff'][Math.floor(rnd(0, 6))], ph: rnd(0, 6) }));
    S.flyers = Array.from({ length: Math.max(3, Math.round(W / 90)) }, () => ({ x: rnd(0, W), wy: rnd(16, 80), sp: rnd(8, 18) * (Math.random() < 0.5 ? -1 : 1), ph: rnd(0, 6), amp: rnd(3, 8) }));
    S.birds = Array.from({ length: 6 }, () => ({ x: rnd(0, W), wy: rnd(110, 300), sp: rnd(10, 20), ph: rnd(0, 6) }));
    S.motes = [];
    // two mountain ridges, stored as world heights per column so real peaks (Fuji, Mont Blanc...) drop below the horizon as you pass them
    const ridge = (peaks, floor, steep) => { const r = new Float32Array(W + 2); for (let x = 0; x < W + 2; x++) { let h = floor + Math.sin(x * 0.07) * 4 + Math.sin(x * 0.19) * 2; for (const [px, m] of peaks) { const top = wyOfAlt(m); h = Math.max(h, top - Math.abs(x - px * W) * steep * (1 + 0.25 * Math.sin(x * 0.13 + px * 9))); } r[x] = h; } return r; };
    const far = [5895, 3776, 4808, 2917, 4478, 6961, 3300, 8611].map((m, i) => [((i * 0.37 + 0.08) % 1.1) - 0.02 + rnd(-0.03, 0.03), m]);
    const near = [1609, 900, 2300, 1300, 2000, 1100, 2600].map((m, i) => [((i * 0.29 + 0.15) % 1.15) - 0.05 + rnd(-0.03, 0.03), m]);
    S.ridge = [ridge(far, wyOfAlt(700), 3.2), ridge(near, wyOfAlt(250), 4.5)];
    S.deck = Array.from({ length: 150 }, () => { const r = Math.random(); return { x: rnd(-0.25, 1.15) * W, d: 0.015 + 1.5 * r * r, w: rnd(16, 44), sp: rnd(0.5, 2) }; }).sort((a, b) => a.d - b.d);
    S.lights = Array.from({ length: Math.round(W * 0.45) }, () => { const r = Math.random(); return { x: Math.floor(rnd(0, W)), q: r * r, ph: rnd(0, 6), c: Math.random() < 0.8 }; });
    S.balloons = Array.from({ length: 5 }, (_, i) => ({ x: rnd(0, W), wy: 130 + i * 95 + rnd(-20, 20), sp: rnd(1, 3) * (i % 2 ? 1 : -1), c: [['#ff4d8d', '#ffec27'], ['#29adff', '#fff1e8'], ['#2ee6c9', '#ff77a8'], ['#ffa300', '#ff004d'], ['#c2c3c7', '#29adff']][i] }));
  }

  /* coordinates: world altitude (px above the ground) -> screen y */
  const baseY = () => Math.round((S.baseCss ?? innerHeight * 0.66) / S.P);
  // round the camera once so the bee and the tower step together; rounding the sum made the bee jitter against the floors
  const sy = wy => baseY() - Math.round(wy) + Math.round(S.cam);
  const towerLeft = () => Math.round(S.W * S.towerX - TW / 2);
  const floorY = k => BASE_H + k * FLOOR_H;
  const beeRest = n => n <= 0 ? 4 : floorY(Math.min(n, FLOORS) - 1) + 3;

  const fr = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  function mix(a, b, t) { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); const ch = s => ((pa >> s) & 255) + (((pb >> s) & 255) - ((pa >> s) & 255)) * t; return `rgb(${ch(16) | 0},${ch(8) | 0},${ch(0) | 0})`; }
  function skyAt(p, alt) {
    const st = p.sky, a = Math.max(0, alt / TOP);
    for (let i = 1; i < st.length; i++) if (a <= st[i][0]) { const t = (a - st[i - 1][0]) / (st[i][0] - st[i - 1][0]); return mix(st[i - 1][1], st[i][1], Math.round(t * 4) / 4); }
    return st[st.length - 1][1];
  }
  function drawSky(p) { for (let y = 0; y < S.H; y += 3) fr(0, y, S.W, 3, skyAt(p, S.cam + baseY() - y)); }
  function drawStars(p, t) {
    for (const s of S.stars) {
      const y = Math.round(baseY() - s.wy + S.cam * 0.85); if (y < -2 || y > S.H) continue;
      const vis = S.theme === 'unl' ? 1 : Math.min(1, Math.max(0, ((S.cam + baseY() - y) / TOP - p.starAt) * 3));
      if (vis <= 0) continue;
      const a = (0.5 + 0.5 * Math.sin(t * 2 + s.p)) * vis; if (a < 0.3) continue;
      fr(s.x, y, 1, 1, a > 0.75 ? '#ffffff' : '#9fb0e0');
      if (s.big && a > 0.7) { fr(s.x - 1, y, 3, 1, '#cfdcff'); fr(s.x, y - 1, 1, 3, '#cfdcff'); }
    }
    if (!S.shoot && Math.random() < 0.006 && (S.theme === 'unl' || S.cam > TOP * 0.55)) S.shoot = { x: rnd(S.W * 0.2, S.W), y: rnd(0, S.H * 0.3), l: 0 };
    if (S.shoot) { const s = S.shoot; s.l++; for (let i = 0; i < 9; i++) fr(s.x - s.l * 2 + i, s.y + s.l - i / 2, 1, 1, i < 2 ? '#fff' : '#9fb0e0'); if (s.l > 40) S.shoot = null; }
  }
  function drawSun(p, t) {
    const daily = S.theme === 'daily';
    const r = Math.round(Math.min(S.W, S.H) * (daily ? 0.14 : 0.06));
    const cx = Math.round(S.W * 0.8);
    // the setting sun sits on the horizon and climbs back above it as you rise (you can see farther over the edge of the world)
    const cy = daily ? Math.round(S.hy - r * 0.45 - Math.min(1, S.eye / TOP) * r * 1.3) : Math.round(S.H * 0.16 + S.cam * 0.08);
    if (cy - r > S.H) return;
    const g = sy(0);
    for (let y = -r; y <= r; y++) {
      const half = Math.floor(Math.sqrt(r * r - y * y)), yy = cy + y;
      if (daily && (yy >= g - 6 || yy >= S.hy)) continue;
      if (daily && y > -r * 0.1 && ((y + Math.floor(t * 4)) % 6 < 2)) continue;
      fr(cx - half, yy, half * 2 + 1, 1, y < -r * 0.3 ? p.sun[0] : y < r * 0.2 ? p.sun[1] : p.sun[2]);
    }
    if (!daily) { fr(cx - r * 0.35, cy - r * 0.25, Math.max(2, r * 0.3), Math.max(2, r * 0.25), '#b8c6ee'); fr(cx + r * 0.2, cy + r * 0.25, Math.max(2, r * 0.22), Math.max(2, r * 0.2), '#b8c6ee'); }
  }
  function cloud(x, y, w, c) {
    const h = Math.round(w * 0.32);
    fr(x, y + h * 0.55, w, h * 0.45, c[1]); fr(x + w * 0.12, y + h * 0.25, w * 0.5, h * 0.5, c[0]);
    fr(x + w * 0.38, y, w * 0.34, h * 0.6, c[0]); fr(x + w * 0.55, y + h * 0.3, w * 0.35, h * 0.45, c[0]);
    fr(x + w * 0.05, y + h * 0.55, w * 0.9, h * 0.25, c[0]); fr(x + w * 0.05, y + h * 0.9, w * 0.9, Math.max(1, h * 0.1), c[2]);
  }
  function drawClouds(p, dt, front) {
    for (const c of S.clouds) {
      if ((c.par > 1) !== front) continue;
      c.x += c.sp * dt * (front ? 1.6 : 1); if (c.x > S.W + 10) c.x = -c.w - rnd(0, 80);
      const y = Math.round(baseY() - c.wy + S.cam * c.par); if (y < -40 || y > S.H) continue;
      cloud(Math.round(c.x), y, Math.round(front ? c.w * 1.3 : c.w), p.cloud);
    }
  }
  /* the view down: the horizon stays at the bee's eye level, so the higher it flies the more land opens up
     below it, distant city lights cluster at the horizon, and the horizon itself starts to curve near the top */
  const curveAt = x => { const u = (x - S.W / 2) / (S.W / 2); return Math.round(S.curve * u * u); };
  function drawLand(p, t) {
    const h = S.eye, a = Math.min(1, h / TOP), hy = S.hy, g = sy(0), span = Math.max(1, g - hy);
    if (hy >= S.H) return;
    // a glow just above the horizon (the atmosphere seen edge-on), stronger the higher you are
    if (a > 0.05) for (let i = 1; i <= 8; i++) fr(0, hy - i * 2 + Math.round(S.curve * 0.3), S.W, 2, `rgba(${parseInt(p.limb.slice(1, 3), 16)},${parseInt(p.limb.slice(3, 5), 16)},${parseInt(p.limb.slice(5, 7), 16)},${(0.05 * a * (9 - i) / 8).toFixed(3)})`);
    const q = [0, 0.015, 0.06, 0.18, 0.45];
    for (let x = 0; x < S.W; x += 2) {
      const y0 = hy + curveAt(x);
      for (let i = 0; i < q.length; i++) { const ya = y0 + Math.max(i, Math.round(span * q[i])), yb = i + 1 < q.length ? y0 + Math.max(i + 1, Math.round(span * q[i + 1])) : S.H; if (ya >= S.H) break; fr(x, ya, 2, Math.min(yb, S.H) - ya, p.land[i]); }
    }
    if (a > 0.04) fr(0, hy, S.W, 1, p.limb);
    if (a > 0.04) for (const l of S.lights) {
      const y = hy + curveAt(l.x) + 2 + Math.round(span * l.q); if (y >= S.H || y >= g) continue;
      if (Math.sin(t * 3 + l.ph) < -0.6) continue;
      fr(l.x, y, 1, 1, l.c ? p.lights : '#ffffff');
    }
    // two mountain ridges: a peak shows above the horizon only while it is taller than you
    [[0.045, 0], [0.1, 1]].forEach(([k, i]) => {
      const R = S.ridge[i], col = p.mtn[i], snow = wyOfAlt(i ? 1800 : 3300);
      for (let x = 0; x < S.W; x++) {
        const y0 = hy + curveAt(x), M = R[x], top = Math.round(y0 + (h - M) * k), base = Math.round(y0 + h * k + 1);
        if (top >= base || top >= S.H) continue;
        const lit = R[x + 1] < M;   // sunward slopes are lighter
        fr(x, top, 1, Math.min(base, S.H) - top, lit ? col[1] : col[0]);
        if (M > snow) { const sd = Math.min(base - top, Math.max(1, Math.round((M - snow) * k * 0.5))); fr(x, top, 1, sd, lit ? col[3] : mix(col[3], col[2], 0.35)); }
        else if (x % 3 === 0) fr(x, top, 1, 1, col[2]);
      }
    });
  }
  function drawDeck(p, dt, front) {
    const h = S.eye, gap = h - DECK, hy = S.hy;
    if (!front) {
      const fade = gap >= 0 ? 1 : Math.max(0, 1 + gap / (DECK * 0.6)); if (fade <= 0) return;
      ctx.globalAlpha = fade;
      const below = gap >= 0, c = below ? p.cloud : [p.cloud[1], p.cloud[2], mix(p.cloud[2], '#000000', 0.3)];
      for (const pf of S.deck) {
        pf.x += pf.sp * pf.d * dt * 3; if (pf.x > S.W * 1.2) pf.x = -S.W * 0.25;
        const y = Math.round(hy + curveAt(pf.x) + gap * pf.d), w = Math.round(pf.w * pf.d * 1.6);
        if (y < -30 || y > S.H + 4) continue;
        if (below && y >= sy(0)) continue;
        if (w < 4) fr(pf.x, y - (below ? 0 : 1), Math.max(1, w * 2), 1, c[w < 2 ? 1 : 0]);
        else cloud(Math.round(pf.x), below ? y - Math.round(w * 0.2) : y - Math.round(w * 0.3), w, c);
      }
      ctx.globalAlpha = 1; return;
    }
    // inside the layer: a whiteout only while the bee is flying through it, so a bee that stops inside the cloud isn't left in a fog
    S.fog += ((beeY(performance.now()).moving ? 1 : 0) - S.fog) * Math.min(1, dt * 4);
    const near = (1 - Math.abs(gap) / 22) * S.fog; if (near <= 0.02) return;
    ctx.fillStyle = p.cloud[0]; ctx.globalAlpha = Math.min(0.75, near * 0.8); ctx.fillRect(0, 0, S.W, S.H); ctx.globalAlpha = 1;
  }
  function drawBalloons(t) {
    for (const b of S.balloons) {
      b.x += b.sp * 0.016; if (b.x > S.W + 12) b.x = -12; if (b.x < -12) b.x = S.W + 12;
      const y = Math.round(baseY() - b.wy + S.cam * 0.9 + Math.sin(t * 0.8 + b.wy) * 2), x = Math.round(b.x);
      if (y < -14 || y > S.H) continue;
      [[2, 3], [1, 5], [0, 7], [0, 7], [1, 5], [2, 3]].forEach(([o, w], i) => { for (let j = 0; j < w; j++) fr(x + o + j, y + i, 1, 1, (o + j) % 2 ? b.c[0] : b.c[1]); });
      fr(x + 2, y + 6, 1, 2, '#2a1438'); fr(x + 4, y + 6, 1, 2, '#2a1438'); fr(x + 2, y + 8, 3, 2, '#7a4a24');
    }
  }
  function drawHills(p) {
    const g = sy(0); if (g - 60 > S.H) return;
    const far = Math.round(baseY() + S.cam * 0.75);
    for (let x = 0; x < S.W; x += 2) { const h = 22 + 12 * Math.sin(x * 0.021 + 1) + 6 * Math.sin(x * 0.053); fr(x, far - h, 2, S.H, p.far); }
    for (let x = 0; x < S.W; x += 2) { const h = 8 + 5 * Math.sin(x * 0.034 + 3) + 3 * Math.sin(x * 0.09 + 1); fr(x, g - h, 2, h + 1, p.near); }
  }
  function drawGround(p, t) {
    const g = sy(0); if (g > S.H) return;
    const hs = [3, 5, 8, 14, 9999]; let y = g;
    for (let i = 0; i < p.g.length && y < S.H; i++) { const h = Math.min(hs[i], S.H - y); fr(0, y, S.W, h, p.g[i]); y += h; }
    const frame = Math.floor(t * 2);
    for (const f of S.flowers) {
      const fy = g + 3 + Math.floor(f.d * 26); if (fy > S.H) continue;
      const sway = (frame + Math.floor(f.ph)) % 2;
      fr(f.x, fy, 1, 3, '#1f5a2a'); fr(f.x - 1 + sway, fy - 2, 2, 2, f.c);
      if (S.theme === 'daily' && Math.random() < 0.0015) S.motes.push({ x: f.x, wy: 2, vy: rnd(4, 9), vx: rnd(-2, 2), life: rnd(2, 4), c: '#ffec27' });
    }
    if (S.theme === 'unl' && Math.random() < 0.08) S.motes.push({ x: rnd(0, S.W), wy: rnd(0, 40), vy: rnd(1, 3), vx: rnd(-3, 3), life: rnd(2, 5), c: '#d4ff6a', blink: true });
    const hx = Math.max(4, towerLeft() - 30), hy = g - 16;
    fr(hx + 5, hy + 6, 2, 10, '#5b3a1e');
    [[3, 6], [1, 10], [0, 12], [1, 10], [3, 6]].forEach(([o, w], i) => fr(hx + o, hy - 8 + i * 3, w, 3, i % 2 ? '#e0a42a' : '#f5c242'));
    fr(hx + 5, hy - 1, 3, 2, '#3a2412');
  }
  function drawMotes(dt, t) {
    S.motes = S.motes.filter(m => (m.life -= dt) > 0);
    for (const m of S.motes) { m.x += m.vx * dt; m.wy += m.vy * dt; if (m.blink && Math.sin(t * 8 + m.x) < 0) continue; fr(m.x, sy(m.wy), 1, 1, m.c); }
  }
  function drawFlyers(dt, t) {
    for (const f of S.flyers) {
      f.x += f.sp * dt; if (f.x > S.W + 8) f.x = -8; if (f.x < -8) f.x = S.W + 8;
      const y = sy(f.wy) + Math.sin(t * 2 + f.ph) * f.amp; if (y < -5 || y > S.H) continue;
      const flap = Math.floor(t * 10 + f.ph) % 2, d = f.sp > 0;
      fr(f.x + (d ? 0 : 1), y + 1, 3, 1, '#ffec27'); fr(f.x + (d ? 1 : 0), y + 1, 1, 1, '#1a1022'); fr(f.x + (d ? 3 : -1), y + 1, 1, 1, '#1a1022');
      if (!flap) fr(f.x + 1, y, 2, 1, '#d8f6ff');
    }
    if (S.theme !== 'daily') return;
    for (const b of S.birds) {
      b.x += b.sp * dt; if (b.x > S.W + 10) b.x = -10;
      const y = sy(b.wy) + Math.sin(t + b.ph) * 4; if (y < -5 || y > S.H) continue;
      const up = Math.floor(t * 6 + b.ph) % 2, c = '#2a1438';
      fr(b.x, y, 1, 1, c); fr(b.x + 4, y, 1, 1, c); fr(b.x + 1, y + (up ? -1 : 1), 1, 1, c); fr(b.x + 3, y + (up ? -1 : 1), 1, 1, c); fr(b.x + 2, y + 1, 1, 1, c);
    }
  }

  /* the tower: foundation with a door, 28 floors with two windows each,
     a ledge and pennant every 7 floors, battlements, a cone roof and a beacon */
  function drawTower(p, t) {
    const L = towerLeft(), now = performance.now(), gy = sy(0), by = sy(BASE_H), cx = L + TW / 2;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
    // foundation: wide stepped plinth, arched door with torches
    if (by < S.H && gy > 0) {
      fr(L - 8, by + 6, TW + 16, gy - by - 6, p.wallLo); fr(L - 5, by, TW + 10, 7, p.wallLo);
      fr(L - 8, by + 6, TW + 16, 1, p.wallHi); fr(L - 5, by, TW + 10, 1, p.wallHi);
      for (let y = by + 10; y < gy; y += 4) for (let x = L - 8 + ((y >> 2) % 2) * 4; x < L + TW + 8; x += 8) fr(x, y, 1, 4, p.mortar);
      for (let y = by + 10; y < gy; y += 4) fr(L - 8, y, TW + 16, 1, p.mortar);
      fr(cx - 6, gy - 13, 12, 13, '#1a1022'); fr(cx - 5, gy - 15, 10, 2, '#1a1022'); fr(cx - 3, gy - 16, 6, 1, '#1a1022');
      fr(cx - 5, gy - 12, 10, 12, '#4a2a14'); fr(cx - 5, gy - 14, 10, 2, '#4a2a14'); fr(cx, gy - 14, 1, 14, '#1a1022'); fr(cx + 3, gy - 6, 1, 1, '#ffec27');
      for (const tx of [cx - 11, cx + 10]) { fr(tx, gy - 10, 1, 4, '#2a1f40'); const fl = Math.floor(t * 8 + tx) % 3; fr(tx - 1, gy - 13 - (fl === 1 ? 1 : 0), 3, 3, '#ffa300'); fr(tx, gy - 13, 1, 2, '#fff1a8'); fr(tx - 3, gy - 15, 7, 7, 'rgba(255,163,0,0.12)'); }
      // moss and ivy at the base
      for (let x = L - 8; x < L + TW + 8; x += 3) if ((x * 13) % 7 < 3) fr(x, gy - 2 - ((x * 5) % 3), 2, 2, p.g[1]);
    }
    // silhouette outline and a rim of sun/moon light so the tower pops off the sky
    { const yt = Math.max(-2, sy(TOP)), yb = Math.min(S.H + 2, sy(BASE_H)); if (yb > yt) { fr(L - 2, yt, TW + 4, yb - yt, '#0a0618'); } }
    // ivy climbing the lower floors
    const ivy = (side, h) => { for (let wy = BASE_H; wy < BASE_H + h; wy += 2) { const y = sy(wy); if (y < 0 || y > S.H) continue; const x = side ? L + TW - 2 + Math.round(Math.sin(wy * 0.3) * 1.5) : L + 1 + Math.round(Math.sin(wy * 0.27 + 2) * 1.5); fr(x, y, 1, 2, p.g[2]); if (wy % 6 === 0) fr(x + (side ? -2 : 1), y, 2, 1, p.g[0]); } };
    ivy(0, 70); ivy(1, 44);
    for (let k = 0; k < FLOORS; k++) {
      const y0 = sy(floorY(k + 1)); if (y0 + FLOOR_H + 20 < 0 || y0 - 20 > S.H) continue;
      const tier = S.bricks[k], lit = tier && !S.pend[k], c = lit ? TIER[tier] : null;
      // wall with pilasters at the corners
      fr(L, y0, TW, FLOOR_H, p.wall);
      for (let yy = 0; yy < FLOOR_H; yy += 4) { fr(L, y0 + yy, TW, 1, p.mortar); for (let xx = ((yy / 4 + k) % 2) * 5 + 5; xx < TW - 5; xx += 10) fr(L + xx, y0 + yy, 1, 4, p.mortar); }
      fr(L - 1, y0, 4, FLOOR_H, p.wallHi); fr(L + 3, y0, 1, FLOOR_H, p.wallLo); fr(L + TW - 4, y0, 1, FLOOR_H, p.wallHi); fr(L + TW - 3, y0, 4, FLOOR_H, p.wallLo);
      fr(L + TW + 1, y0, 1, FLOOR_H, p.rim + '99');
      if (lit) fr(L + 4, y0, TW - 8, FLOOR_H, c[0] + '14');
      // two arched windows with sills; lit ones glow and pulse
      for (const wx of [L + 9, L + TW - 17]) {
        fr(wx - 1, y0 + 3, 10, 11, p.wallLo); fr(wx + 1, y0 + 1, 6, 2, p.wallLo);
        if (lit) {
          const halo = c[0] + (pulse > 0.5 ? '40' : '28');
          fr(wx - 4, y0, 16, 16, halo); fr(wx - 2, y0 - 2, 12, 2, halo);
          fr(wx, y0 + 4, 8, 9, c[0]); fr(wx + 1, y0 + 2, 6, 2, c[0]); fr(wx + 2, y0 + 2, 4, 2, c[1]); fr(wx, y0 + 4, 8, 1, c[1]);
          fr(wx + 3, y0 + 2, 2, 11, c[2]); fr(wx, y0 + 8, 8, 1, c[2]);
          if ((tier === 'POWER' || tier === 'ZENITH') && (Math.floor(t * 6 + k) % 9 === 0)) fr(wx + 1, y0 + 5, 1, 1, '#ffffff');
        } else {
          fr(wx, y0 + 4, 8, 9, p.win); fr(wx + 1, y0 + 2, 6, 2, p.win); fr(wx + 3, y0 + 2, 2, 11, p.wallLo); fr(wx + 1, y0 + 5, 1, 2, p.mortar);
        }
        fr(wx - 2, y0 + 13, 12, 2, p.wallHi); fr(wx - 2, y0 + 15, 12, 1, p.wallLo);
      }
      // center column: a hanging banner in the floor's tier color on lit floors
      if (lit) { const bx = cx - 2; const bc = BANNER[tier] || '#83769c'; fr(bx, y0 + 2, 4, 10, bc); fr(bx, y0 + 12, 1, 1, bc); fr(bx + 3, y0 + 12, 1, 1, bc); fr(bx + 1, y0 + 5, 2, 2, c[0]); }
      else fr(cx - 1, y0 + 4, 2, 8, p.wallLo);
      // rank ledge every 7 floors: corbels, honey drips and little turrets
      if ((k + 1) % 7 === 0 && k < FLOORS - 1) {
        fr(L - 7, y0 - 2, TW + 14, 3, p.wallHi); fr(L - 7, y0 + 1, TW + 14, 1, p.wallLo);
        for (let x = L - 5; x < L + TW + 5; x += 6) fr(x, y0 + 2, 3, 2, p.wallLo);
        if (lit) for (let x = L - 6; x < L + TW + 6; x += 4) { const d = 1 + ((x * 7 + k) % 4) + Math.floor(Math.max(0, Math.sin(t * 1.3 + x)) * 2); fr(x, y0 + 1, 2, 1, '#ffb52e'); fr(x, y0 + 2, 1, d, '#f5a300'); }
        for (const tx of [L - 10, L + TW + 3]) {
          fr(tx, y0 - 12, 7, 11, p.wall); fr(tx, y0 - 12, 1, 11, p.wallHi); fr(tx + 6, y0 - 12, 1, 11, p.wallLo);
          fr(tx + 2, y0 - 9, 3, 4, lit ? c[0] : p.win);
          for (let i = 0; i < 7; i++) { const hw = Math.max(0, 4 - Math.ceil(i / 2)); fr(tx + 3 - hw, y0 - 13 - i, hw * 2 + 1, 1, i % 3 ? p.roof : p.roofLo); }
          if (lit) { const w = Math.floor(t * 4 + tx) % 2; fr(tx + 3, y0 - 24, 1, 5, '#2a1f40'); fr(tx + 4, y0 - 24, 4 + w, 2, '#ff4d8d'); fr(tx + 4, y0 - 22, 3 - w, 1, '#ff77a8'); }
        }
      }
    }
    // crown: machicolations, battlements, tall cone with gold bands, finial, beacon
    const ry = sy(TOP);
    if (ry > -90 && ry < S.H + 14) {
      const full = S.bricks.length >= FLOORS && !S.pend[FLOORS - 1];
      fr(L - 6, ry - 3, TW + 12, 3, p.wallHi); for (let x = L - 5; x < L + TW + 5; x += 4) fr(x, ry, 2, 3, p.wallLo);
      for (let x = L - 6; x < L + TW + 6; x += 7) { fr(x, ry - 10, 5, 7, p.wall); fr(x, ry - 10, 5, 1, p.wallHi); fr(x + 4, ry - 9, 1, 6, p.wallLo); }
      const H = 40;
      for (let i = 0; i < H; i++) {
        const half = Math.max(1, Math.round((1 - i / H) * (TW / 2 - 3))), y = ry - 10 - i;
        fr(cx - half, y, half * 2, 1, p.roof); fr(cx - half, y, Math.max(1, half >> 2), 1, p.roofLo); fr(cx + half - 1, y, 1, 1, p.roofLo);
        if (i % 9 === 4) fr(cx - half, y, half * 2, 1, '#e0a42a');
        else if (i % 3 === 0) for (let x = cx - half + ((i / 3) % 2) * 2; x < cx + half; x += 4) fr(x, y, 1, 1, p.roofLo);
      }
      fr(cx - 3, ry - 34, 6, 6, p.wallLo); fr(cx - 2, ry - 33, 4, 4, full ? '#ffec27' : p.win);
      fr(cx, ry - 10 - H - 6, 1, 6, '#e0a42a');
      const oc = full ? (Math.floor(t * 4) % 2 ? '#ffec27' : '#fff1a8') : '#4a3c68';
      fr(cx - 3, ry - H - 22, 7, 6, oc); fr(cx - 2, ry - H - 23, 5, 8, oc);
      const fw = Math.floor(t * 5) % 3; fr(cx + 1, ry - H - 34, 1, 10, '#2a1f40'); fr(cx + 2, ry - H - 34, 8 - fw, 2, '#ff4d8d'); fr(cx + 2, ry - H - 32, 6 + fw, 2, '#ff004d');
      if (full) {
        const a = t * 0.9, len = Math.max(S.W, S.H);
        for (let i = 6; i < len; i += 2) { const s = Math.sin(a); const x = cx + s * i, y = ry - H - 20 - Math.abs(Math.cos(a)) * i * 0.25; const w = 1 + Math.floor(i / 40); fr(x, y - w / 2, w, w, 'rgba(255,236,39,0.18)'); }
        for (let y = ry - H - 26; y > 0; y -= 2) fr(cx - 2, y, 5, 1, 'rgba(255,236,39,0.22)');
        for (let i = 0; i < 10; i++) { const b = t * 2 + i * 0.63; fr(cx + Math.cos(b) * 12, ry - H - 19 + Math.sin(b) * 7, 1, 1, '#fff1a8'); }
      }
    }
  }
  const marks = document.createElement('div'); marks.className = 'altmarks'; marks.setAttribute('aria-hidden', 'true'); cv.after(marks);
  const markEls = LANDMARKS.map(([m, n]) => { const e = document.createElement('div'); e.className = 'amark'; e.innerHTML = `<b>${n}</b><i>${m.toLocaleString()} M</i>`; marks.appendChild(e); return e; });
  function drawRuler() {
    const show = S.layout !== 'title', edge = Math.max(14, towerLeft() - 14);
    LANDMARKS.forEach(([m], i) => {
      const y = sy(wyOfAlt(m)), on = show && y > -10 && y < S.H + 10, e = markEls[i];
      if (on) { for (let x = 0; x < edge; x += 3) fr(x, y, 2, 1, 'rgba(255,236,39,0.35)'); fr(0, y - 1, 6, 3, '#ffec27'); fr(edge - 2, y - 3, 1, 4, '#ffec27'); fr(edge - 1, y - 3, 3, 2, '#ff4d8d'); }
      const ty = on && y * S.P > 96 ? Math.round(y * S.P) : -999;   // labels stay clear of the menu button
      if (e._y !== ty) { e._y = ty; e.style.transform = `translateY(${ty}px)`; e.style.visibility = ty > -999 ? 'visible' : 'hidden'; }
    });
    for (let k = 0; k <= FLOORS; k++) { const y = sy(floorY(k)); if (y < 0 || y > S.H) continue; fr(0, y, k % 7 === 0 ? 7 : k % 2 ? 2 : 4, 1, k % 7 === 0 ? 'rgba(255,236,39,0.8)' : 'rgba(255,255,255,0.45)'); }
  }
  function beeY(now) {
    const B = S.bee, u = Math.min(1, Math.max(0, (now - B.t0) / Math.max(1, B.dur)));
    if (B.dur && !B.down && u > 0 && u < 0.12) { const d = Math.sin((u / 0.12) * Math.PI); return { y: B.fromY - d * 5, moving: true }; }
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, lin = B.dur > 1500 ? (u < 0.08 ? u * u / 0.1472 : u > 0.92 ? 1 - (1 - u) * (1 - u) / 0.1472 : (u - 0.04) / 0.92) : e;
    return { y: B.fromY + (B.toY - B.fromY) * lin, moving: B.dur > 0 && u > 0 && u < 1 };
  }
  function drawBee(t, now) {
    const { y, moving } = beeY(now);
    const x = towerLeft() + TW + 12 + (moving ? Math.round(Math.sin(t * 9) * 3) : 0);
    const flap = Math.floor(t * (moving ? 20 : 10)) % 2, hover = moving ? 0 : Math.floor(t * 3) % 2;
    const top = sy(y) - 12 - hover;
    BEE.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '.' || (ch === 'W' && flap && r < 2)) return; fr(x + c, top + r, 1, 1, BEE_COL[ch]); }));
    if (moving && Math.random() < 0.6) S.motes.push({ x: x + 2, wy: y + 4, vy: -rnd(4, 10), vx: rnd(-6, -2), life: 0.6, c: '#ffec27' });
  }

  let last = performance.now(), gate = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    // 30 fps when idle (it's pixel art), full frame rate while the bee or camera is moving so the climb doesn't stutter
    if (now - gate < (beeY(now).moving || Math.abs(S.camT - S.cam) > 0.5 || Math.abs(S.towerXT - S.towerX) > 0.002 ? 1 : 33)) return; gate = now;
    const dt = Math.min(0.1, (now - last) / 1000); last = now; const t = now / 1000;
    S.towerX += (S.towerXT - S.towerX) * Math.min(1, dt * 3);
    const by = beeY(now).y, focus = S.focusCss != null ? S.focusCss / S.P : S.H * 0.3;
    S.camT = S.layout === 'title' ? 0 : Math.max(0, by - (baseY() - focus));
    // a slightly looser camera while climbing lets the bee pull ahead, so a big climb reads as speed
    S.cam += (S.camT - S.cam) * Math.min(1, dt * (beeY(now).moving ? 5.5 : 5));
    if (Math.abs(S.camT - S.cam) < 0.3) S.cam = S.camT;
    for (const k in S.pend) if (by >= beeRest(+k + 1) - 3) {
      delete S.pend[k]; const tier = S.bricks[k]; if (!tier) continue;
      const col = TIER[tier][0], wy = floorY(+k) + 8, L0 = towerLeft();
      for (let i = 0; i < 14; i++) S.motes.push({ x: L0 + (i % 2 ? 13 : TW - 13), wy, vx: rnd(-28, 28), vy: rnd(-10, 26), life: rnd(0.4, 0.9), c: i % 3 ? col : '#ffffff' });
      if (S.onFloorCb) S.onFloorCb(+k, tier);
    }
    const bm = beeY(now);
    if (bm.moving) { S.arrived = false; const n = S.bee.down ? 40 : 40 + Math.min(40, (S.gained || 0) * 4); if (S.lines.length < n) for (let i = 0; i < 3; i++) S.lines.push({ x: rnd(0, S.W), y: rnd(-20, S.H), l: rnd(6, 18) * (S.bee.down ? 1 : 1 + Math.min(1.5, (S.gained || 0) / 8)), v: rnd(160, 300) }); }
    else if (!S.arrived) { S.arrived = true; if (!S.bee.down) S.shake = Math.min(6, 1.5 + S.gained * 0.4); if (!S.bee.down && S.gained >= 7) S.flash = S.gained >= 9 ? 1 : 0.6; }
    const p = PAL[S.theme];
    S.eye = Math.max(0, by - 4); S.curve = Math.max(0, S.eye / TOP - 0.45) * 40 * Math.min(1, S.W / 400);
    S.hy = Math.min(sy(0), sy(by) + 3 + Math.round(Math.min(1, S.eye / TOP) * 10));
    drawSky(p);
    const sx = S.shake > 0.2 ? Math.round(rnd(-S.shake, S.shake)) : 0, syk = S.shake > 0.2 ? Math.round(rnd(-S.shake, S.shake)) : 0;
    S.shake *= Math.pow(0.02, dt);
    ctx.setTransform(1, 0, 0, 1, sx, syk);
    drawStars(p, t); drawSun(p, t); drawLand(p, t); drawDeck(p, dt, false);
    drawClouds(p, dt, false); drawBalloons(t); drawHills(p); drawFlyers(dt, t); drawGround(p, t);
    // foreground clouds and the whiteout pass in front of the tower but never over the bee
    drawTower(p, t); drawClouds(p, dt, true); drawDeck(p, dt, true); drawBee(t, now); drawMotes(dt, t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    S.lines = S.lines.filter(l => (l.y += l.v * dt) < S.H + 20 && (bm.moving || Math.random() < 0.9));
    for (const l of S.lines) fr(l.x, l.y, 1, l.l, 'rgba(255,255,255,0.35)');
    if (bm.moving) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(0, 0, S.W, S.H); }
    if (S.flash > 0.02) { ctx.fillStyle = `rgba(255,244,200,${(S.flash * 0.55).toFixed(3)})`; ctx.fillRect(0, 0, S.W, S.H); S.flash *= Math.pow(0.01, dt); }
    drawRuler();
    { const f = Math.max(0, Math.min(FLOORS, (by - 3 - BASE_H) / FLOOR_H + 1)); if (S.onFrame) S.onFrame(altOf(f), f, bm.moving && !S.bee.down); }
  }

  function setBricks(bricks, from) {
    const now = performance.now(), n = Math.min(bricks.length, FLOORS);
    S.bricks = bricks.slice(0, FLOORS);
    if (from === 'down') {   // glide the bee back down to the meadow instead of popping it there
      S.pend = {}; S.lines = []; S.gained = 0; const cur = beeY(now).y;
      S.bee = { fromY: cur, toY: beeRest(n), t0: now, dur: cur > beeRest(n) + 2 ? 650 : 0, down: true }; return S.bee.dur;
    }
    if (from == null) { S.pend = {}; S.arrived = true; S.lines = []; S.bee = { fromY: beeRest(n), toY: beeRest(n), t0: now, dur: 0 }; return 0; }
    const cur = beeY(now).y, gained0 = Math.max(0, n - Math.min(from, FLOORS));
    const gained = gained0; S.gained = gained;
    const dur = gained ? Math.min(4800, 500 + gained * (gained > 14 ? 90 : 190)) : 0, start = now + 200;
    for (let k = from; k < n; k++) S.pend[k] = 1;
    S.bee = { fromY: Math.min(cur, beeRest(from)), toY: beeRest(n), t0: start, dur };
    return dur + 200;
  }
  function setTheme(th) { if (th !== S.theme) { S.theme = th; S.motes = []; } }
  function setLayout(l, baseCss, focusCss) {
    S.layout = l; S.baseCss = baseCss; S.focusCss = focusCss;
    const narrow = innerWidth < 700;
    S.towerXT = narrow ? (l === 'title' ? 0.9 : 0.5) : l === 'title' ? (innerWidth > 1100 ? 0.13 : 0.1) : l === 'results' ? 0.27 : 0.5; // in play the tower stands dead center
  }
  function beeSVG() { let r = ''; BEE.forEach((row, y) => [...row].forEach((c, x) => { if (BEE_COL[c]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${BEE_COL[c]}"/>`; })); return `<svg viewBox="0 0 16 12" aria-hidden="true">${r}</svg>`; }
  addEventListener('resize', resize);
  resize(); requestAnimationFrame(frame);
  return { setBricks, bricks: () => S.bricks.join(','), setTheme, setLayout, beeSVG, onAltitude: f => { S.onFrame = f; }, onFloor: f => { S.onFloorCb = f; }, meters: n => altOf(Math.min(n, FLOORS)), FLOORS, LANDMARKS, zoneOf };
})();
