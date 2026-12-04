/* StarryNight (Repair New Version) — improved
 * - Canvas starfield (way cheaper than hundreds of animated divs)
 * - Realistic meteors: random timing, shared radiant, acceleration/deceleration,
 *   brighten-flare-burnout, tapered trail, lingering train, rare fireballs
 * - Centered play bar ("dock") + layout switcher in the profile menu
 */
(function StarryNight() {
  'use strict';
  if (window.__starryNight) { try { window.__starryNight.destroy(); } catch (e) {} }

  // ---------- settings ----------
  const KEY = 'starrynight:settings';
  const DEFAULTS = { layout: 'dock', meteors: 'calm', milkyWay: true, lowLag: false, albumSky: true, autoHide: true, reactive: true, glass: false, aurora: true, beatStrength: 0.45, tintStrength: 0.6, beatOffset: 0, wishStar: true, constellations: true, dropStorm: true, meteorSpeed: 1, focusCalm: true, goldenStar: true, comet: true, bgRest: true, surprises: true };
  let settings = { ...DEFAULTS };
  try { settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) {} };

  const html = document.documentElement;
  const CSS_VERSION = 33;
  window.__snVersion = 'sn-33';
  // where this script was loaded from (Marketplace: GitHub Pages; manual install: a local file)
  const SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';
  html.dataset.snLayout = settings.layout;
html.classList.toggle('sn-lite', !!settings.lowLag);
html.classList.toggle('sn-glass', !!settings.glass);

  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cleanups = [];
  const rand = (a, b) => Math.random() * (b - a) + a;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const hsl2rgb = (h, s, l) => {
    const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
  };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a, 0, 1).toFixed(3)})`;

  function color(name, fallback) {
    const cs = getComputedStyle(html);
    const rgb = cs.getPropertyValue('--spice-rgb-' + name).trim();
    if (rgb) {
      const p = rgb.split(',').map((n) => parseInt(n, 10));
      if (p.length === 3 && p.every((n) => !isNaN(n))) return p;
    }
    const hex = cs.getPropertyValue('--spice-' + name).trim().replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(hex)) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return fallback;
  }

  function waitFor(selector, cb, delay = 100) {
    const el = document.querySelector(selector);
    if (el) cb(el);
    else setTimeout(() => waitFor(selector, cb, Math.min(delay * 1.5, 2000)), delay);
  }

  // seeded PRNG so the sky stays the same across resizes
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- sky ----------
  function buildSky(top) {
    document.querySelectorAll('.starrynight-bg-container, .starrynight-canvas').forEach((n) => n.remove());
    top.style.zIndex = '0';

    const bg = document.createElement('div');
    bg.className = 'starrynight-bg-container';
    const starCanvas = document.createElement('canvas');
    const twinkles = document.createElement('div');
    twinkles.className = 'sn-twinkles';
    const meteorCanvas = document.createElement('canvas');
    starCanvas.className = 'sn-layer';
    meteorCanvas.className = 'sn-layer';
    meteorCanvas.style.visibility = 'hidden';
    const tints = [0, 1].map(() => { const t = document.createElement('div'); t.className = 'sn-tint'; return t; });
    const bloom = document.createElement('div');
    bloom.className = 'sn-bloom';
    // ---------- aurora: drawn ONCE per song, then moved by the GPU (smooth + no lag) ----------
    const aurora = document.createElement('div');
    aurora.className = 'sn-aurora';
    const aurLayers = [0, 1].map((i) => { const c = document.createElement('canvas'); c.className = 'sn-aur sn-aur' + (i + 1); aurora.appendChild(c); return c; });
    bg.append(tints[0], tints[1], aurora, bloom, starCanvas, twinkles, meteorCanvas);
    const NR = mulberry32(777), NOISE = Array.from({ length: 512 }, () => NR());
    const noise = (x) => {
      const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
      const a = NOISE[((i % 512) + 512) % 512], b = NOISE[(((i + 1) % 512) + 512) % 512];
      return a + (b - a) * u;
    };
    function renderCurtain(cv, cfg, cols) {
      const W = 720, H = 220;
      cv.width = W; cv.height = H;
      const scratch = document.createElement('canvas');
      scratch.width = W; scratch.height = H;
      const ctx = scratch.getContext('2d');
      const img = ctx.createImageData(W, H), d = img.data;
      const rgb = new Float32Array(W * H * 3), alp = new Float32Array(W * H);
      for (const c of cfg) {
        for (let x = 0; x < W; x++) {
          const env = (0.12 + 0.88 * smooth(0.2, 0.7, noise(x * 0.006 + c.seed))) * c.gain;
          const y0 = H * (c.base + c.amp * Math.sin(x * c.k + c.seed) + 0.06 * (noise(x * 0.015 + c.seed) - 0.5));
          const ray = 0.4 + 0.6 * Math.pow(noise(x * 0.28 + c.seed) * noise(x * 0.06 + c.seed * 2), 0.7);
          const h = H * c.len * (0.55 + 0.6 * noise(x * 0.02 + c.seed));
          const I = env * ray;
          const top = Math.max(0, Math.ceil(y0 - h)), bot = Math.min(H - 1, Math.ceil(y0 + 22));
          for (let y = top; y <= bot; y++) {
            let a, f;
            const dist = y - y0;
            if (dist >= 0) { a = Math.exp(-dist / 5); f = 0; }
            else { f = -dist / h; if (f >= 1) continue; a = Math.pow(1 - f, 1.6); }
            a += 0.35 * Math.exp(-Math.abs(dist) / 4); // soft bright band along the lower edge
            a *= I;
            const g = Math.min(1, Math.pow(f, 0.8)), p = y * W + x, o = p * 3;
            alp[p] += a;
            rgb[o] += a * (cols.low[0] + (cols.high[0] - cols.low[0]) * g);
            rgb[o + 1] += a * (cols.low[1] + (cols.high[1] - cols.low[1]) * g);
            rgb[o + 2] += a * (cols.low[2] + (cols.high[2] - cols.low[2]) * g);
          }
        }
      }
      for (let p = 0, i = 0, o = 0; p < alp.length; p++, i += 3, o += 4) {
        const A = alp[p];
        if (A < 0.004) continue;
        d[o] = rgb[i] / A; d[o + 1] = rgb[i + 1] / A; d[o + 2] = rgb[i + 2] / A;
        d[o + 3] = Math.min(255, A * 330);
      }
      ctx.putImageData(img, 0, 0);
      // one-time soften so column edges and the lower rim blend smoothly
      const out = cv.getContext('2d');
      out.clearRect(0, 0, W, H);
      out.filter = 'blur(3px)';
      out.drawImage(scratch, 0, 0);
      out.filter = 'blur(1px)';
      out.globalAlpha = 0.6;
      out.drawImage(scratch, 0, 0);
      out.globalAlpha = 1;
      out.filter = 'none';
      // soft top/bottom fade baked in (used to be a CSS mask = an extra GPU pass every frame)
      const fade = out.createLinearGradient(0, 0, 0, H);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(0.18, 'rgba(0,0,0,0.95)');
      fade.addColorStop(0.8, 'rgba(0,0,0,0.95)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      out.globalCompositeOperation = 'destination-in';
      out.fillStyle = fade;
      out.fillRect(0, 0, W, H);
      out.globalCompositeOperation = 'source-over';
    }
    function auroraColours() {
      const cs = getComputedStyle(html);
      const p = (n, f) => { const v = cs.getPropertyValue(n).split(',').map((x) => parseInt(x, 10)); return v.length === 3 && v.every((x) => !isNaN(x)) ? v : f; };
      return { low: mix(p('--sn-aur1', [90, 255, 170]), [120, 255, 160], 0.35), high: mix(p('--sn-aur2', [170, 110, 255]), [200, 80, 160], 0.2) };
    }
    let aOn = false, aKey = '';
    function paintAurora() {
      if (!aOn) return;
      const cols = auroraColours();
      const key = cols.low.join() + cols.high.join();
      if (key === aKey) return;
      aKey = key;
      renderCurtain(aurLayers[0], [
        { base: 0.6, amp: 0.12, k: 0.009, seed: 3, len: 0.55, gain: 1 },
        { base: 0.8, amp: 0.06, k: 0.006, seed: 211, len: 0.35, gain: 0.45 },
      ], cols);
      renderCurtain(aurLayers[1], [{ base: 0.5, amp: 0.1, k: 0.012, seed: 97, len: 0.45, gain: 0.75 }], cols);
    }
    let aBoost = 0;
    const applyAurora = () => {
      aOn = !!settings.aurora && !settings.lowLag && !reduced;
      aurora.classList.toggle('sn-on', aOn);
      if (aOn) paintAurora();
    };
    applyAurora();
    top.appendChild(bg);
    if (!top.classList.contains('Root__top-container')) bg.style.zIndex = '0'; // fallback host: keep the sky visible

    // star catalogue in normalized coords (generated for a 2560x1440 sky)
    const R = mulberry32(20211);
    const temps = [[170, 190, 255], [210, 222, 255], [255, 255, 255], [255, 255, 255], [255, 240, 225], [255, 214, 170]];
    const stars = [];
    for (let i = 0; i < 1700; i++) {
      const m = Math.pow(R(), 5); // most stars faint, a few bright
      stars.push({ x: R(), y: R(), r: 0.35 + m * 1.7, a: 0.22 + Math.pow(R(), 1.6) * 0.7 + m * 0.3, t: temps[(R() * temps.length) | 0], band: false });
    }
    // milky way: extra faint stars clustered along a diagonal band
    const band = { ax: -0.05, ay: 0.12, bx: 1.05, by: 0.88 };
    const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += R(); return s / 4 - 0.5; };
    for (let i = 0; i < 1100; i++) {
      const t = R();
      const off = gauss() * 0.22;
      stars.push({ x: band.ax + (band.bx - band.ax) * t - off * 0.6, y: band.ay + (band.by - band.ay) * t + off * 0.8, r: 0.3 + R() * 0.45, a: 0.15 + R() * 0.35, t: temps[2], band: true });
    }
    const blobs = [];
    for (let i = 0; i < 60; i++) {
      const t = R();
      const off = gauss() * 0.12;
      blobs.push({ x: band.ax + (band.bx - band.ax) * t - off * 0.6, y: band.ay + (band.by - band.ay) * t + off * 0.8, r: 0.04 + R() * 0.09, a: 0.012 + R() * 0.02, dark: R() < 0.22 });
    }
    const twinkleIdx = [];
    for (let i = 0; i < stars.length && twinkleIdx.length < 18; i++) if (!stars[i].band && stars[i].a > 0.55) twinkleIdx.push(i);
    const twinkleSet = new Set(twinkleIdx);

    let W = 0, H = 0, DPR = 1;

    function drawStars() {
      const ctx = starCanvas.getContext('2d');
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const starC = color('star', [255, 255, 255]);
      const glowC = color('star-glow', [255, 255, 255]);
      const skyC = color('sidebar', [20, 43, 68]);
      const diag = Math.hypot(W, H);

      if (settings.milkyWay) {
        ctx.globalCompositeOperation = 'lighter';
        const haze = mix(glowC, skyC, 0.35);
        for (const b of blobs) {
          if (b.dark) continue;
          const g = ctx.createRadialGradient(b.x * W, b.y * H, 0, b.x * W, b.y * H, b.r * diag);
          g.addColorStop(0, rgba(haze, b.a));
          g.addColorStop(1, rgba(haze, 0));
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.globalCompositeOperation = 'destination-out'; // faint dust lanes
        for (const b of blobs) {
          if (!b.dark) continue;
          const g = ctx.createRadialGradient(b.x * W, b.y * H, 0, b.x * W, b.y * H, b.r * diag * 0.5);
          g.addColorStop(0, `rgba(0,0,0,${b.a * 1.5})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
        }
      }

      ctx.globalCompositeOperation = 'source-over';
      const count = Math.round(1700 * clamp((W * H) / (2560 * 1440), 0.15, 1));
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (twinkleSet.has(i)) continue;
        if (s.band ? !settings.milkyWay : i >= count) continue;
        const x = s.x * W, y = s.y * H;
        const c = mix(starC, s.t, 0.3);
        if (s.r < 0.8) {
          ctx.fillStyle = rgba(c, s.a * (s.r + 0.3));
          ctx.fillRect(x, y, 1, 1);
        } else {
          if (s.r > 1.4) {
            const g = ctx.createRadialGradient(x, y, 0, x, y, s.r * 4.5);
            g.addColorStop(0, rgba(mix(c, glowC, 0.5), s.a * 0.35));
            g.addColorStop(1, rgba(glowC, 0));
            ctx.fillStyle = g;
            ctx.fillRect(x - s.r * 5, y - s.r * 5, s.r * 10, s.r * 10);
          }
          ctx.fillStyle = rgba(c, Math.min(1, s.a));
          ctx.beginPath();
          ctx.arc(x, y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function buildTwinkles() {
      twinkles.textContent = '';
      if (reduced || settings.lowLag) return;
      const tw = [];
      const starC = color('star', [255, 255, 255]);
      const frag = document.createDocumentFragment();
      twinkleIdx.forEach((idx, n) => {
        const s = stars[idx];
        const el = document.createElement('i');
        el.className = 'sn-tw' + (n < 4 ? ' sn-spike' : '');
        const c = mix(starC, s.t, 0.3);
        const size = n < 4 ? rand(9, 12) : rand(4, 7);
        const o = clamp(s.a, 0.5, 1), d = rand(3, 8), dl = rand(0, 8);
        el.style.cssText = `left:${(s.x * 100).toFixed(2)}%;top:${(s.y * 100).toFixed(2)}%;--s:${size.toFixed(1)}px;--c:${c.join(',')};--o:${o.toFixed(2)}`;
        frag.appendChild(el);
        // same twinkle as the old CSS one, but with fixed numbers: CSS variables inside keyframes made the
        // browser redo style work every frame on busy pages
        const e = 'ease-in-out';
        tw.push([el, [
          { opacity: o, easing: e }, { opacity: o * 0.3, offset: 0.4, easing: e }, { opacity: o * 0.45, offset: 0.55, easing: e },
          { opacity: 1, offset: 0.75, easing: e }, { opacity: o },
        ], { duration: d * 1000, delay: -dl * 1000, iterations: Infinity }]);
      });
      twinkles.appendChild(frag);
      tw.forEach(([el, k, t]) => el.animate(k, t));
    }

    // ---------- meteors ----------
    const RATES = { off: 0, calm: 5500, normal: 2600, shower: 750 }; // mean ms between meteors
    const BURST = { calm: 0.1, normal: 0.15, shower: 0.3 }; // chance of a little cluster
    const meteors = [];
    let mctx = meteorCanvas.getContext('2d');
    let running = false, last = 0, timer = 0, radiant = { x: 0, y: 0 };

    function pickRadiant() { radiant = { x: W * rand(0.8, 1.15), y: -H * rand(0.15, 0.45) }; }

    function makeMeteor(o = {}) {
      const diag = Math.hypot(W, H);
      const scale = clamp(diag / 2200, 0.6, 1.4);
      const fireball = o.fireball ?? Math.random() < 0.06;
      let x = o.x ?? rand(0.05, 1.0) * W;
      let y = o.y ?? rand(0, 0.65) * H;
      let dx, dy, f = 1;
      if (o.dx != null) { dx = o.dx; dy = o.dy; }
      else if (Math.random() < 0.15) { // sporadic meteor, own direction
        const a = rand(20, 160) * Math.PI / 180; dx = Math.cos(a); dy = Math.sin(a);
      } else { // shower meteor: flies away from the radiant; short near it (foreshortening)
        dx = x - radiant.x; dy = y - radiant.y;
        const d = Math.hypot(dx, dy); dx /= d; dy /= d;
        f = clamp(d / (0.9 * diag), 0.3, 1);
      }
      const shoot = color('shooting-star', [255, 255, 255]);
      const glow = color('shooting-star-glow', [255, 255, 255]);
      let trail = mix(shoot, glow, 0.5);
      trail = mix(trail, Math.random() < 0.5 ? [190, 215, 255] : [255, 236, 205], 0.15);
      if (fireball) trail = mix(trail, Math.random() < 0.6 ? [140, 255, 185] : [255, 185, 120], 0.35);
      if (o.color) trail = mix(o.color, [255, 255, 255], 0.2);
      const len = o.len ?? (fireball ? rand(600, 1000) : rand(220, 620)) * f * scale;
      const speed = (o.speed ?? (fireball ? rand(380, 600) : rand(550, 1150)) * scale) * clamp(settings.meteorSpeed || 1, 0.3, 3);
      return {
        x0: x, y0: y, dx, dy, len, life: len / speed, age: 0,
        width: o.width ?? (fireball ? rand(2.6, 3.4) : rand(1.1, 1.9)),
        maxTrail: o.maxTrail || (fireball ? rand(220, 320) : rand(80, 190)) * scale,
        rainbow: !!o.rainbow, rider: o.rider || null,
        peak: o.peak ?? (fireball ? 1.15 : rand(0.5, 1)),
        flareAt: rand(0.55, 0.8), flareAmp: Math.random() < 0.35 || fireball ? rand(0.3, 0.7) : 0,
        head: o.color ? mix([255, 255, 255], o.color, 0.25) : mix([255, 255, 255], shoot, 0.35), trail,
        trainLife: o.noTrain ? 0 : o.rainbow ? 0.7 : fireball ? rand(1.2, 1.8) : rand(0.35, 0.7),
        pts: [], fireball, fragmented: !fireball, hx: x, hy: y, b: 0, col: o.color || null,
      };
    }

    function spawn(o) {
      if (!W) return;
      meteors.push(makeMeteor(o));
      if (!o || !o.noTrain) spawnCount++;
      if (!running) { running = true; last = performance.now(); meteorCanvas.style.visibility = 'visible'; requestAnimationFrame(frame); }
    }
    // slow-PC detection: if meteor frames are consistently slow, draw them at lower resolution
    // (soft glowing streaks look the same, the GPU does far less work)
    let MS = 1, slowFrames = 0, fastFrames = 0, spawnCount = 0;
    let wishArmed = false, pendingWishFn = null;
    function noteFrame(dtMs) {
      if (MS < 1) return;
      if (dtMs > 26) slowFrames++; else fastFrames++;
      if (slowFrames + fastFrames >= 90) {
        if (slowFrames > 45) { MS = 0.6; sizeMeteorCanvas(); }
        slowFrames = fastFrames = 0;
      }
    }
    function sizeMeteorCanvas() {
      meteorCanvas.width = Math.round(W * MS); meteorCanvas.height = Math.round(H * MS);
      mctx = meteorCanvas.getContext('2d');
    }

    let energy = 0; // 0..1, set by the music reactor
    // real annual meteor showers: [start month, day], [end month, day], [peak month, day]
    const SHOWERS = [
      ['Quadrantids', [12, 28], [1, 12], [1, 3]], ['Lyrids', [4, 14], [4, 30], [4, 22]], ['Eta Aquariids', [4, 19], [5, 28], [5, 6]],
      ['Perseids', [7, 17], [8, 24], [8, 12]], ['Orionids', [10, 2], [11, 7], [10, 21]], ['Leonids', [11, 6], [11, 30], [11, 17]],
      ['Geminids', [12, 4], [12, 20], [12, 14]],
    ];
    function activeShower(d = new Date()) {
      const doy = (m, day) => { const t = new Date(d.getFullYear(), m - 1, day); return Math.floor((t - new Date(d.getFullYear(), 0, 0)) / 864e5); };
      const today = doy(d.getMonth() + 1, d.getDate());
      for (const [name, s, e, p] of SHOWERS) {
        let a = doy(s[0], s[1]), b = doy(e[0], e[1]), pk = doy(p[0], p[1]);
        let t = today;
        if (a > b) { if (t < a && t <= b) t += 365; b += 365; if (pk < a) pk += 365; } // shower crossing New Year
        if (t >= a && t <= b) return { name, fromPeak: Math.abs(t - pk) };
      }
      return null;
    }
    function showerBoost() {
      if (!settings.surprises) return 1;
      const s = activeShower();
      if (!s) return 1;
      const h = new Date().getHours(), night = h >= 20 || h < 5;
      return (s.fromPeak === 0 ? 2.6 : s.fromPeak <= 2 ? 1.9 : 1.3) * (night ? 1.15 : 1);
    }
    let quietUntil = 0;
    const hush = () => { quietUntil = performance.now() + 4000; };
    window.addEventListener('wheel', hush, { passive: true, capture: true });
    window.addEventListener('keydown', hush, { passive: true, capture: true });
    cleanups.push(() => { window.removeEventListener('wheel', hush, true); window.removeEventListener('keydown', hush, true); });
    function schedule() {
      clearTimeout(timer);
      const playing = html.classList.contains('sn-playing');
      const mean = (RATES[settings.meteors] || 0) / (1 + 2 * energy) * (playing ? 1 : 2.5) / showerBoost(); // calmer when paused; busier on real meteor shower nights
      if (!mean || reduced || settings.lowLag || document.hidden || html.classList.contains('sn-resting')) return; // resting: wake() restarts this
      const wait = clamp(-Math.log(1 - Math.random()) * mean, 350, mean * 3.5);
      timer = setTimeout(() => {
        // focus-friendly: no new shooting stars while you're scrolling or typing (motion at the edge of vision pulls the eyes)
        if (settings.focusCalm && performance.now() < quietUntil) return schedule();
        spawn();
        if (Math.random() < (BURST[settings.meteors] || 0.1)) { // occasional little burst
          const n = settings.meteors === 'shower' ? 2 + ((Math.random() * 3) | 0) : 1 + (Math.random() < 0.4);
          for (let i = 0; i < n; i++) setTimeout(spawn, rand(150, 900));
        }
        schedule();
      }, wait);
    }

    function draw(m) {
      const t = m.age / m.life;
      if (t <= 1) {
        // brighten -> (maybe flare) -> burn out, with slight flicker
        const base = smooth(0, 0.12, t) * (1 - smooth(0.6, 1, t));
        const flare = m.flareAmp * Math.exp(-Math.pow((t - m.flareAt) / 0.06, 2));
        m.b = clamp((base + flare) * m.peak * (0.92 + Math.random() * 0.16), 0, 1.3);
        const k = m.fireball ? 0.3 : 0.15; // atmospheric deceleration
        const p = m.len * (t * (1 + k) - k * t * t);
        m.hx = m.x0 + m.dx * p; m.hy = m.y0 + m.dy * p;
        if (m.trainLife) m.pts.push({ x: m.hx, y: m.hy, at: m.age, b: m.b });

        if (m.rider) {
          const ang = Math.atan2(m.dy, m.dx), flip = m.dx < 0;
          const tilt = (flip ? ang - Math.PI : ang) * 0.5 * 180 / Math.PI;
          m.rider.style.transform = `translate(${(m.hx - m.rider._w / 2).toFixed(1)}px, ${(m.hy - m.rider._h + 8).toFixed(1)}px) rotate(${tilt.toFixed(1)}deg) scaleX(${flip ? -1 : 1})`;
          m.rider.style.opacity = String(Math.min(1, m.b * 1.4));
        }
        if (m.rainbow && Math.random() < 0.95) {
          const back = rand(8, 70), side = rand(-10, 10), a = Math.atan2(m.dy, m.dx) + Math.PI + rand(-1.2, 1.2);
          spawn({ x: m.hx - m.dx * back - m.dy * side, y: m.hy - m.dy * back + m.dx * side, dx: Math.cos(a), dy: Math.sin(a), len: rand(14, 36), speed: rand(30, 90), width: 1.3, peak: 1, noTrain: true, color: hsl2rgb(rand(0, 360), 1, 0.7) });
        }
        if (!m.fragmented && t > 0.72) { // fireballs break apart
          m.fragmented = true;
          const n = 2 + ((Math.random() * 3) | 0);
          for (let i = 0; i < n; i++) {
            const a = Math.atan2(m.dy, m.dx) + rand(-0.12, 0.12);
            spawn({ x: m.hx, y: m.hy, dx: Math.cos(a), dy: Math.sin(a), len: rand(40, 130), speed: rand(300, 500), width: 0.8, peak: 0.55, fireball: false, noTrain: true, color: m.col || undefined });
          }
        }

        const a = Math.min(1, m.b);
        const L = Math.min(p, m.maxTrail * (0.6 + 0.4 * a));
        const tx = m.hx - m.dx * L, ty = m.hy - m.dy * L;
        const px = -m.dy, py = m.dx;
        const w = m.width * (0.7 + 0.5 * a);
        const taper = (width, alpha0) => {
          const g = mctx.createLinearGradient(m.hx, m.hy, tx, ty);
          if (m.rainbow) {
            const h0 = (performance.now() / 6) % 360;
            for (let k = 0; k <= 8; k++) g.addColorStop(k / 8, `hsla(${(h0 + k * 42) % 360},100%,66%,${(alpha0 * Math.pow(1 - k / 8, 1.2)).toFixed(3)})`);
          } else {
          g.addColorStop(0, rgba(m.trail, alpha0));
          g.addColorStop(0.3, rgba(m.trail, alpha0 * 0.45));
          g.addColorStop(1, rgba(m.trail, 0));
          }
          mctx.fillStyle = g;
          mctx.beginPath();
          mctx.moveTo(m.hx + px * width / 2, m.hy + py * width / 2);
          mctx.lineTo(m.hx - px * width / 2, m.hy - py * width / 2);
          mctx.lineTo(tx, ty);
          mctx.closePath();
          mctx.fill();
        };
        if (m.rainbow) drawRibbon(m);
        else {
          taper(w * 4, a * 0.12); // soft glow
          taper(w, a * 0.95);     // core streak
        }
        const hr = m.rainbow ? 14 + 4 * a : (3 + 4 * a) * (m.fireball ? 1.8 : 1);
        const g = mctx.createRadialGradient(m.hx, m.hy, 0, m.hx, m.hy, hr);
        g.addColorStop(0, rgba(m.head, a));
        g.addColorStop(0.3, rgba(m.head, a * 0.5));
        g.addColorStop(1, rgba(m.head, 0));
        mctx.fillStyle = g;
        mctx.fillRect(m.hx - hr, m.hy - hr, hr * 2, hr * 2);
      }
      // lingering ionized train
      if (m.rainbow && t > 1) drawRibbon(m);
      if (m.trainLife && m.pts.length > 1 && !m.rainbow) {
        while (m.pts.length && m.age - m.pts[0].at > m.trainLife) m.pts.shift();
        mctx.lineWidth = m.fireball ? 1.6 : 1;
        for (let i = 1; i < m.pts.length; i++) {
          const p0 = m.pts[i - 1], p1 = m.pts[i];
          const al = (m.fireball ? 0.3 : 0.16) * p1.b * (1 - (m.age - p1.at) / m.trainLife);
          if (al <= 0.004) continue;
          mctx.strokeStyle = m.rainbow ? `hsla(${(i * 7 + performance.now() / 6) % 360},100%,66%,${al.toFixed(3)})` : rgba(m.trail, al);
          mctx.beginPath(); mctx.moveTo(p0.x, p0.y); mctx.lineTo(p1.x, p1.y); mctx.stroke();
        }
      }
    }

    // cartoon rainbow ribbon: six bold flat stripes with a white outline, rounded ends and puffy clouds
    const RIBBON = ['#ff5a5f', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#9775fa'];
    function drawRibbon(m) {
      while (m.pts.length && m.age - m.pts[0].at > 1.1) m.pts.shift();
      const pts = m.pts;
      if (pts.length < 2) return;
      const band = 5.5, nx = -m.dy, ny = m.dx;
      const head = pts[pts.length - 1], tail = pts[0];
      const op = m.age > m.life ? Math.max(0, 1 - (m.age - m.life) / 0.6) : 1;
      if (op <= 0) return;
      mctx.save();
      mctx.globalCompositeOperation = 'source-over';
      mctx.lineCap = 'round'; mctx.lineJoin = 'round';
      const fade = (alpha) => { const g = mctx.createLinearGradient(head.x, head.y, tail.x, tail.y); g.addColorStop(0, alpha(1)); g.addColorStop(0.7, alpha(0.85)); g.addColorStop(1, alpha(0)); return g; };
      // white cartoon outline
      mctx.lineWidth = band * RIBBON.length + 5;
      mctx.strokeStyle = fade((k) => `rgba(255,255,255,${(0.9 * k * op).toFixed(3)})`);
      mctx.beginPath(); pts.forEach((p, i) => (i ? mctx.lineTo(p.x, p.y) : mctx.moveTo(p.x, p.y))); mctx.stroke();
      // the six stripes
      mctx.lineWidth = band + 0.6;
      RIBBON.forEach((c, k) => {
        const o = (k - (RIBBON.length - 1) / 2) * band;
        const rgb = [1, 3, 5].map((s) => parseInt(c.slice(s, s + 2), 16)).join(',');
        mctx.strokeStyle = fade((f) => `rgba(${rgb},${(f * op).toFixed(3)})`);
        mctx.beginPath();
        pts.forEach((p, i) => (i ? mctx.lineTo(p.x + nx * o, p.y + ny * o) : mctx.moveTo(p.x + nx * o, p.y + ny * o)));
        mctx.stroke();
      });
      // puffy clouds popping off the tail
      m.puffs = m.puffs || [];
      if (m.age <= m.life && (!m.lastPuff || m.age - m.lastPuff > 0.09)) {
        m.lastPuff = m.age;
        const p = pts[Math.floor(pts.length * rand(0, 0.35))];
        m.puffs.push({ x: p.x + nx * rand(-18, 18), y: p.y + ny * rand(-18, 18), at: m.age, r: rand(5, 9) });
      }
      m.puffs = m.puffs.filter((f) => m.age - f.at < 0.9);
      m.puffs.forEach((f) => {
        const k = (m.age - f.at) / 0.9, r = f.r * (1 + k * 1.4);
        mctx.fillStyle = `rgba(255,255,255,${(0.85 * (1 - k) * op).toFixed(3)})`;
        mctx.beginPath(); mctx.arc(f.x, f.y, r, 0, Math.PI * 2); mctx.arc(f.x + r * 0.9, f.y + r * 0.2, r * 0.75, 0, Math.PI * 2); mctx.arc(f.x - r * 0.8, f.y + r * 0.3, r * 0.65, 0, Math.PI * 2); mctx.fill();
      });
      mctx.restore();
    }

    function frame(now) {
      noteFrame(now - last);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      mctx.setTransform(MS, 0, 0, MS, 0, 0);
      mctx.clearRect(0, 0, W, H);
      mctx.globalCompositeOperation = 'lighter';
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.age += dt;
        if (m.rider && m.age > m.life) { m.rider.remove(); m.rider = null; }
        if (!m.ended && m.age > m.life) {
          m.ended = true;
          if (wishArmed && pendingWishFn && !m.rainbow && !m.col && m.trainLife && !m.fireball) { wishArmed = false; pendingWishFn(m.hx, m.hy); }
        }
        if (m.age > m.life + m.trainLife) { meteors.splice(i, 1); continue; }
        draw(m);
      }
      if (meteors.length) requestAnimationFrame(frame);
      else { running = false; mctx.clearRect(0, 0, W, H); meteorCanvas.style.visibility = 'hidden'; } // idle: nothing for the GPU to draw
    }

    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      starCanvas.width = Math.round(W * DPR); starCanvas.height = Math.round(H * DPR);
      sizeMeteorCanvas(); // soft streaks don't need hi-dpi
      pickRadiant();
      drawStars();
    }

    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(resize, 150); };
    const onVis = () => schedule();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);

    // redraw if the color scheme changes (e.g. switched from Marketplace)
    let sig = '';
    const sigNow = () => ['star', 'star-glow', 'sidebar', 'shooting-star'].map((n) => getComputedStyle(html).getPropertyValue('--spice-' + n)).join('|');
    const schemeTimer = setInterval(() => { const s = sigNow(); if (s !== sig) { sig = s; drawStars(); buildTwinkles(); } tintFromAlbum(); loadAudio(); }, 4000);

    // ---------- stars react to the music (beats + loudness) ----------
    const audio = { uri: '', beats: [], segs: [], drops: [], k: 0, avgLoud: -12, i: 0, j: 0, last: -1, status: 'idle' };
    async function loadAudio() {
      const S = window.Spicetify;
      const uri = S && S.Player && S.Player.data && (S.Player.data.item || S.Player.data.track || {}).uri;
      if (!uri || uri === audio.uri) return;
      audio.uri = uri; audio.beats = []; audio.segs = []; audio.drops = []; audio.i = audio.j = audio.k = 0; audio.last = -1;
      if (!S.getAudioData) { audio.status = 'getAudioData missing'; return; }
      try {
        const d = await S.getAudioData(uri);
        if (uri !== audio.uri) return;
        const bars = (d && d.bars || []).map((b) => b.start);
        let bi = 0;
        audio.beats = (d && d.beats || []).filter((b) => b.confidence > 0.1).map((b) => {
          while (bi < bars.length - 1 && bars[bi + 1] <= b.start + 0.06) bi++;
          return { start: b.start, confidence: b.confidence, down: bars.length ? Math.abs(bars[bi] - b.start) < 0.07 : false };
        });
        audio.segs = d && d.segments || [];
        const secs = (d && d.sections || []).filter((s) => isFinite(s.loudness));
        const peak = secs.length ? Math.max(...secs.map((s) => s.loudness)) : 0;
        audio.drops = [];
        secs.forEach((s, i) => {
          const prev = secs[i - 1];
          if (s.start > 12 && prev && s.loudness - prev.loudness >= 2 && s.loudness >= peak - 2.5) {
            const last = audio.drops[audio.drops.length - 1];
            if (!last || s.start - last >= 25) audio.drops.push(s.start); // no more than one storm per 25s
          }
        });
        audio.k = 0;
        const l = audio.segs.map((s) => s.loudness_max).filter((v) => isFinite(v));
        audio.avgLoud = l.length ? l.reduce((a, b) => a + b, 0) / l.length : -12;
        audio.status = audio.beats.length ? 'ok (' + audio.beats.length + ' beats)' : 'no beat data';
      } catch (e) { audio.status = 'failed: ' + (e && e.message || e); }
    }
    const find = (arr, sec) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].start < sec) lo = m + 1; else hi = m; } return lo; };
    let lastPulse = 0;
    function pulse(strength, down) {
      const now = performance.now();
      if (now - lastPulse < 400) return; // never more than 2.5 flashes per second
      lastPulse = now;
      const s = clamp(strength, 0.15, 1);
      const bs = clamp(settings.beatStrength, 0, 1);
      if (!bs) return;
      const r1 = 1 - 0.75 * bs, r2 = 1 - bs;
      const o = { duration: 420, easing: 'cubic-bezier(.15,.8,.3,1)' };
      starCanvas.animate([{ opacity: r1 + (1 - r1) * s }, { opacity: r1 }], o);
      if (twinkles.firstChild) twinkles.animate([{ opacity: r2 + (1 - r2) * s }, { opacity: r2 }], o);
      if (down || s > 0.7) {
        let peak = Math.min(0.75, (down ? 0.55 + 0.6 * s : 0.45 * s) * (0.4 + bs));
        // people are more sensitive to red flashes: tone the glow down for saturated reds (WCAG red-flash rule)
        const ac = albumRGB();
        if (ac && ac[0] / (ac[0] + ac[1] + ac[2] + 1) >= 0.6) peak *= 0.5;
        bloom.animate([{ opacity: peak }, { opacity: peak * 0.35, offset: 0.35 }, { opacity: 0 }], { duration: down ? 760 : 520, easing: 'cubic-bezier(.1,.7,.3,1)' });
      }
    }
    function albumRGB() {
      const v = getComputedStyle(html).getPropertyValue('--sn-album-rgb').split(',').map((n) => parseInt(n, 10));
      return v.length === 3 && v.every((n) => !isNaN(n)) ? v : null;
    }
    function reactOn() { return settings.reactive && !settings.lowLag && !reduced; }
    function applyReactBase() {
      // dim the stars slightly at rest so beats have room to brighten them
      const bs = clamp(settings.beatStrength, 0, 1);
      starCanvas.style.opacity = reactOn() ? String(1 - 0.75 * bs) : '';
      twinkles.style.opacity = reactOn() ? String(1 - bs) : '';
      if (!reactOn()) energy = 0;
    }
    let reactRaf = 0, reactIdle = 0;
    function reactStep() {
      const P = window.Spicetify && Spicetify.Player;
      const active = reactOn() && P && P.data && !document.hidden && !html.classList.contains('sn-resting') && P.isPlaying && P.isPlaying() && audio.beats.length;
      if (!active) { energy = 0; return -1; }
      // beatOffset (ms): positive = pulses later (e.g. Bluetooth headphones), negative = earlier
      const sec = ((P.getProgress() || 0) - (settings.beatOffset || 0)) / 1000;
      if (sec < audio.last - 0.25 || sec > audio.last + 1) { // seek
        audio.i = find(audio.beats, sec); audio.j = find(audio.segs, sec);
        audio.k = 0; while (audio.k < audio.drops.length && audio.drops[audio.k] <= sec) audio.k++;
      }
      while (audio.k < audio.drops.length && audio.drops[audio.k] <= sec) {
        if (sec - audio.drops[audio.k] < 0.6) meteorStorm();
        audio.k++;
      }
      audio.last = sec;
      let hit = null;
      while (audio.i < audio.beats.length && audio.beats[audio.i].start <= sec) {
        const b = audio.beats[audio.i++];
        if (sec - b.start < 0.12 && (!hit || b.confidence > hit.confidence)) hit = b; // skip stale beats after a hiccup
      }
      while (audio.j < audio.segs.length - 1 && audio.segs[audio.j + 1].start <= sec) audio.j++;
      const seg = audio.segs[audio.j];
      const loud = seg ? clamp((seg.loudness_max - audio.avgLoud + 4) / 10, 0, 1) : 0.4;
      energy = energy * 0.97 + loud * 0.03; // smoothed loudness drives meteor rate
      if (hit) pulse(Math.max(hit.confidence, 0.35) * (0.55 + loud * 0.6), hit.down);
      const nb = audio.beats[audio.i];
      return nb ? (nb.start - sec) * 1000 : 1000; // ms until the next beat
    }
    function reactFrame() {
      reactRaf = 0; reactIdle = 0;
      let next = -1;
      try { next = reactStep(); } catch (e) { next = -1; } // player not ready yet etc. -> just try again later
      // wake up right at the next beat (and at least every 250ms to catch seeks/pauses)
      reactIdle = setTimeout(reactFrame, next < 0 ? 300 : clamp(next - 2, 0, 250));
    }
    reactIdle = setTimeout(reactFrame, 500);
    cleanups.push(() => { cancelAnimationFrame(reactRaf); clearTimeout(reactIdle); });
    const hookAudio = () => {
      const P = window.Spicetify && Spicetify.Player;
      if (!P || !P.addEventListener) return setTimeout(hookAudio, 400);
      P.addEventListener('songchange', () => setTimeout(loadAudio, 300));
      loadAudio();
    };
    hookAudio();
    applyReactBase();

    // ---------- meteor storm: a burst of shooting stars when the song's drop/chorus hits ----------
    function meteorStorm() {
      if (!settings.dropStorm || settings.lowLag || reduced || document.hidden || html.classList.contains('sn-resting') || !W) return;
      const n = 9 + ((Math.random() * 6) | 0);
      for (let i = 0; i < n; i++) {
        setTimeout(() => spawn({ x: rand(0.1, 1.0) * W, y: rand(0, 0.55) * H }), i < 5 ? i * 45 : rand(200, 2600));
      }
      setTimeout(() => spawn({ fireball: true }), rand(300, 900));
    }

    // ---------- wish star: an album-coloured fireball each time the song changes ----------
    function wishStar() {
      if (!settings.wishStar || settings.lowLag || reduced || document.hidden || html.classList.contains('sn-resting') || !W) return;
      const v = getComputedStyle(html).getPropertyValue('--sn-album-rgb').split(',').map((n) => parseInt(n, 10));
      const col = v.length === 3 && v.every((n) => !isNaN(n)) ? v : null;
      spawn({ fireball: true, color: col, x: rand(0.45, 0.95) * W, y: rand(0.04, 0.3) * H, peak: 1.25 });
    }
    const hookWish = () => {
      const P = window.Spicetify && Spicetify.Player;
      if (!P || !P.addEventListener) return setTimeout(hookWish, 400);
      P.addEventListener('songchange', () => setTimeout(wishStar, 1200)); // after the album colours have loaded
    };
    hookWish();

    // ---------- golden star: liking the song that's playing sends a golden shooting star ----------
    function goldenStar(force) {
      if ((!settings.goldenStar && !force) || settings.lowLag || reduced || document.hidden || !W) return;
      spawn({ fireball: true, color: [255, 204, 92], x: rand(0.4, 0.92) * W, y: rand(0.03, 0.25) * H, peak: 1.4 });
      setTimeout(() => spawn({ color: [255, 226, 150], x: rand(0.3, 0.95) * W, y: rand(0.02, 0.3) * H, peak: 0.9 }), 260);
    }
    let heartUri = '', heartWas = null;
    const heartPoll = setInterval(() => {
      try {
        const P = window.Spicetify && Spicetify.Player;
        const it = P && P.data && (P.data.item || P.data.track);
        if (!it || !P.getHeart) return;
        const liked = !!P.getHeart();
        if (it.uri === heartUri && heartWas === false && liked) goldenStar();
        heartUri = it.uri; heartWas = liked;
      } catch (e) {}
    }, 600);
    cleanups.push(() => clearInterval(heartPoll));

    // ---------- rare comet: drifts slowly across the sky about every 20 minutes ----------
    let cometT = 0, cometEl = null, cometArt = null;
    function paintComet() {
      const cw = 640, ch = 170, nx = 600, ny = 85;
      const cv = document.createElement('canvas');
      cv.width = Math.round(cw * DPR); cv.height = Math.round(ch * DPR);
      const scratch = document.createElement('canvas');
      scratch.width = cv.width; scratch.height = cv.height;
      const s = scratch.getContext('2d');
      s.scale(DPR, DPR);
      // dust tail: broad, curved, warm white
      let g = s.createLinearGradient(nx, ny, 20, ny);
      g.addColorStop(0, 'rgba(255,244,225,0.55)'); g.addColorStop(0.3, 'rgba(255,236,210,0.22)'); g.addColorStop(0.65, 'rgba(255,232,205,0.06)'); g.addColorStop(0.9, 'rgba(255,230,200,0)');
      s.fillStyle = g;
      s.beginPath(); s.moveTo(nx, ny - 4);
      s.quadraticCurveTo(320, 44, 30, 6); s.lineTo(14, 84);
      s.quadraticCurveTo(320, 104, nx, ny + 5); s.closePath(); s.fill();
      // ion tail: thin, straight, blue
      g = s.createLinearGradient(nx, ny, 0, ny);
      g.addColorStop(0, 'rgba(160,200,255,0.6)'); g.addColorStop(0.6, 'rgba(150,190,255,0.12)'); g.addColorStop(0.95, 'rgba(140,180,255,0)');
      s.fillStyle = g;
      s.beginPath(); s.moveTo(nx, ny - 1.6); s.lineTo(0, ny - 10); s.lineTo(0, ny - 4); s.lineTo(nx, ny + 1.6); s.closePath(); s.fill();
      const ctx = cv.getContext('2d');
      ctx.filter = 'blur(' + (5 * DPR) + 'px)'; ctx.drawImage(scratch, 0, 0);
      ctx.filter = 'blur(' + (1.5 * DPR) + 'px)'; ctx.globalAlpha = 0.7; ctx.drawImage(scratch, 0, 0);
      ctx.filter = 'none'; ctx.globalAlpha = 1;
      ctx.scale(DPR, DPR);
      // coma + nucleus
      g = ctx.createRadialGradient(nx, ny, 0, nx, ny, 30);
      g.addColorStop(0, 'rgba(235,245,255,0.95)'); g.addColorStop(0.25, 'rgba(200,230,255,0.45)'); g.addColorStop(1, 'rgba(180,215,255,0)');
      ctx.fillStyle = g; ctx.fillRect(nx - 30, ny - 30, 60, 60);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(nx, ny, 2.2, 0, Math.PI * 2); ctx.fill();
      cv._w = cw; cv._h = ch; cv._nx = nx; cv._ny = ny;
      return cv;
    }
    function scheduleComet(ms) { clearTimeout(cometT); cometT = setTimeout(showComet, ms != null ? ms : rand(18, 22) * 60000); }
    function showComet(force) {
      if (force === true) { clearTimeout(cometT); }
      else if (!settings.comet) return scheduleComet(60000);
      if ( settings.lowLag || reduced || document.hidden || html.classList.contains('sn-resting') || !W) return scheduleComet(60000);
      if (!cometArt) cometArt = paintComet();
      if (cometEl) cometEl.remove();
      const cv = cometArt;
      cv.className = 'sn-comet';
      cv.style.width = cv._w + 'px'; cv.style.height = cv._h + 'px';
      const sc = clamp(Math.hypot(W, H) / 2200, 0.7, 1.25);
      const fromRight = Math.random() < 0.5;
      const y0 = rand(0.06, 0.28) * H, y1 = y0 + rand(0.04, 0.16) * H;
      const x0 = fromRight ? W + 120 : -cv._w * sc - 120, x1 = fromRight ? -cv._w * sc - 120 : W + 120;
      const ang = Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI;
      // the nucleus leads: element origin is the nucleus, tail trails behind it
      cv.style.transformOrigin = `${cv._nx}px ${cv._ny}px`;
      cv.style.left = -cv._nx + 'px'; cv.style.top = -cv._ny + 'px';
      const T = (x, y) => `translate(${x}px, ${y}px) rotate(${ang}deg) scale(${sc})`;
      cometEl = cv;
      bg.insertBefore(cv, meteorCanvas);
      const dur = rand(95, 125) * 1000;
      const a = cv.animate([
        { transform: T(x0, y0), opacity: 0 },
        { opacity: 0.9, offset: 0.12 },
        { opacity: 0.9, offset: 0.88 },
        { transform: T(x1, y1), opacity: 0 },
      ], { duration: dur, easing: 'linear', fill: 'forwards' });
      a.onfinish = () => { if (cometEl === cv) { cv.remove(); cometEl = null; } scheduleComet(); };
    }
    scheduleComet();
    cleanups.push(() => { clearTimeout(cometT); if (cometEl) cometEl.remove(); });

    // ---------- rare sky surprises (all happen on their own; only Cosmo reacts if you click him) ----------
    const eggOK = () => settings.surprises && !settings.lowLag && !reduced && !document.hidden && !html.classList.contains('sn-resting') && W > 0;
    const eggEls = new Set();
    function addEgg(el) { eggEls.add(el); bg.insertBefore(el, meteorCanvas); return el; }
    function dropEgg(el) { eggEls.delete(el); el.remove(); }
    const after = (ms) => new Promise((r) => setTimeout(r, ms));

    // UFO: glides in, hovers, beams up a star, zips away
    async function eggUfo() {
      const el = document.createElement('div');
      el.className = 'sn-egg sn-ufo';
      el.innerHTML = '<i class="sn-ufo-beam"></i><i class="sn-ufo-star"></i><div class="sn-ufo-ship"><i class="sn-ufo-dome"></i><i class="sn-ufo-body"></i><b></b><b></b><b></b></div>';
      addEgg(el);
      const y = rand(0.08, 0.22) * H, x1 = rand(0.35, 0.7) * W, fromLeft = Math.random() < 0.5;
      const x0 = fromLeft ? -120 : W + 120, x2 = fromLeft ? W + 160 : -160;
      const T = (x, yy, s = 1) => `translate(${x}px, ${yy}px) scale(${s})`;
      await el.animate([{ transform: T(x0, y - 40, 0.8) }, { transform: T(x1, y) }], { duration: 7000, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).finished;
      const bob = el.querySelector('.sn-ufo-ship').animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-4px)' }], { duration: 900, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      el.querySelector('.sn-ufo-beam').animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.2 }, { opacity: 0.85, offset: 0.8 }, { opacity: 0 }], { duration: 3600, fill: 'forwards' });
      await el.querySelector('.sn-ufo-star').animate([{ opacity: 0, transform: 'translate(-50%, 120px) scale(1)' }, { opacity: 1, offset: 0.25, transform: 'translate(-50%, 120px) scale(1)' }, { opacity: 1, offset: 0.85, transform: 'translate(-50%, 18px) scale(.5)' }, { opacity: 0, transform: 'translate(-50%, 10px) scale(.2)' }], { duration: 3600, fill: 'forwards' }).finished;
      await after(500);
      bob.cancel();
      await el.animate([{ transform: T(x1, y) }, { transform: T(x1 + (x2 - x1) * 0.08, y - 10, 0.95), offset: 0.3 }, { transform: T(x2, y - 90, 0.6) }], { duration: 1400, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'forwards' }).finished;
      dropEgg(el);
    }
    // satellite: a steady little light in a straight line, sometimes a brief bright flare
    async function eggSatellite() {
      const el = addEgg(Object.assign(document.createElement('div'), { className: 'sn-egg sn-sat' }));
      const fromLeft = Math.random() < 0.5, y0 = rand(0.05, 0.4) * H, y1 = y0 + rand(-0.15, 0.25) * H;
      const flare = Math.random() < 0.35;
      const frames = [{ transform: `translate(${fromLeft ? -20 : W + 20}px, ${y0}px)`, opacity: 0 }, { opacity: 0.85, offset: 0.08 }];
      if (flare) frames.push({ opacity: 0.85, offset: 0.46 }, { opacity: 1, offset: 0.5, filter: 'brightness(4)' }, { opacity: 0.85, offset: 0.54, filter: 'brightness(1)' });
      frames.push({ opacity: 0.85, offset: 0.92 }, { transform: `translate(${fromLeft ? W + 20 : -20}px, ${y1}px)`, opacity: 0 });
      await el.animate(frames, { duration: rand(40000, 60000), easing: 'linear', fill: 'forwards' }).finished;
      dropEgg(el);
    }
    // supernova: one star flares up bright blue-white, then cools to orange and fades
    async function eggSupernova() {
      const el = addEgg(Object.assign(document.createElement('div'), { className: 'sn-egg sn-nova', innerHTML: '<i class="sn-nova-hot"></i><i class="sn-nova-cool"></i>' }));
      el.style.left = rand(0.1, 0.9) * W + 'px'; el.style.top = rand(0.08, 0.6) * H + 'px';
      el.querySelector('.sn-nova-hot').animate([{ opacity: 0, transform: 'scale(.2)' }, { opacity: 1, transform: 'scale(1.15)', offset: 0.18 }, { opacity: 0.9, transform: 'scale(1)', offset: 0.35 }, { opacity: 0, transform: 'scale(.8)' }], { duration: 12000, easing: 'ease-out', fill: 'forwards' });
      await el.querySelector('.sn-nova-cool').animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 0, offset: 0.25 }, { opacity: 0.75, transform: 'scale(1)', offset: 0.5 }, { opacity: 0, transform: 'scale(1.3)' }], { duration: 22000, easing: 'ease-in-out', fill: 'forwards' }).finished;
      dropEgg(el);
    }
    // night owl: flies across once after an hour of listening without skipping
    async function eggOwl() {
      const el = addEgg(Object.assign(document.createElement('div'), { className: 'sn-egg sn-owl', innerHTML: '<svg viewBox="0 0 120 60" aria-hidden="true"><g class="sn-owl-wings"><path d="M60 30 C45 12 22 8 2 16 C18 20 30 26 40 34 C48 32 54 31 60 30Z M60 30 C75 12 98 8 118 16 C102 20 90 26 80 34 C72 32 66 31 60 30Z"/></g><ellipse cx="60" cy="34" rx="9" ry="12"/><circle cx="60" cy="22" r="7"/><path d="M54 17 l2-6 3 5Z M66 17 l-2-6 -3 5Z"/></svg>' }));
      const y = rand(0.08, 0.25) * H, fromLeft = Math.random() < 0.5;
      if (!fromLeft) el.firstChild.style.transform = 'scaleX(-1)';
      el.querySelector('.sn-owl-wings').animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(-0.55)' }], { duration: 420, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      await el.animate([{ transform: `translate(${fromLeft ? -140 : W + 140}px, ${y}px)` }, { transform: `translate(${W * 0.5}px, ${y - 30}px)`, offset: 0.5 }, { transform: `translate(${fromLeft ? W + 140 : -140}px, ${y + 10}px)` }], { duration: 14000, easing: 'linear', fill: 'forwards' }).finished;
      dropEgg(el);
    }
    // Cosmo, the StarryNight bunny astronaut (original pixel art)
    const COSMO_PAL = { W: '#f4f4f8', w: '#c9cbd6', P: '#ff9ec4', K: '#1b1b2a', G: 'rgba(170,220,255,0.42)', g: 'rgba(230,248,255,0.85)', R: '#e9eef7', r: '#9aa6bd', S: '#e3e9f4', s: '#a9b3c7', Y: '#ffd84a', B: '#6c7a94' };
    const COSMO_BODY = [
      '....rRRRRRRRRRr.....',
      '...rRGGGGGGGgGRr....',
      '..rRGGWWWWWWWgGRr...',
      '..rRGWWKWWWKWWGRr...',
      '..rRGWPWWKWWPWGRr...',
      '..rRGGWWWWWWWGGRr...',
      '...rRRGGGGGGGRRr....',
      '.....SSSSSSSSS......',
      '...wSSSYSSSSSSw.....',
      '..WwSSSSSSSSSSwW....',
      '.....SSSSSSSSS......',
      '.....sSS...SSs......',
      '.....BB.....BB......',
    ];
    const COSMO_EARS = [
      ['.......WW...WW......', '.......WP...WP......', '.......WP...WP......', '......WWP..WWP......'],
      ['...WW...............', '....WPW..WW.........', '.....WPW..WPW.......', '......WPWWWWP.......'],
    ];
    function paintCosmo(ears, wave, body) {
      const rows = ears.concat((body || COSMO_BODY).map((r, i) => (wave && i === 7 ? '.....SSSSSSSSSW.....' : wave && i === 8 ? '...wSSSYSSSSSSwW....' : wave && i === 9 ? '..WwSSSSSSSSSS......' : r)));
      const px = 4, cv = document.createElement('canvas');
      cv.width = rows[0].length * px; cv.height = rows.length * px;
      const c = cv.getContext('2d');
      rows.forEach((row, y) => [...row].forEach((ch, x) => { const col = COSMO_PAL[ch]; if (col) { c.fillStyle = col; c.fillRect(x * px, y * px, px, px); } }));
      return cv;
    }
    const cosmos = new Set();
    function makeCosmo() {
      const el = document.createElement('div');
      el.className = 'sn-egg sn-rider';
      const a = paintCosmo(COSMO_EARS[0], false), b = paintCosmo(COSMO_EARS[1], true);
      b.className = 'sn-flap';
      el.append(a, b);
      el._w = a.width; el._h = a.height;
      el.style.width = a.width + 'px'; el.style.height = a.height + 'px'; el.style.opacity = '0';
      cosmos.add(el);
      return addEgg(el);
    }
    // ---------- Cosmo cameos ----------
    const COSMO_SLEEP = COSMO_BODY.map((r, i) => (i === 3 ? '..rRGWWwwWWwwWGRr...' : i === 4 ? '..rRGWPWWWWWWPWGRr..'.slice(0, 20) : r));
    function cosmoSprite(cls, frames) {
      const el = document.createElement('div');
      el.className = 'sn-egg sn-rider ' + cls;
      frames.forEach((cv, i) => { if (i) cv.className = 'sn-flap'; el.appendChild(cv); });
      el._w = frames[0].width; el._h = frames[0].height;
      el.style.width = el._w + 'px'; el.style.height = el._h + 'px';
      cosmos.add(el);
      return addEgg(el);
    }
    // 1) floating slowly across the sky, gently tumbling
    async function cosmoFloat() {
      const el = cosmoSprite('sn-cosmo-float', [paintCosmo(COSMO_EARS[0], false), paintCosmo(COSMO_EARS[1], true)]);
      const ltr = Math.random() < 0.5, y0 = rand(0.12, 0.45) * H, y1 = y0 + rand(-0.1, 0.1) * H;
      const x0 = ltr ? -100 : W + 100, x1 = ltr ? W + 100 : -100, spin = (ltr ? 1 : -1) * rand(200, 320);
      await (el._anim = el.animate([
        { transform: `translate(${x0}px, ${y0}px) rotate(0deg)`, opacity: 0 },
        { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.92 },
        { transform: `translate(${x1}px, ${y1}px) rotate(${spin}deg)`, opacity: 0 },
      ], { duration: rand(26000, 34000), easing: 'linear', fill: 'forwards' })).finished;
      dropEgg(el);
    }
    // 2) peeking out from behind the vinyl and waving
    async function cosmoWave() {
      const v = document.querySelector('[data-testid="now-playing-bar"] [data-testid="cover-art-button"] img, .sn-zen-cover, .sn-dock-cover');
      const r = v && v.getBoundingClientRect();
      if (!r || r.width < 30) return cosmoFloat();
      const el = cosmoSprite('sn-cosmo-wave', [paintCosmo(COSMO_EARS[0], false), paintCosmo(COSMO_EARS[0], true)]);
      el.classList.add('sn-fastwave');
      const left = r.left < W / 2 ? false : true; // peek out on the side with more room
      const cx = left ? r.left + r.width * 0.15 : r.right - r.width * 0.15, cy = r.bottom - r.height * 0.25;
      const hidden = `translate(${cx - el._w / 2}px, ${cy - el._h / 2}px) rotate(0deg)`;
      const out = `translate(${cx - el._w / 2 + (left ? -48 : 48)}px, ${cy - el._h / 2 - 22}px) rotate(${left ? -14 : 14}deg)`;
      await el.animate([{ transform: hidden }, { transform: out }], { duration: 700, easing: 'cubic-bezier(.3,1.5,.6,1)', fill: 'forwards' }).finished;
      await after(3200);
      await el.animate([{ transform: out }, { transform: hidden }], { duration: 600, easing: 'ease-in', fill: 'forwards' }).finished;
      dropEgg(el);
    }
    // 3) napping on a constellation star, with little z's floating up
    function cosmoNap(cv) {
      const stars = cv && cv._stars;
      if (!stars || !stars.length) return;
      const [sx, sy] = stars[Math.floor(Math.random() * stars.length)];
      const el = cosmoSprite('sn-cosmo-nap', [paintCosmo(COSMO_EARS[1], false, COSMO_SLEEP)]);
      el.style.transform = `translate(${sx - el._w / 2}px, ${sy - el._h + 6}px) scale(0.75)`;
      el._nap = true;
      el._anim = el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 20000, fill: 'forwards' });
      el._anim.finished.then(() => dropEgg(el), () => {});
      for (let i = 0; i < 6; i++) setTimeout(() => {
        if (!el.isConnected || !el._nap) return;
        const z = addEgg(Object.assign(document.createElement('div'), { className: 'sn-egg sn-z', textContent: 'z' }));
        z.style.left = sx + 10 + 'px'; z.style.top = sy - el._h * 0.8 + 'px';
        z.animate([{ transform: 'translate(0,0) scale(.7)', opacity: 0 }, { opacity: 0.9, offset: 0.2 }, { transform: `translate(${rand(10, 22)}px, -38px) scale(1.2)`, opacity: 0 }], { duration: 2600, easing: 'ease-out', fill: 'forwards' }).finished.then(() => dropEgg(z));
      }, 1500 + i * 2500);
    }
    // click Cosmo: he does a happy flip and little hearts pop out (clicks on buttons, songs etc. are never touched)
    const UI_SEL = 'button, a, input, textarea, select, img, [role="button"], [role="row"], [role="link"], [role="slider"], [role="menuitem"], [role="tab"], [draggable="true"], [contenteditable="true"]';
    function cosmoAt(x, y, target) {
      if (!cosmos.size) return null;
      if (target && target.closest && target.closest(UI_SEL)) return null;
      for (const el of cosmos) {
        if (!el.isConnected) { cosmos.delete(el); continue; }
        if (parseFloat(getComputedStyle(el).opacity) < 0.3) continue;
        const r = el.getBoundingClientRect(), pad = 8;
        if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return el;
      }
      return null;
    }
    function cosmoHearts(el) {
      const r = el.getBoundingClientRect(), b = bg.getBoundingClientRect();
      const cx = r.left - b.left + r.width / 2, cy = r.top - b.top + r.height * 0.35;
      for (let i = 0; i < 7; i++) {
        const h = addEgg(Object.assign(document.createElement('div'), { className: 'sn-egg sn-cheart' + (i % 3 === 2 ? ' sn-spark' : ''), textContent: i % 3 === 2 ? '\u2726' : '\u2665' }));
        h.style.left = cx + 'px'; h.style.top = cy + 'px';
        const a = -Math.PI / 2 + rand(-1.1, 1.1), d = rand(26, 52);
        h.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { opacity: 1, offset: 0.2 },
          { transform: `translate(calc(-50% + ${(Math.cos(a) * d).toFixed(1)}px), calc(-50% + ${(Math.sin(a) * d - 14).toFixed(1)}px)) scale(1)`, opacity: 0 }],
          { duration: rand(900, 1300), delay: i * 40, easing: 'ease-out', fill: 'forwards' }).finished.then(() => dropEgg(h));
      }
    }
    function cosmoPoke(el) {
      const now = performance.now();
      if (el._poked && now - el._poked < 900) return;
      el._poked = now;
      if (el._nap) { // wakes up, waves hello, then drifts off
        el._nap = false;
        el.classList.remove('sn-cosmo-nap'); el.classList.add('sn-fastwave');
        const a = paintCosmo(COSMO_EARS[0], false), w = paintCosmo(COSMO_EARS[0], true);
        w.className = 'sn-flap'; el.replaceChildren(a, w);
        if (el._anim) el._anim.cancel();
        el.style.opacity = '1';
        el._anim = el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 3200, fill: 'forwards' });
        el._anim.finished.then(() => dropEgg(el), () => {});
      }
      [...el.children].forEach((cv) => cv.animate([
        { transform: 'translateY(0) rotate(0deg)' }, { transform: 'translateY(-16px) rotate(180deg)', offset: 0.45 },
        { transform: 'translateY(0) rotate(360deg)' }], { duration: 650, easing: 'cubic-bezier(.3,.7,.4,1)' }));
      cosmoHearts(el);
      if (el.classList.contains('sn-cosmo-float') && el._anim) el._anim.playbackRate = 2.5; // zooms off happily
    }
    const onCosmoDown = (e) => {
      if (!cosmos.size || e.button !== 0) return;
      const el = cosmoAt(e.clientX, e.clientY, e.target);
      if (el) cosmoPoke(el);
    };
    let hoverRaf = 0, hoverXY = null;
    const onCosmoMove = (e) => {
      if (!cosmos.size && !html.classList.contains('sn-cosmo-hover')) return;
      hoverXY = [e.clientX, e.clientY, e.target];
      if (!hoverRaf) hoverRaf = requestAnimationFrame(() => { hoverRaf = 0; html.classList.toggle('sn-cosmo-hover', !!cosmoAt(...hoverXY)); });
    };
    document.addEventListener('pointerdown', onCosmoDown, true);
    document.addEventListener('mousemove', onCosmoMove, { passive: true, capture: true });
    cleanups.push(() => { document.removeEventListener('pointerdown', onCosmoDown, true); document.removeEventListener('mousemove', onCosmoMove, true); html.classList.remove('sn-cosmo-hover'); });

    function cosmoCameo() { (Math.random() < 0.5 ? cosmoFloat : cosmoWave)(); }

    // ---------- shooting star wishes: a sparkly word left behind where a shooting star fades ----------
    const WISH_WORDS = ['dream', 'shine', 'wish', 'glow', 'hope', 'wonder', 'believe', 'drift', 'sparkle', 'breathe'];
    function showWish(x, y) {
      const word = WISH_WORDS[Math.floor(Math.random() * WISH_WORDS.length)];
      const el = addEgg(Object.assign(document.createElement('div'), { className: 'sn-egg sn-wish' }));
      [...word].forEach((ch) => { const s = document.createElement('span'); s.textContent = ch; el.appendChild(s); });
      el.style.left = Math.max(20, Math.min(W - 200, x - 50)) + "px";
      el.style.top = Math.max(20, Math.min(H - 60, y - 14)) + 'px';
      [...el.children].forEach((s, i) => s.animate([{ opacity: 0, transform: 'translateY(4px) scale(.6)', filter: 'blur(3px)' }, { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0)', offset: 0.35 }, { opacity: 1, offset: 0.7 }, { opacity: 0, transform: 'translateY(-6px)', filter: 'blur(2px)' }], { duration: 4200, delay: i * 90, easing: 'ease-out', fill: 'forwards' }));
      setTimeout(() => dropEgg(el), 4200 + word.length * 90 + 100);
    }
    pendingWishFn = showWish;

    // rainbow meteor: a big slow meteor whose tail flows through the whole spectrum, shedding rainbow sparkles
    function eggRainbow() {
      const ltr = Math.random() < 0.5, ang = rand(0.12, 0.3);
      spawn({ rainbow: true, rider: makeCosmo(), x: ltr ? -60 : W + 60, y: rand(0.08, 0.32) * H, dx: (ltr ? 1 : -1) * Math.cos(ang), dy: Math.sin(ang),
        len: W * 1.15, speed: rand(430, 520) * clamp(Math.hypot(W, H) / 2200, 0.7, 1.3), width: 6.5, peak: 1.25, maxTrail: rand(620, 760) });
    }
    // songs about the sky get a little burst of shooting stars
    const SPACE_RE = /(?:^|[^a-z])(star(?!t|e)|moon|sky|skies|space|galax|night|midnight|comet|meteor|aurora|planet|cosm|universe|nebula|orbit|lunar|stellar|astronaut|rocket|supernova|constellation)/i;
    function eggSpaceSong() {
      for (let i = 0; i < 4; i++) setTimeout(() => spawn({ x: rand(0.2, 1) * W, y: rand(0, 0.4) * H, peak: 1.1 }), 300 + i * rand(200, 450));
    }
    // midnight: the aurora briefly turns a rare pink-red
    function eggMidnight() {
      if (!aOn) return;
      const cs = html.style, a1 = cs.getPropertyValue('--sn-aur1'), a2 = cs.getPropertyValue('--sn-aur2');
      cs.setProperty('--sn-aur1', '255,95,175'); cs.setProperty('--sn-aur2', '255,70,90'); paintAurora();
      setTimeout(() => { a1 ? cs.setProperty('--sn-aur1', a1) : cs.removeProperty('--sn-aur1'); a2 ? cs.setProperty('--sn-aur2', a2) : cs.removeProperty('--sn-aur2'); paintAurora(); }, 90000);
    }
    // New Year: fireworks made of shooting stars
    function eggNewYear() {
      const cols = [[255, 210, 90], [255, 120, 200], [120, 220, 255], [150, 255, 160], [255, 255, 255]];
      for (let k = 0; k < 7; k++) setTimeout(() => {
        const cx = rand(0.2, 0.8) * W, cy = rand(0.12, 0.4) * H, col = cols[k % cols.length], n = 14;
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rand(-0.1, 0.1); spawn({ x: cx, y: cy, dx: Math.cos(a), dy: Math.sin(a), len: rand(70, 140), speed: rand(180, 260), width: 1.3, peak: 1, color: col }); }
      }, k * 1300);
    }
    // the dice: checked once a minute
    let listenSec = 0, owlShown = false, lastMidnight = '', songWatch = '';
    const eggTick = setInterval(() => {
      if (!eggOK()) return;
      const P = window.Spicetify && Spicetify.Player;
      let playing = false; try { playing = !!(P && P.isPlaying && P.isPlaying()); } catch (e) {}
      if (playing) listenSec += 60;
      if (!owlShown && listenSec >= 3600) { owlShown = true; eggOwl(); }
      const now = new Date(), key = now.toDateString();
      if (now.getHours() === 0 && now.getMinutes() === 0 && lastMidnight !== key) { lastMidnight = key; eggMidnight(); }
      const r = Math.random();
      if (r < 1 / 150) eggUfo();
      else if (r < 1 / 150 + 1 / 240) eggSupernova();
      else if (r < 1 / 150 + 1 / 240 + 1 / 40) eggSatellite();
      else if (r < 1 / 150 + 1 / 240 + 1 / 40 + 1 / 180) eggRainbow();
      else if (r < 1 / 150 + 1 / 240 + 1 / 40 + 1 / 180 + 1 / 200) cosmoCameo();
      if (Math.random() < 1 / 45) wishArmed = true; // the next shooting star leaves a word
    }, 60000);
    // New Year's midnight, exactly on time (only armed in the last day of the year)
    let nyT = 0;
    (function armNewYear() {
      const now = new Date(), ny = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0), ms = ny - now;
      if (ms > 0 && ms < 864e5) nyT = setTimeout(() => { if (eggOK()) eggNewYear(); }, ms);
    })();
    // skipping resets the night-owl timer; space songs get their burst
    const hookEggs = () => {
      const P = window.Spicetify && Spicetify.Player;
      if (!P || !P.addEventListener) return setTimeout(hookEggs, 500);
      let lastProg = 0, lastDur = 0;
      setInterval(() => { try { lastProg = P.getProgress() || 0; lastDur = P.getDuration() || 0; } catch (e) {} }, 2000);
      P.addEventListener('songchange', () => {
        if (lastDur && lastDur - lastProg > 8000) listenSec = 0; // skipped before the end
        setTimeout(() => {
          try {
            const it = P.data && (P.data.item || P.data.track); const title = it && (it.name || (it.metadata && it.metadata.title)) || '';
            if (title && title !== songWatch) { songWatch = title; if (eggOK() && SPACE_RE.test(title)) eggSpaceSong(); }
          } catch (e) {}
        }, 1500);
      });
    };
    hookEggs();
    cleanups.push(() => { clearInterval(eggTick); clearTimeout(nyT); eggEls.forEach((e) => e.remove()); });

    // ---------- constellations: real star patterns that slowly fade in and out ----------
    const CONSTS = [
      { name: 'Orion', s: [[0, 0], [0.75, 0.1], [0.25, 0.75], [0.38, 0.7], [0.5, 0.65], [0.2, 1.3], [0.85, 1.25], [0.4, -0.25]], e: [[7, 0], [7, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]] },
      { name: 'Big Dipper', s: [[0, 0], [0.05, 0.35], [0.45, 0.45], [0.5, 0.15], [0.85, 0.2], [1.15, 0.25], [1.45, 0.45]], e: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]] },
      { name: 'Cassiopeia', s: [[0, 0.1], [0.3, 0.5], [0.55, 0.2], [0.85, 0.45], [1.1, 0.05]], e: [[0, 1], [1, 2], [2, 3], [3, 4]] },
      { name: 'Cygnus', s: [[0.5, 0], [0.5, 0.45], [0.5, 1.1], [0.05, 0.35], [0.95, 0.55]], e: [[0, 1], [1, 2], [3, 1], [1, 4]] },
      { name: 'Lyra', s: [[0, 0], [0.2, 0.25], [0.35, 0.2], [0.45, 0.55], [0.3, 0.6]], e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]] },
      { name: 'Leo', s: [[0, 0.55], [0.15, 0.3], [0.35, 0.15], [0.5, 0.3], [0.45, 0.55], [1.1, 0.4], [1.3, 0.6], [1.05, 0.7]], e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [3, 5], [5, 6], [6, 7], [7, 4]] },
    ];
    let constT = 0, constEl = null, lastConst = -1;
    function clearConst() { if (constEl) { constEl.remove(); constEl = null; } }
    function scheduleConst(ms) { clearTimeout(constT); constT = setTimeout(showConstellation, ms != null ? ms : rand(40000, 90000)); }
    function showConstellation() {
      if (!settings.constellations || settings.lowLag || reduced || document.hidden || html.classList.contains('sn-resting') || !W) return scheduleConst();
      let idx;
      do { idx = (Math.random() * CONSTS.length) | 0; } while (idx === lastConst);
      lastConst = idx;
      const c = CONSTS[idx];
      const xs = c.s.map((p) => p[0]), ys = c.s.map((p) => p[1]);
      const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
      const k = rand(130, 210) * clamp(Math.hypot(W, H) / 2200, 0.7, 1.3) / Math.max(maxx - minx, maxy - miny);
      const pad = 16, cw = Math.ceil((maxx - minx) * k + pad * 2), ch = Math.ceil((maxy - miny) * k + pad * 2 + 16);
      const cv = document.createElement('canvas');
      cv.className = 'sn-const';
      cv.width = Math.round(cw * DPR); cv.height = Math.round(ch * DPR);
      const cL = Math.round(rand(0.06 * W, Math.max(0.06 * W, 0.9 * W - cw))), cT = Math.round(rand(0.05 * H, Math.max(0.05 * H, 0.45 * H - ch)));
      cv.style.cssText = `width:${cw}px;height:${ch}px;left:${cL}px;top:${cT}px`;
      const ctx = cv.getContext('2d');
      ctx.scale(DPR, DPR);
      const starC = color('star', [255, 255, 255]), glowC = color('star-glow', [255, 255, 255]);
      const pts = c.s.map((p) => [(p[0] - minx) * k + pad, (p[1] - miny) * k + pad]);
      ctx.strokeStyle = rgba(mix(starC, glowC, 0.5), 0.22);
      ctx.lineWidth = 0.8;
      for (const [a, b] of c.e) { // lines stop just short of each star
        const [x1, y1] = pts[a], [x2, y2] = pts[b];
        const d = Math.hypot(x2 - x1, y2 - y1), gx = (x2 - x1) / d * 5, gy = (y2 - y1) / d * 5;
        ctx.beginPath(); ctx.moveTo(x1 + gx, y1 + gy); ctx.lineTo(x2 - gx, y2 - gy); ctx.stroke();
      }
      pts.forEach(([x, y], i) => {
        const r = i % 3 === 0 ? 1.6 : 1.2;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
        g.addColorStop(0, rgba(glowC, 0.5)); g.addColorStop(1, rgba(glowC, 0));
        ctx.fillStyle = g; ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
        ctx.fillStyle = rgba(starC, 0.95); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      });
      ctx.font = '500 10px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
      ctx.textAlign = 'center';
      ctx.fillStyle = rgba(starC, 0.42);
      ctx.fillText(c.name.toUpperCase().split('').join(String.fromCharCode(8202)), cw / 2, ch - 6);
      clearConst();
      constEl = cv;
      bg.insertBefore(cv, meteorCanvas);
      const anim = cv.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.82 }, { opacity: 0 }], { duration: 30000, easing: 'ease-in-out', fill: 'forwards' });
      anim.onfinish = () => { if (constEl === cv) clearConst(); scheduleConst(); };
      cv._stars = pts.map(([x, y]) => [cL + x, cT + y]);
      if (Math.random() < 0.08) setTimeout(() => { if (constEl === cv && eggOK()) cosmoNap(cv); }, 4500);
    }
    const applyConst = () => { if (!settings.constellations || settings.lowLag) { clearConst(); } scheduleConst(settings.constellations ? 15000 : null); };
    scheduleConst(15000);
    cleanups.push(() => { clearTimeout(constT); clearConst(); });

    // ---------- album-colour sky ----------
    let tintFront = 0, tintKey = '', lastTint = null, lastTintError = '';
    function colorsFromImage(url) {
      return new Promise((res) => {
        if (!url) return res(null);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const c = document.createElement('canvas'); c.width = c.height = 24;
            const x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
            const d = x.getImageData(0, 0, 24, 24).data, px = [];
            for (let i = 0; i < d.length; i += 4) {
              const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
              const sat = mx ? (mx - mn) / mx : 0, lum = mx / 255;
              px.push({ c: [r, g, b], s: sat * (lum > 0.2 && lum < 0.97 ? 1 : 0.2), l: lum });
            }
            px.sort((p, q) => q.s - p.s);
            const avg = (arr) => [0, 1, 2].map((k) => Math.round(arr.reduce((t, p) => t + p.c[k], 0) / arr.length));
            const top = px.slice(0, Math.max(8, px.length * 0.15));
            const main = avg(top);
            const deep = avg(top.slice().sort((p, q) => p.l - q.l).slice(0, Math.ceil(top.length / 2))).map((v) => Math.round(v * 0.7));
            res({ main, deep });
          } catch (e) { res(null); }
        };
        img.onerror = () => res(null);
        img.src = url;
      });
    }
    const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
    async function tintFromAlbum() {
      const S = window.Spicetify;
      const show = (grad) => {
        const next = tints[1 - tintFront];
        next.style.background = grad;
        next.classList.add('sn-show');
        tints[tintFront].classList.remove('sn-show');
        tintFront = 1 - tintFront;
      };
      if (!settings.albumSky) { tintKey = ''; html.style.removeProperty('--sn-album-rgb'); tints.forEach((t) => t.classList.remove('sn-show')); return; }
      const uri = S && S.Player && S.Player.data && (S.Player.data.item || S.Player.data.track || {}).uri;
      if (!uri || uri === tintKey) return;
      tintKey = uri;
      try {
        let main = null, deep = null;
        if (S.colorExtractor) {
          try {
            const cols = await S.colorExtractor(uri);
            main = hex(cols && (cols.VIBRANT || cols.PROMINENT || cols.DESATURATED));
            deep = hex(cols && (cols.DARK_VIBRANT || cols.DESATURATED));
          } catch (e) {}
        }
        if (!main) { // backup: read the colours straight from the album cover
          const it = S.Player.data.item || S.Player.data.track || {};
          const md = it.metadata || {};
          const got = await colorsFromImage(imgUrl(md.image_url || md.image_large_url || md.image_small_url || (it.images && it.images[0] && it.images[0].url)));
          if (got) { main = got.main; deep = got.deep; }
        }
        if (uri !== tintKey) return;
        if (!main) { tintKey = ''; lastTintError = 'no colours found'; return; }
        deep = deep || main;
        lastTint = main;
        html.style.setProperty('--sn-album-rgb', mix(main, [255, 255, 255], 0.25).join(','));
        html.style.setProperty('--sn-aur1', mix(main, [90, 255, 170], 0.55).join(','));
        html.style.setProperty('--sn-aur2', mix(deep, [170, 110, 255], 0.5).join(','));
        setTimeout(paintAurora, 50);
        const sky = color('sidebar', [20, 43, 68]);
        // dull/brownish covers look like fog when added to the sky: darken and fade them
        const chroma = (c) => (Math.max(...c) - Math.min(...c)) / 255;
        const k = clamp(chroma(main) * 2.2, 0.45, 1) * clamp(settings.tintStrength, 0, 1.2) / 0.6;
        const a = mix(mix(main, sky, 0.3), [0, 0, 0], 0.25), b = mix(mix(deep, sky, 0.3), [0, 0, 0], 0.3);
        show(`radial-gradient(120% 75% at 85% 105%, ${rgba(a, 0.6 * k)}, transparent 70%),` +
             `radial-gradient(90% 65% at 10% 100%, ${rgba(b, 0.5 * k)}, transparent 70%),` +
             `linear-gradient(180deg, transparent 30%, ${rgba(mix(a, b, 0.5), 0.28 * k)} 100%)`);
      } catch (e) { tintKey = ''; lastTintError = String(e); }
    }
    const hookTint = () => {
      const P = window.Spicetify && Spicetify.Player;
      if (!P || !P.addEventListener) return setTimeout(hookTint, 400);
      P.addEventListener('songchange', () => setTimeout(tintFromAlbum, 300));
      tintFromAlbum();
    };
    hookTint();

    resize();
    sig = sigNow();
    buildTwinkles();
    schedule();

    cleanups.push(() => {
      clearTimeout(timer); clearInterval(schemeTimer);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      bg.remove();
    });

    return { redraw: drawStars, reschedule: schedule, retwinkle: buildTwinkles, retint: () => { tintKey = ''; tintFromAlbum(); }, dropsInfo: () => audio.drops.map((t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')).join(', ') || 'none found', react: applyReactBase, aurora: applyAurora, storm: meteorStorm, golden: goldenStar, eggs: { 'cosmo-float': cosmoFloat, 'cosmo-wave': cosmoWave, 'cosmo-nap': () => { showConstellation(); setTimeout(() => cosmoNap(constEl), 5000); }, wish: () => { wishArmed = true; spawn({ fireball: false }); }, rainbow: eggRainbow, ufo: eggUfo, satellite: eggSatellite, supernova: eggSupernova, owl: eggOwl, spacesong: eggSpaceSong, midnight: eggMidnight, newyear: eggNewYear }, shower: (d) => activeShower(d ? new Date(d) : new Date()), comet: showComet, consts: applyConst, spawned: () => spawnCount, showConst: showConstellation, perfInfo: () => (MS < 1 ? 'slow PC: light shooting stars' : 'normal'), audioInfo: () => audio.status, tintInfo: () => ({ albumSky: settings.albumSky, colorExtractor: !!(window.Spicetify && Spicetify.colorExtractor), lastTint, lastTintError, tintKey }), spawn };
  }

  // ---------- right panel collapse detection ----------
  function watchPanel() {
    let seen = false;
    let watched = null, lastKey = '';
    const apply = (w) => {
      const collapsed = seen && w < 200;
      const key = collapsed + ':' + Math.round(w);
      if (key === lastKey) return;
      lastKey = key;
      document.body.classList.toggle('starrynight-sidebar-collapsed', collapsed);
      const top = document.querySelector('.Root__top-container');
      if (top) collapsed ? top.style.removeProperty('--starrynight-panel-width') : top.style.setProperty('--starrynight-panel-width', Math.round(w) + 'px');
    };
    const ro = window.ResizeObserver ? new ResizeObserver((ents) => {
      const e = ents[ents.length - 1];
      apply(e.borderBoxSize && e.borderBoxSize[0] ? e.borderBoxSize[0].inlineSize : e.target.getBoundingClientRect().width);
    }) : null;
    const check = () => {
      const aside = document.querySelector('.Root__right-sidebar, aside#Desktop_PanelContainer_Id, [data-testid="right-sidebar"]');
      if (aside) seen = true;
      if (aside !== watched) {
        if (ro) { if (watched) ro.unobserve(watched); if (aside) ro.observe(aside); }
        watched = aside;
        apply(aside ? aside.getBoundingClientRect().width : 0);
      } else if (!ro && aside) apply(aside.getBoundingClientRect().width);
    };
    check();
    const iv = setInterval(check, ro ? 1500 : 600); // only looks for the panel appearing/disappearing (no layout cost)
    cleanups.push(() => { clearInterval(iv); ro && ro.disconnect(); });
  }

  // ---------- centered play bar ----------
  const ICONS = {
    play: '<path d="M8 5.6v12.8c0 .8.9 1.3 1.6.9l10-6.4c.6-.4.6-1.4 0-1.8l-10-6.4C8.9 4.3 8 4.8 8 5.6z"/>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/>',
    next: '<path d="M5.5 5.8v12.4c0 .8.9 1.2 1.5.8l8.6-6.2c.5-.4.5-1.2 0-1.6L7 5c-.6-.4-1.5 0-1.5.8z"/><rect x="16.5" y="5" width="2.2" height="14" rx="1.1"/>',
    prev: '<path d="M18.5 5.8v12.4c0 .8-.9 1.2-1.5.8l-8.6-6.2c-.5-.4-.5-1.2 0-1.6L17 5c.6-.4 1.5 0 1.5.8z"/><rect x="5.3" y="5" width="2.2" height="14" rx="1.1"/>',
    shuffle: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17h2.5c2 0 3.1-.9 4.2-2.6l3.6-5.3C14.4 7.5 15.5 7 17.5 7H21"/><path d="M18.5 4.5 21 7l-2.5 2.5"/><path d="M3 7h2.5c1.6 0 2.6.5 3.5 1.6"/><path d="M14.6 15.4c.9 1.1 1.9 1.6 2.9 1.6H21"/><path d="m18.5 14.5 2.5 2.5-2.5 2.5"/></g>',
    repeat: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12V9.5A3.5 3.5 0 0 1 7.5 6H20"/><path d="m17 3 3 3-3 3"/><path d="M20 12v2.5a3.5 3.5 0 0 1-3.5 3.5H4"/><path d="m7 21-3-3 3-3"/></g><text class="sn-one" x="12" y="14.6" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor">1</text>',
    heart: '<path d="M12 20s-7.2-4.4-8.9-8.8C1.9 8 4 4.8 7.2 4.8c1.9 0 3.4 1 4.8 2.9 1.4-1.9 2.9-2.9 4.8-2.9 3.2 0 5.3 3.2 4.1 6.4C19.2 15.6 12 20 12 20z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    vol: '<path d="M4 9.2h3.2L12 5.4v13.2l-4.8-3.8H4z"/><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path class="sn-w1" d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path class="sn-w2" d="M18 6.5a8 8 0 0 1 0 11"/><path class="sn-x" d="m16 9.5 5 5m0-5-5 5"/></g>',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${ICONS[name]}</svg>`;
  const fmt = (ms) => {
    if (!isFinite(ms) || ms < 0) ms = 0;
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
  };
  const imgUrl = (u) => (!u ? '' : u.startsWith('spotify:image:') ? 'https://i.scdn.co/image/' + u.slice(14) : u.startsWith('http') ? u : '');

  let dock = null;
  function mountDock() {
    if (dock) return;
    const P = () => window.Spicetify && Spicetify.Player;
    const el = document.createElement('div');
    el.className = 'sn-dock';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Playback controls');
    el.innerHTML = `
      <div class="sn-dock-track">
        <img class="sn-dock-cover" alt="">
        <div class="sn-dock-meta"><a class="sn-dock-title"></a><a class="sn-dock-artist"></a></div>
        <button class="sn-btn sn-heart" title="Save to Liked Songs">${svg('heart')}</button>
      </div>
      <div class="sn-dock-center">
        <div class="sn-dock-controls">
          <button class="sn-btn sn-shuffle" title="Shuffle">${svg('shuffle')}</button>
          <button class="sn-btn sn-prev" title="Previous">${svg('prev')}</button>
          <button class="sn-btn sn-play" title="Play">${svg('play')}</button>
          <button class="sn-btn sn-next" title="Next">${svg('next')}</button>
          <button class="sn-btn sn-repeat" title="Repeat">${svg('repeat')}</button>
        </div>
        <div class="sn-dock-progress">
          <span class="sn-time sn-cur">0:00</span>
          <div class="sn-bar sn-seek" role="slider" tabindex="0" aria-label="Seek"><div class="sn-fill"></div><div class="sn-kw"><i class="sn-knob"></i></div></div>
          <span class="sn-time sn-dur">0:00</span>
        </div>
      </div>
      <div class="sn-dock-side">
        <button class="sn-btn sn-mute" title="Mute">${svg('vol')}</button>
        <div class="sn-bar sn-vol" role="slider" tabindex="0" aria-label="Volume"><div class="sn-fill"></div><div class="sn-kw"><i class="sn-knob"></i></div></div>
      </div>`;
    document.body.appendChild(el);
    const $ = (s) => el.querySelector(s);
    const on = (s, fn) => $(s).addEventListener('click', () => { try { fn(); } catch (e) {} setTimeout(syncState, 150); });

    on('.sn-play', () => P().togglePlay());
    on('.sn-prev', () => P().back());
    on('.sn-next', () => P().next());
    on('.sn-shuffle', () => P().toggleShuffle());
    on('.sn-repeat', () => P().toggleRepeat());
    on('.sn-heart', () => P().toggleHeart());
    on('.sn-mute', () => P().toggleMute());

    const nav = (uri) => {
      try {
        const [, type, id] = String(uri || '').split(':');
        if (type && id) Spicetify.Platform.History.push(`/${type}/${id}`);
      } catch (e) {}
    };
    $('.sn-dock-title').addEventListener('click', () => nav(P()?.data?.item?.metadata?.album_uri));
    $('.sn-dock-artist').addEventListener('click', () => nav(P()?.data?.item?.metadata?.artist_uri));

    // draggable bars
    function bar(selector, onMove, onCommit) {
      const b = $(selector);
      let dragging = false;
      const frac = (e) => { const r = b.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); };
      b.addEventListener('pointerdown', (e) => { dragging = true; b.setPointerCapture(e.pointerId); b.classList.add('sn-drag'); onMove(frac(e)); });
      b.addEventListener('pointermove', (e) => { if (dragging) onMove(frac(e)); });
      b.addEventListener('pointerup', (e) => { if (!dragging) return; dragging = false; b.classList.remove('sn-drag'); onCommit(frac(e)); });
      return () => dragging;
    }
    // transform-only (GPU) instead of width: no page re-layout while the bar moves
    const setFill = (s, f) => { $(s + ' .sn-fill').style.transform = 'scaleX(' + f.toFixed(4) + ')'; $(s + ' .sn-kw').style.transform = 'translateX(' + (f * 100).toFixed(3) + '%)'; };
    let seekPreview = null;
    const seeking = bar('.sn-seek', (f) => { seekPreview = f; setFill('.sn-seek', f); $('.sn-cur').textContent = fmt(f * (P()?.getDuration() || 0)); },
      (f) => { try { P().seek(clamp(f, 0, 0.999)); } catch (e) {} seekPreview = null; });
    const setVol = (f) => { try { P().setVolume(f); } catch (e) {} lastVol = f; setFill('.sn-vol', f); };
    bar('.sn-vol', setVol, setVol);
    $('.sn-vol').addEventListener('wheel', (e) => { e.preventDefault(); try { setVol(clamp((P().getVolume() || 0) - Math.sign(e.deltaY) * 0.05, 0, 1)); } catch (er) {} }, { passive: false });
    $('.sn-seek').addEventListener('keydown', (e) => { try { seekKey(e); } catch (er) {} });
    const seekKey = (e) => {
      const d = P()?.getDuration() || 0;
      if (!d || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      const ms = clamp((P().getProgress() || 0) + (e.key === 'ArrowRight' ? 5000 : -5000), 0, d - 500);
      try { P().seek(ms / d); } catch (er) {}
    };

    function syncTrack() {
      const item = P()?.data?.item || P()?.data?.track;
      html.classList.toggle('sn-no-track', !item);
      if (!item) return;
      const md = item.metadata || {};
      $('.sn-dock-title').textContent = item.name || md.title || '';
      $('.sn-dock-artist').textContent = (item.artists && item.artists.map((a) => a.name).join(', ')) || md.artist_name || '';
      const src = imgUrl(md.image_url || md.image_large_url || md.image_small_url || item.images?.[0]?.url);
      const cover = $('.sn-dock-cover');
      if (src && cover.getAttribute('src') !== src) cover.src = src;
      cover.style.visibility = src ? 'visible' : 'hidden';
    }

    let lastPlayIcon = null, lastVol = -1;
    function syncState() {
      const p = P();
      if (!p) return;
      try {
        const playing = p.isPlaying();
        if (playing !== lastPlayIcon) {
          lastPlayIcon = playing;
          $('.sn-play').innerHTML = svg(playing ? 'pause' : 'play');
          $('.sn-play').title = playing ? 'Pause' : 'Play';
        }
        html.classList.toggle('sn-playing', playing);
        document.body.classList.toggle('starrynight-is-playing', playing);
        $('.sn-shuffle').classList.toggle('sn-on', !!p.getShuffle());
        const rep = p.getRepeat() | 0;
        $('.sn-repeat').classList.toggle('sn-on', rep > 0);
        $('.sn-repeat').classList.toggle('sn-repeat-one', rep === 2);
        $('.sn-heart').classList.toggle('sn-on', !!p.getHeart());
        const vol = p.getVolume();
        const muted = p.getMute ? p.getMute() : vol === 0;
        $('.sn-mute').classList.toggle('sn-muted', muted || vol === 0);
        $('.sn-mute').classList.toggle('sn-quiet', !muted && vol > 0 && vol < 0.5);
        const vf = muted ? 0 : vol;
        if (vf !== lastVol) { lastVol = vf; setFill('.sn-vol', vf); }
      } catch (e) {}
    }

    let lastSec = -1, raf = 0, lastFill = -1;
    function tick() {
      raf = 0;
      try { tickInner(); } catch (e) {}
    }
    function tickInner() {
      const p = P();
      if (!p || !p.data) return;
      if (p && !seeking() && seekPreview == null) {
        const d = p.getDuration() || 0, pr = p.getProgress() || 0;
        const pf = d ? Math.round(clamp(pr / d, 0, 1) * 1000) / 1000 : 0;
        if (pf !== lastFill) { lastFill = pf; setFill('.sn-seek', pf); }
        const sec = Math.floor(pr / 1000);
        if (sec !== lastSec) { lastSec = sec; $('.sn-cur').textContent = fmt(pr); $('.sn-dur').textContent = fmt(d); }
      }
      if (p && p.isPlaying() && !document.hidden) raf = setTimeout(tick, 250);
    }
    const kick = () => { if (!raf) raf = setTimeout(tick, 0); };

    // keep the dock centred over the main view
    let placedMv = null, lastPlace = '';
    const placeRO = window.ResizeObserver ? new ResizeObserver(() => place()) : null;
    function place() {
      const mv = document.querySelector('.Root__main-view, [data-testid="main-view"], .main-view-container');
      if (mv !== placedMv && placeRO) { if (placedMv) placeRO.unobserve(placedMv); if (mv) placeRO.observe(mv); placedMv = mv; }
      const r = mv ? mv.getBoundingClientRect() : { left: 0, width: window.innerWidth };
      const key = Math.round(r.left) + ',' + Math.round(r.width);
      if (key === lastPlace) return;
      lastPlace = key;
      el.style.setProperty('--sn-cx', Math.round(r.left + r.width / 2) + 'px');
      el.style.setProperty('--sn-avail', Math.round(r.width) + 'px');
    }
    const findMv = () => { const mv = document.querySelector('.Root__main-view, [data-testid="main-view"], .main-view-container'); if (mv !== placedMv) place(); };

    const onSong = () => { syncTrack(); syncState(); lastSec = -1; kick(); };
    const onPlay = () => { syncState(); kick(); };
    const onProg = () => kick();
    const hook = () => {
      const p = P();
      if (!p || !p.addEventListener) return setTimeout(hook, 300);
      p.addEventListener('songchange', onSong);
      p.addEventListener('songchange', onSongReveal);
      p.addEventListener('onplaypause', onPlay);
      p.addEventListener('onprogress', onProg);
      onSong();
    };
    place();

    // auto-hide: show when the mouse comes near the bottom, hide ~2.5s after it leaves
    let hideT = 0;
    const reveal = (ms = 2500) => {
      el.classList.remove('sn-hidden');
      clearTimeout(hideT);
      if (settings.autoHide) hideT = setTimeout(() => {
        if (el.matches(':hover') || el.contains(document.activeElement) || seeking()) return reveal();
        el.classList.add('sn-hidden');
      }, ms);
    };
    const onMouse = (e) => { if (e.clientY > window.innerHeight - 170) reveal(); };
    document.addEventListener('mousemove', onMouse, { passive: true });
    el.addEventListener('focusin', () => reveal());
    const onSongReveal = () => reveal(3500);
    reveal(4000);
    hook();
    const poll = setInterval(() => { if (html.classList.contains('sn-no-track')) syncTrack(); syncState(); findMv(); kick(); }, 1000);
    window.addEventListener('resize', place);

    dock = {
      el,
      reveal,
      destroy() {
        clearInterval(poll); clearTimeout(raf); placeRO && placeRO.disconnect();
        window.removeEventListener('resize', place);
        clearTimeout(hideT);
        document.removeEventListener('mousemove', onMouse);
        const p = P();
        if (p && p.removeEventListener) { p.removeEventListener('songchange', onSongReveal); p.removeEventListener('songchange', onSong); p.removeEventListener('onplaypause', onPlay); p.removeEventListener('onprogress', onProg); }
        el.remove();
      },
    };
  }
  function unmountDock() { if (dock) { dock.destroy(); dock = null; } }

  // ---------- turntable: records coast to a stop and spin back up ----------
  const SPIN_SEL = '[data-testid="now-playing-bar"] [data-testid="cover-art-button"] img, [data-testid="now-playing-bar"] [data-testid="CoverSlotCollapsed__container"] img, [data-testid="now-playing-bar"] .main-nowPlayingWidget-coverArt img, [data-testid="now-playing-bar"] [data-testid="cover-art-image"], .sn-dock-cover, .sn-zen-cover';
  let spinWanted = true, rampId = 0;
  const spinAnims = () => {
    const out = [];
    document.querySelectorAll(SPIN_SEL).forEach((el) => {
      (el.getAnimations ? el.getAnimations() : []).forEach((a) => { if (a.animationName === 'spin') out.push(a); });
    });
    return out;
  };
  function setSpin(playing, instant) {
    if (playing === spinWanted && !instant) return;
    spinWanted = playing;
    const id = ++rampId;
    const anims = spinAnims();
    if (instant) { anims.forEach((a) => { a.playbackRate = 1; playing ? a.play() : a.pause(); }); return; }
    const dur = playing ? 900 : 1600, t0 = performance.now();
    if (playing) anims.forEach((a) => { a.playbackRate = 0.02; a.play(); });
    const step = (now) => {
      if (id !== rampId) return;
      const t = Math.min(1, (now - t0) / dur);
      const r = playing ? 1 - Math.pow(1 - t, 2) : Math.pow(1 - t, 2);
      anims.forEach((a) => { a.playbackRate = Math.max(0.001, r); });
      if (t < 1) requestAnimationFrame(step);
      else anims.forEach((a) => { a.playbackRate = 1; if (!playing) a.pause(); });
    };
    requestAnimationFrame(step);
  }
  // covers get re-rendered by Spotify: make new ones match the current state
  const spinGuard = setInterval(() => {
    if (spinWanted) return;
    spinAnims().forEach((a) => { if (a.playState === 'running' && a.playbackRate === 1) a.pause(); });
  }, 1000);
  cleanups.push(() => clearInterval(spinGuard));

  // ---------- background rest: pause the sky in place while you're in another app ----------
  // Spotify (unlike Chrome) keeps drawing even when a game covers it, so the theme pauses its own
  // animations exactly where they are and resumes them from the same frame: nothing reloads.
  const REST_AFTER = 45000;
  let restT = 0, pausedByRest = [];
  const resting = () => html.classList.contains('sn-resting');
  function ourAnims() {
    return document.getAnimations().filter((a) => {
      const t = a.effect && a.effect.target;
      return t && t.closest && (t.closest('.starrynight-bg-container') || t.matches(SPIN_SEL));
    });
  }
  function rest() {
    if (resting() || !settings.bgRest || document.hasFocus()) return;
    html.classList.add('sn-resting');
    pausedByRest = ourAnims().filter((a) => a.playState === 'running');
    pausedByRest.forEach((a) => { try { a.pause(); } catch (e) {} });
  }
  function wake() {
    clearTimeout(restT);
    if (!resting()) return;
    html.classList.remove('sn-resting');
    pausedByRest.forEach((a) => {
      try { if (a.animationName === 'spin' && !spinWanted) return; a.play(); } catch (e) {}
    });
    pausedByRest = [];
    if (sky) sky.reschedule();
  }
  function armRest() { clearTimeout(restT); if (settings.bgRest && !document.hasFocus()) restT = setTimeout(rest, REST_AFTER); }
  const onMove = () => { if (resting()) wake(); armRest(); };
  window.addEventListener('blur', armRest);
  window.addEventListener('focus', wake);
  document.addEventListener('mousemove', onMove, { passive: true });
  cleanups.push(() => { clearTimeout(restT); wake(); window.removeEventListener('blur', armRest); window.removeEventListener('focus', wake); document.removeEventListener('mousemove', onMove); });

  // play state for the spinning vinyl even when the dock is off
  function watchPlayState() {
    const p = window.Spicetify && Spicetify.Player;
    if (!p || !p.addEventListener) return setTimeout(watchPlayState, 300);
    const upd = () => {
      try {
        const playing = p.isPlaying();
        document.body.classList.toggle('starrynight-is-playing', playing);
        html.classList.toggle('sn-playing', playing);
        setSpin(playing);
      } catch (e) {}
    };
    p.addEventListener('onplaypause', upd);
    p.addEventListener('songchange', () => setTimeout(upd, 100));
    try { setSpin(p.isPlaying(), true); } catch (e) {}
    upd();
    cleanups.push(() => { p.removeEventListener && p.removeEventListener('onplaypause', upd); });
  }

  // ---------- fullscreen sky mode ----------
  let zen = null;
  function enterZen() {
    if (zen) return;
    const P = () => window.Spicetify && Spicetify.Player;
    const el = document.createElement('div');
    el.className = 'sn-zen';
    el.innerHTML = `
      <button class="sn-zen-exit" title="Exit (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      <div class="sn-zen-disc" title="Play / pause"><img class="sn-zen-cover" alt=""></div>
      <div class="sn-zen-title"></div>
      <div class="sn-zen-artist"></div>`;
    document.body.appendChild(el);
    html.classList.add('sn-zen-on');
    const $ = (s) => el.querySelector(s);
    const sync = () => {
      const it = P() && P().data && (P().data.item || P().data.track);
      if (!it) return;
      const md = it.metadata || {};
      $('.sn-zen-title').textContent = it.name || md.title || '';
      $('.sn-zen-artist').textContent = (it.artists && it.artists.map((a) => a.name).join(', ')) || md.artist_name || '';
      const src = imgUrl(md.image_xlarge_url || md.image_large_url || md.image_url || (it.images && it.images[0] && it.images[0].url));
      if (src && $('.sn-zen-cover').getAttribute('src') !== src) $('.sn-zen-cover').src = src;
      try { if (!P().isPlaying()) requestAnimationFrame(() => spinAnims().forEach((a) => { if (a.effect && a.effect.target === $('.sn-zen-cover')) a.pause(); })); } catch (e) {}
    };
    const onSong = () => setTimeout(sync, 200);
    $('.sn-zen-disc').addEventListener('click', () => { try { P().togglePlay(); } catch (e) {} });
    $('.sn-zen-exit').addEventListener('click', exitZen);
    const onKey = (e) => { if (e.key === 'Escape') exitZen(); };
    document.addEventListener('keydown', onKey);
    // hide the cursor after a few idle seconds
    let idleT = 0;
    const wake = () => { el.classList.remove('sn-idle'); clearTimeout(idleT); idleT = setTimeout(() => el.classList.add('sn-idle'), 2500); };
    el.addEventListener('mousemove', wake);
    wake();
    const p = P();
    if (p && p.addEventListener) p.addEventListener('songchange', onSong);
    sync();
    try { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
    zen = () => {
      clearTimeout(idleT);
      document.removeEventListener('keydown', onKey);
      if (p && p.removeEventListener) p.removeEventListener('songchange', onSong);
      el.remove();
      html.classList.remove('sn-zen-on');
      try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) {}
    };
  }
  function exitZen() { if (zen) { const f = zen; zen = null; f(); } }
  function setupZenButton() {
    const T = window.Spicetify && Spicetify.Topbar;
    if (!T || !T.Button) return setTimeout(setupZenButton, 600);
    try {
      const icon = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M8 1.2l1.3 3.5 3.5 1.3-3.5 1.3L8 10.8 6.7 7.3 3.2 6l3.5-1.3z"/><circle cx="13" cy="12.5" r="1.1"/><circle cx="3" cy="13" r=".8"/></svg>';
      const b = new T.Button('Fullscreen sky', icon, () => (zen ? exitZen() : enterZen()));
      cleanups.push(() => { try { b.deregister && b.deregister(); } catch (e) {} });
    } catch (e) {}
  }

  // ---------- fast markers (replace slow CSS ":has()" searches) ----------
  // The original theme found Spotify's panels with CSS rules like "a child that contains X somewhere
  // inside". The browser re-ran those searches whenever anything changed, e.g. every row added while
  // scrolling. Here we find the same elements once, put a class on them, and only look again when
  // Spotify actually adds/removes one of those panels. The CSS then just checks the class.
  const REL = '[data-testid="now-playing-bar"], .main-view-container, .YourLibraryX, aside, .Root__right-sidebar, ' +
    '.LayoutResizer__resize-bar, [data-testid*="lyric"], [role="columnheader"], #Desktop_PanelContainer_Id, ' +
    'button[aria-label*="Expand"], button[aria-label*="Expandir"], button[aria-label*="Mostrar"], ' +
    'button[aria-label*="Now Playing view"], button[aria-label*="ahora suena"], [data-testid="now-playing-widget"], [data-testid="now-playing-widget"] a, ' +
    '[data-testid="background-image"], .main-entityHeader-background, [style*="background-image"]';
  const LABEL_RE = /Expand|Expandir|Mostrar|Now Playing view|ahora suena/;
  function mark(el, cls, on) { if (el && el.classList && el.classList.contains(cls) !== !!on) el.classList.toggle(cls, !!on); }
  function clearMarks(cls) { document.querySelectorAll('.' + cls).forEach((e) => e.classList.remove(cls)); }
  function markAncestors(from, stop, cls, filter) {
    for (let e = from.parentElement; e && e !== stop; e = e.parentElement) { if (!filter || filter(e)) e.classList.add(cls); }
  }
  function retag() {
    const root = document.querySelector('.Root__top-container');
    if (!root) return;
    for (const ch of root.children) {
      if (ch.classList.contains('starrynight-bg-container')) continue;
      mark(ch, 'sn-c-npb', ch.querySelector('[data-testid="now-playing-bar"]'));
      mark(ch, 'sn-c-main', ch.querySelector('.main-view-container'));
      mark(ch, 'sn-c-lib', ch.querySelector('.YourLibraryX'));
      mark(ch, 'sn-c-npv', ch.querySelector('aside[aria-label*="Now playing view"], aside[aria-label*="ahora suena"]'));
      mark(ch, 'sn-c-npv2', ch.querySelector('aside[aria-label*="Now playing view"], aside[aria-label*="ahora suena"], aside#Desktop_PanelContainer_Id'));
      mark(ch, 'sn-c-resizer', ch.querySelector('.LayoutResizer__resize-bar'));
    }
    // elements between the library's top-level box and .YourLibraryX
    clearMarks('sn-lib-anc');
    root.querySelectorAll('.YourLibraryX').forEach((y) => {
      const top = [...root.children].find((c) => c.contains(y));
      if (top) markAncestors(y, top, 'sn-lib-anc');
    });
    // Now playing view header (the box holding the "Now Playing view" button)
    clearMarks('sn-npv-head');
    root.querySelectorAll('[aria-label="Now playing view"] button[aria-label*="Now Playing view"], [aria-label="Now playing view"] button[aria-label*="ahora suena"]').forEach((b) => {
      for (let e = b.parentElement; e; e = e.parentElement) {
        const gp = e.parentElement && e.parentElement.parentElement;
        if (gp && gp.matches && gp.matches('[aria-label="Now playing view"]')) { e.classList.add('sn-npv-head'); break; }
      }
    });
    // the box three levels above the right panel
    clearMarks('sn-panel-gp');
    const panel = document.querySelector('aside#Desktop_PanelContainer_Id');
    const gp = panel && panel.parentElement && panel.parentElement.parentElement && panel.parentElement.parentElement.parentElement;
    if (gp && gp.tagName === 'DIV') gp.classList.add('sn-panel-gp');
    // collapsed side panels (they show an "Expand" button)
    clearMarks('sn-expand');
    document.querySelectorAll('aside, .Root__right-sidebar').forEach((a) => {
      if (a.querySelector('button[aria-label*="Expand"], button[aria-label*="Expandir"], button[aria-label*="Mostrar"]')) a.classList.add('sn-expand');
    });
    // anything that contains lyrics keeps its own background
    clearMarks('sn-lyric-anc');
    document.querySelectorAll('aside [data-testid*="lyric"], [aria-label*="Now playing view"] [data-testid*="lyric"], [aria-label*="ahora suena"] [data-testid*="lyric"]').forEach((l) => markAncestors(l, null, 'sn-lyric-anc'));
    // the song-title box in the player (was "now-playing-widget > div:has(a) *": checked for every element on the page)
    clearMarks('sn-npw-a');
    document.querySelectorAll('[data-testid="now-playing-widget"] > div').forEach((d) => { if (d.querySelector('a')) d.classList.add('sn-npw-a'); });
    // artist page photo: soft fade into the sky, and it fades away as you scroll
    findHero();
    // playlist table header wrappers
    clearMarks('sn-colhdr');
    document.querySelectorAll('.main-view-container [role="columnheader"]').forEach((h) => {
      const mv = h.closest('.main-view-container');
      markAncestors(h, mv, 'sn-colhdr', (e) => e.getAttribute('role') === 'presentation');
    });
  }
  let hero = null, heroH = 400;
  function findHero() {
    const mv = document.querySelector('.main-view-container');
    if (!mv) return;
    const mr = mv.getBoundingClientRect();
    let found = null;
    mv.querySelectorAll('[data-testid="background-image"], .main-entityHeader-background, [style*="background-image"]').forEach((el) => {
      if (found) return;
      const r = el.getBoundingClientRect();
      const bgi = getComputedStyle(el).backgroundImage;
      if (r.width > mr.width * 0.6 && r.height > 180 && r.top < mr.top + 250 && /url\(/.test(bgi)) found = el;
    });
    if (hero && hero !== found) { hero.classList.remove('sn-hero'); hero.style.opacity = ''; }
    hero = found;
    if (hero) { hero.classList.add('sn-hero'); heroH = Math.max(250, hero.getBoundingClientRect().height); heroScroll(); }
  }
  let heroPending = false, heroTop = 0;
  function heroScroll(e) {
    if (!hero) return;
    if (e && e.target && typeof e.target.scrollTop === 'number') heroTop = e.target.scrollTop;
    if (heroPending) return;
    heroPending = true;
    requestAnimationFrame(() => {
      heroPending = false;
      if (!hero || !hero.isConnected) { hero = null; return; }
      const o = Math.max(0, Math.min(1, 1 - heroTop / (heroH * 0.75)));
      hero.style.opacity = o.toFixed(3);
    });
  }
  document.addEventListener('scroll', (e) => { if (hero && e.target && e.target.contains && e.target.contains(hero)) heroScroll(e); }, { capture: true, passive: true });
  let retagPending = false;
  const retagSoon = () => { if (!retagPending) { retagPending = true; requestAnimationFrame(() => { retagPending = false; try { retag(); } catch (e) {} }); } };
  const relevant = (n) => n.nodeType === 1 && (n.matches(REL) || !!n.querySelector(REL));
  function startTagger() {
    const root = document.querySelector('.Root__top-container');
    if (!root) return setTimeout(startTagger, 300);
    html.classList.add('sn-tagged');
    try { retag(); } catch (e) {}
    const mo = new MutationObserver((recs) => {
      if (retagPending) return;
      for (const r of recs) {
        if (r.type === 'attributes') {
          const t = r.target;
          if (t.tagName === 'BUTTON' && (LABEL_RE.test(t.getAttribute('aria-label') || '') || LABEL_RE.test(r.oldValue || ''))) return retagSoon();
          if (t.tagName === 'ASIDE') return retagSoon();
          continue;
        }
        for (const n of r.addedNodes) if (relevant(n)) return retagSoon();
        for (const n of r.removedNodes) if (relevant(n)) return retagSoon();
      }
    });
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label'], attributeOldValue: true });
    // Spotify keeps building its UI for a few seconds after start
    [800, 2500, 6000].forEach((t) => setTimeout(retagSoon, t));
    cleanups.push(() => mo.disconnect());
  }

  // ---------- CSS self-check ----------
  // The Marketplace can keep serving an old copy of user.css even when theme.js is new.
  // 1) the menu style lives here in the code, so it always works;
  // 2) if the loaded CSS is older than this code, fetch the current CSS from the same place
  //    theme.js came from and switch the old copy off.
  let cssInfo = 'checking';
  const INLINE_CSS = `
.sn-glass-menu {
  background: linear-gradient(180deg, rgba(var(--spice-rgb-sidebar-alt, 0,0,0), 0.84), rgba(var(--spice-rgb-sidebar, 20,43,68), 0.88)) !important;
  -webkit-backdrop-filter: blur(16px) saturate(140%) !important;
  backdrop-filter: blur(16px) saturate(140%) !important;
  border: 1px solid rgba(255, 255, 255, 0.12) !important;
  border-radius: 12px !important;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.55), 0 0 24px rgba(var(--sn-album-rgb, 255,255,255), 0.08) !important;
}
.sn-glass-menu ul[role="menu"], .sn-glass-menu [role="menu"] { background: transparent !important; border: 0 !important; box-shadow: none !important; backdrop-filter: none !important; }
.sn-hero { -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 35%, rgba(0,0,0,.55) 62%, transparent 92%) !important; mask-image: linear-gradient(180deg, #000 0%, #000 35%, rgba(0,0,0,.55) 62%, transparent 92%) !important; transition: opacity .12s linear; }`;
  function cssSelfCheck() {
    if (!document.getElementById('sn-inline-css')) {
      const st = document.createElement('style');
      st.id = 'sn-inline-css';
      st.textContent = INLINE_CSS;
      document.head.appendChild(st);
    }
    const sheets = [...document.styleSheets];
    const has = (sh, txt) => { try { return [...sh.cssRules].some((r) => r.cssText.indexOf(txt) >= 0); } catch (e) { return false; } };
    const marker = '.sn-css-v' + CSS_VERSION;
    if (sheets.some((sh) => has(sh, marker))) { cssInfo = 'current (v' + CSS_VERSION + ')'; return; }
    const stale = sheets.filter((sh) => sh.ownerNode && sh.ownerNode.id !== 'sn-inline-css' && has(sh, 'starrynight-bg-container'));
    if (!/^https?:/.test(SCRIPT_SRC)) { cssInfo = stale.length ? 'old CSS (local install, reinstall the theme)' : 'no theme CSS found'; return; }
    const url = SCRIPT_SRC.replace(/theme\.js.*$/, 'user.css') + '?v=' + CSS_VERSION + '&t=' + Date.now();
    cssInfo = 'old CSS found, downloading current';
    fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status)))).then((text) => {
      if (text.indexOf(marker) < 0) { cssInfo = 'downloaded CSS is not v' + CSS_VERSION + ' yet (GitHub still updating?)'; return; }
      let st = document.getElementById('sn-fresh-css');
      if (!st) { st = document.createElement('style'); st.id = 'sn-fresh-css'; document.head.appendChild(st); }
      st.textContent = text;
      stale.forEach((sh) => { sh.disabled = true; });
      cssInfo = 'replaced old CSS with v' + CSS_VERSION;
    }).catch((e) => { cssInfo = 'could not download current CSS: ' + e.message + ' (menu fix still active)'; });
  }

  // ---------- glass background for the profile dropdown ----------
  // Spotify's class names for this dropdown change between versions, so we find it by our own
  // "StarryNight settings" item (which is always in it) and mark the box around it.
  const MENU_TEXT = 'StarryNight settings';
  let menuInfo = 'not opened yet';
  function findProfileMenu() {
    // find our own item anywhere on the page (fast, built-in XPath search)
    const res = document.evaluate("//*[normalize-space(text())='" + MENU_TEXT + "']", document.body, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    let item = null;
    for (let i = 0; i < res.snapshotLength; i++) {
      const n = res.snapshotItem(i);
      if (!n.closest('.sn-settings') && n.getBoundingClientRect().width > 0) { item = n; break; }
    }
    if (!item) return false;
    // the menu list = smallest box holding both our item and "Log out"
    let list = item;
    while (list.parentElement && !/Log out|Cerrar sesi|Abmelden|Se d.connecter|Sair/i.test(list.textContent)) list = list.parentElement;
    const lr = list.getBoundingClientRect();
    // the dropdown's outer box = the first box above the list that is positioned on top of the page
    // (absolute/fixed) and at least as big as the list. Panels and page sections are never that.
    let box = null;
    for (let el = list, n = 0; el && el !== document.body && n < 12; el = el.parentElement, n++) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'absolute' && cs.position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.width >= lr.width - 2 && r.height >= lr.height - 2 && r.width < window.innerWidth * 0.7 && r.height < window.innerHeight * 0.95) { box = el; break; }
      if (r.width >= window.innerWidth * 0.7) break; // reached a full-screen layer: stop
    }
    if (!box) { box = list; menuInfo = 'no floating box found, styled the list'; }
    if (!box.classList.contains('sn-glass-menu')) {
      document.querySelectorAll('.sn-glass-menu').forEach((x) => x.classList.remove('sn-glass-menu'));
      box.classList.add('sn-glass-menu');
    }
    const r = box.getBoundingClientRect();
    menuInfo = 'styled ' + box.tagName.toLowerCase() + (typeof box.className === 'string' ? '.' + box.className.trim().split(/\s+/).filter((c) => c !== 'sn-glass-menu').slice(0, 2).join('.') : '') + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
    return true;
  }
  function startMenuGlass() {
    // the dropdown only appears after a click, so look right after clicks (no cost while scrolling)
    const onClick = () => {
      let tries = 0;
      const look = () => { let ok = false; try { ok = findProfileMenu(); } catch (e) { menuInfo = 'error: ' + e.message; } if (!ok && ++tries < 6) setTimeout(look, 120); };
      setTimeout(look, 60);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); }, true);
    cleanups.push(() => document.removeEventListener('click', onClick, true));
  }

  // ---------- layout + menu ----------
  let sky = null;
  function applyLayout() {
    html.dataset.snLayout = settings.layout;
    settings.layout === 'dock' ? mountDock() : unmountDock();
  }

  function applyLite() {
    html.classList.toggle('sn-lite', !!settings.lowLag);
    if (sky) { sky.retwinkle(); sky.reschedule(); sky.react(); sky.aurora(); }
  }

  // one place that applies any setting change
  function setSetting(k, v) {
    if (!(k in DEFAULTS)) return;
    settings[k] = v;
    save();
    switch (k) {
      case 'layout': applyLayout(); break;
      case 'meteors': sky && sky.reschedule(); break;
      case 'milkyWay': sky && sky.redraw(); break;
      case 'aurora': sky && sky.aurora(); break;
      case 'albumSky': case 'tintStrength': sky && sky.retint(); break;
      case 'reactive': case 'beatStrength': sky && sky.react(); break;
      case 'lowLag': applyLite(); sky && sky.consts(); break;
      case 'glass': html.classList.toggle('sn-glass', !!v); break;
      case 'autoHide': dock && dock.reveal(); break;
      case 'constellations': sky && sky.consts(); break;
      case 'bgRest': if (!v) wake(); else armRest(); break;
    }
  }

  // ---------- performance check: measures the user's own PC and says what's slow ----------
  function gpuName() {
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      if (!gl) return 'no WebGL';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    } catch (e) { return 'unknown'; }
  }
  function measure(ms) {
    return new Promise((res) => {
      const d = []; let last = 0, lt = 0;
      const po = window.PerformanceObserver ? new PerformanceObserver((l) => { lt += l.getEntries().length; }) : null;
      try { po && po.observe({ entryTypes: ['longtask'] }); } catch (e) {}
      const end = performance.now() + ms;
      const f = (t) => { if (last) d.push(t - last); last = t; if (t < end) requestAnimationFrame(f); else { po && po.disconnect(); d.sort((a, b) => a - b); const avg = d.reduce((a, b) => a + b, 0) / Math.max(1, d.length); res({ fps: Math.round(1000 / avg), p95: Math.round(d[Math.floor(d.length * 0.95)] || 0), freezes: lt }); } };
      requestAnimationFrame(f);
    });
  }
  async function perfCheck(report) {
    const bgEl = document.querySelector('.starrynight-bg-container');
    const aur = bgEl && bgEl.querySelector('.sn-aurora');
    const tw = bgEl && bgEl.querySelector('.sn-twinkles');
    const spins = () => spinAnims();
    const res = [];
    const step = async (label, on, off) => { report('Measuring: ' + label + '...'); try { on && on(); } catch (e) {} await new Promise((r) => setTimeout(r, 600)); const m = await measure(3500); try { off && off(); } catch (e) {} res.push(Object.assign({ label }, m)); };
    await step('everything on');
    if (aur && settings.aurora) await step('without aurora', () => { aur.style.display = 'none'; }, () => { aur.style.display = ''; });
    if (tw) await step('without twinkling stars', () => { tw.style.visibility = 'hidden'; tw.getAnimations({ subtree: true }).forEach((a) => a.pause()); }, () => { tw.style.visibility = ''; tw.getAnimations({ subtree: true }).forEach((a) => a.play()); });
    if (spinWanted && spins().length) await step('without spinning vinyl', () => spins().forEach((a) => a.pause()), () => { if (spinWanted) spins().forEach((a) => a.play()); });
    if (bgEl) await step('without the whole sky', () => { bgEl.style.display = 'none'; }, () => { bgEl.style.display = ''; });
    const base = res[0], best = res.reduce((a, b) => (b.fps > a.fps ? b : a), base);
    const gpu = gpuName();
    const softGpu = /swiftshader|basic render|llvmpipe|software/i.test(gpu);
    const sky = res.find((r) => r.label === 'without the whole sky');
    const tips = [];
    if (softGpu) tips.push('Hardware acceleration is OFF. Turn on Spotify Settings > Compatibility > "Enable hardware acceleration" and restart Spotify. This is the biggest fix.');
    if (!/current|replaced/.test(cssInfo)) tips.push('The theme CSS is outdated (' + cssInfo + '). Reinstall the theme from the Marketplace.');
    if (sky && sky.fps - base.fps >= Math.max(5, base.fps * 0.12)) {
      const parts = res.slice(1).filter((r) => r !== sky).sort((a, b) => b.fps - a.fps);
      const top = parts[0];
      if (top && top.fps - base.fps >= Math.max(4, base.fps * 0.08)) {
        if (/aurora/.test(top.label)) tips.push('The aurora is the heaviest part on this PC. Turn off Aurora, or use the Light preset.');
        else if (/twinkling/.test(top.label)) tips.push('The twinkling stars are the heaviest part on this PC. The Light preset or Low-lag mode helps.');
        else if (/vinyl/.test(top.label)) tips.push('The spinning vinyl is the heaviest part on this PC. Try the Classic bar layout (smaller vinyl).');
      } else tips.push('The sky as a whole is heavy for this graphics card. Use the Light preset; if still slow, Low-lag mode.');
    } else if (sky) tips.push("The sky isn't what slows Spotify down here (hiding it barely helps). Check other extensions such as Spicy Lyrics or Full Screen, and hardware acceleration.");
    if (!tips.length) tips.push('Everything runs well on this PC.');
    const lines = ['StarryNight performance check (' + (window.__snVersion || '') + ')', 'Screen: ' + screen.width + 'x' + screen.height + ' @' + (window.devicePixelRatio || 1) + 'x', 'GPU: ' + gpu, 'CSS: ' + cssInfo];
    res.forEach((r) => lines.push(r.label + ': ' + r.fps + ' fps, slowest frames ' + r.p95 + ' ms, freezes ' + r.freezes));
    return { res, tips, text: lines.concat(['Advice: ' + tips.join(' | ')]).join('\n') };
  }
  function openPerfCheck() {
    const wrap = document.createElement('div');
    wrap.className = 'sn-settings';
    wrap.innerHTML = '<div class="sn-set-card" role="dialog" aria-label="Performance check"><div class="sn-set-head"><span>Performance check</span><button class="sn-set-x" title="Close">x</button></div><div class="sn-set-body sn-perf-body"><p class="sn-perf-msg">This takes about 25 seconds. Parts of the sky will switch off for a moment while it measures. Please don\'t touch anything.</p></div><div class="sn-set-foot"><button class="sn-set-btn sn-perf-copy" disabled>Copy results</button><button class="sn-set-btn sn-perf-light" disabled>Apply Light preset</button></div></div>';
    document.body.appendChild(wrap);
    const body = wrap.querySelector('.sn-perf-body'), msg = wrap.querySelector('.sn-perf-msg');
    let text = '';
    wrap.querySelector('.sn-set-x').addEventListener('click', () => wrap.remove());
    wrap.querySelector('.sn-perf-copy').addEventListener('click', (e) => { try { navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch (er) {} });
    wrap.querySelector('.sn-perf-light').addEventListener('click', (e) => { const p = PRESETS.find((x) => x[0] === 'light'); Object.keys(p[2]).forEach((k) => setSetting(k, p[2][k])); e.target.textContent = 'Light preset applied'; });
    setTimeout(async () => {
      const r = await perfCheck((s) => { msg.textContent = s; });
      text = r.text;
      const best = Math.max(...r.res.map((x) => x.fps));
      msg.textContent = 'Done. Higher fps = smoother.';
      const list = document.createElement('div');
      list.innerHTML = r.res.map((x) => `<div class="sn-set-row"><div class="sn-set-label">${x.label}</div><div><b>${x.fps} fps</b>${x.freezes ? ' · ' + x.freezes + ' freezes' : ''}</div></div>`).join('') +
        '<h3>What to do</h3>' + r.tips.map((t) => `<p class="sn-perf-tip">${t}</p>`).join('');
      body.appendChild(list);
      wrap.querySelector('.sn-perf-copy').disabled = false;
      wrap.querySelector('.sn-perf-light').disabled = false;
    }, 400);
  }

  // ---------- settings panel ----------
  const PRESETS = [
    ['chill', 'Chill', { meteors: 'calm', aurora: true, reactive: true, beatStrength: 0.25, dropStorm: false, wishStar: true, constellations: true, lowLag: false }],
    ['balanced', 'Balanced', { meteors: DEFAULTS.meteors, aurora: DEFAULTS.aurora, reactive: true, beatStrength: DEFAULTS.beatStrength, dropStorm: true, wishStar: true, constellations: true, glass: false, lowLag: false }],
    ['party', 'Party', { meteors: 'shower', aurora: true, reactive: true, beatStrength: 0.9, dropStorm: true, wishStar: true, constellations: true, lowLag: false }],
    ['light', 'Light (weak PCs)', { meteors: 'calm', aurora: false, glass: false, reactive: true, beatStrength: 0.45, dropStorm: true, wishStar: true, constellations: true, lowLag: false }],
  ];
  const PANEL = [
    { title: 'Quick presets', rows: [
      { key: '_preset', type: 'preset', label: 'One click setup' },
    ] },
    { title: 'Layout', rows: [
      { key: 'layout', type: 'choice', label: 'Player', options: [['dock', 'Vinyl + center bar'], ['classic', 'Classic bar'], ['vinyl', 'Vinyl only']] },
      { key: 'autoHide', type: 'toggle', label: 'Auto-hide center bar', hint: 'Shows when your mouse nears the bottom' },
      { key: 'glass', type: 'toggle', label: 'Glass blur', hint: 'Frosted bars. Can lag on weaker PCs' },
    ] },
    { title: 'Sky', rows: [
      { key: 'meteors', type: 'choice', label: 'Shooting stars', options: [['off', 'Off'], ['calm', 'Calm'], ['normal', 'Normal'], ['shower', 'Shower']] },
      { key: 'meteorSpeed', type: 'range', label: 'Shooting star speed', min: 0.5, max: 2, step: 0.1, fmt: (v) => Number(v).toFixed(1) + 'x' },
      { key: 'focusCalm', type: 'toggle', label: 'Calm while you scroll or type', hint: 'Pauses new shooting stars for a few seconds so they don\'t pull your eyes' },
      { key: 'aurora', type: 'toggle', label: 'Aurora' },
      { key: 'milkyWay', type: 'toggle', label: 'Milky Way glow' },
      { key: 'constellations', type: 'toggle', label: 'Constellations', hint: 'Real star patterns fade in now and then' },
      { key: 'wishStar', type: 'toggle', label: 'Wish star on song change' },
      { key: 'goldenStar', type: 'toggle', label: 'Golden star when you like a song' },
      { key: 'comet', type: 'toggle', label: 'Rare comet', hint: 'Drifts slowly across the sky about every 20 minutes' },
      { key: 'surprises', type: 'toggle', label: 'Rare sky surprises', hint: 'Little secrets that show up on their own now and then' },
      { key: 'albumSky', type: 'toggle', label: 'Sky follows album colours' },
      { key: 'tintStrength', type: 'range', label: 'Album colour strength', min: 0, max: 1.2, step: 0.05 },
    ] },
    { title: 'Music', rows: [
      { key: 'reactive', type: 'toggle', label: 'Stars react to the beat' },
      { key: 'dropStorm', type: 'toggle', label: 'Meteor storm on the drop', hint: 'A burst of shooting stars when the chorus/drop hits' },
      { key: 'beatStrength', type: 'range', label: 'Beat effect strength', min: 0, max: 1, step: 0.05 },
      { key: 'beatOffset', type: 'range', label: 'Beat timing', hint: 'Slide right if pulses come before the beat (e.g. Bluetooth)', min: -200, max: 400, step: 10, unit: 'ms' },
    ] },
    { title: 'Performance', rows: [
      { key: 'bgRest', type: 'toggle', label: 'Rest while in another app', hint: 'Pauses the sky in place when Spotify is in the background, continues instantly when you come back' },
      { key: 'lowLag', type: 'toggle', label: 'Low-lag mode', hint: 'Turns off every animation' },
    ] },
  ];
  let panel = null;
  function openSettings() {
    if (panel) return;
    const wrap = document.createElement('div');
    wrap.className = 'sn-settings';
    wrap.innerHTML = `<div class="sn-set-card" role="dialog" aria-label="StarryNight settings">
      <div class="sn-set-head"><span><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" style="vertical-align:-2px;margin-right:8px"><path d="M8 1.2l1.3 3.5 3.5 1.3-3.5 1.3L8 10.8 6.7 7.3 3.2 6l3.5-1.3z"/></svg>StarryNight</span><button class="sn-set-x" title="Close (Esc)"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>
      <div class="sn-set-body"></div>
      <div class="sn-set-foot">
        <button class="sn-set-btn sn-set-zen">Fullscreen sky</button>
        <button class="sn-set-btn sn-set-meteor">Test a shooting star</button>
        <button class="sn-set-btn sn-set-comet">Test a comet</button>
        <button class="sn-set-btn sn-set-golden">Test golden star</button>
        <button class="sn-set-btn sn-set-perf">Performance check</button>
        <button class="sn-set-btn sn-set-reset">Reset to defaults</button>
      </div></div>`;
    const body = wrap.querySelector('.sn-set-body');
    const controls = [];
    PANEL.forEach((sec) => {
      const s = document.createElement('section');
      s.innerHTML = `<h3>${sec.title}</h3>`;
      sec.rows.forEach((row) => {
        const r = document.createElement('div');
        r.className = 'sn-set-row';
        r.innerHTML = `<div class="sn-set-label">${row.label}${row.hint ? `<small>${row.hint}</small>` : ''}</div>`;
        let ctl, sync;
        if (row.type === 'preset') {
          ctl = document.createElement('div');
          ctl.className = 'sn-seg';
          PRESETS.forEach(([id, l, vals]) => {
            const b = document.createElement('button');
            b.textContent = l;
            b.addEventListener('click', () => { Object.keys(vals).forEach((k) => setSetting(k, vals[k])); syncAll(); });
            b._vals = vals;
            ctl.appendChild(b);
          });
          // highlight the preset that matches the current settings, if any
          sync = () => ctl.querySelectorAll('button').forEach((b) => b.classList.toggle('sn-sel', Object.keys(b._vals).every((k) => settings[k] === b._vals[k])));
        } else if (row.type === 'toggle') {
          ctl = document.createElement('button');
          ctl.className = 'sn-switch';
          ctl.setAttribute('role', 'switch');
          ctl.addEventListener('click', () => { setSetting(row.key, !settings[row.key]); syncAll(); });
          sync = () => ctl.setAttribute('aria-checked', String(!!settings[row.key]));
        } else if (row.type === 'choice') {
          ctl = document.createElement('div');
          ctl.className = 'sn-seg';
          row.options.forEach(([v, l]) => {
            const b = document.createElement('button');
            b.textContent = l;
            b.dataset.v = v;
            b.addEventListener('click', () => { setSetting(row.key, v); syncAll(); });
            ctl.appendChild(b);
          });
          sync = () => ctl.querySelectorAll('button').forEach((b) => b.classList.toggle('sn-sel', b.dataset.v === settings[row.key]));
        } else {
          ctl = document.createElement('div');
          ctl.className = 'sn-range';
          ctl.innerHTML = `<input type="range" min="${row.min}" max="${row.max}" step="${row.step}"><span></span>`;
          const inp = ctl.querySelector('input'), out = ctl.querySelector('span');
          let t = 0;
          inp.addEventListener('input', () => {
            out.textContent = row.fmt ? row.fmt(inp.value) : row.unit ? (inp.value > 0 ? '+' : '') + inp.value + row.unit : Math.round(inp.value / row.max * 100) + '%';
            clearTimeout(t);
            t = setTimeout(() => setSetting(row.key, parseFloat(inp.value)), 120);
          });
          sync = () => { inp.value = settings[row.key]; out.textContent = row.fmt ? row.fmt(settings[row.key]) : row.unit ? (settings[row.key] > 0 ? '+' : '') + settings[row.key] + row.unit : Math.round(settings[row.key] / row.max * 100) + '%'; };
        }
        r.appendChild(ctl);
        s.appendChild(r);
        controls.push({ row, r, sync });
      });
      body.appendChild(s);
    });
    function syncAll() {
      controls.forEach(({ row, r, sync }) => {
        sync();
        // grey out options that do nothing right now
        const off = row.key === 'autoHide' && settings.layout !== 'dock'
          || row.key === 'glass' && settings.layout === 'vinyl'
          || (row.key === 'meteorSpeed' || row.key === 'focusCalm') && settings.meteors === 'off'
          || row.key === 'tintStrength' && !settings.albumSky
          || (row.key === 'beatStrength' || row.key === 'beatOffset') && !settings.reactive
          || settings.lowLag && ['meteors', 'aurora', 'reactive', 'beatStrength', 'beatOffset', 'constellations', 'wishStar', 'dropStorm', 'meteorSpeed', 'focusCalm', 'goldenStar', 'comet', 'surprises'].includes(row.key);
        r.classList.toggle('sn-dim', !!off);
      });
    }
    syncAll();
    const close = () => { document.removeEventListener('keydown', onKey, true); wrap.remove(); panel = null; };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    wrap.querySelector('.sn-set-x').addEventListener('click', close);
    wrap.querySelector('.sn-set-zen').addEventListener('click', () => { close(); enterZen(); });
    wrap.querySelector('.sn-set-meteor').addEventListener('click', () => sky && sky.spawn(Math.random() < 0.3 ? { fireball: true } : {}));
    // close the panel so the comet is visible; it takes about 1.5-2 minutes to cross
    wrap.querySelector('.sn-set-comet').addEventListener('click', () => { close(); sky && sky.comet(true); });
    wrap.querySelector('.sn-set-perf').addEventListener('click', () => { close(); openPerfCheck(); });
    wrap.querySelector('.sn-set-golden').addEventListener('click', () => { close(); setTimeout(() => sky && sky.golden(true), 250); });
    wrap.querySelector('.sn-set-reset').addEventListener('click', () => { Object.keys(DEFAULTS).forEach((k) => setSetting(k, DEFAULTS[k])); syncAll(); });
    document.body.appendChild(wrap);
    panel = close;
  }

  function setupMenu() {
    const M = window.Spicetify && Spicetify.Menu;
    if (!M || !M.Item) return setTimeout(setupMenu, 500);
    const item = new M.Item('StarryNight settings', false, () => openSettings());
    item.register();
    cleanups.push(() => { try { item.deregister(); } catch (e) {} });
  }

  // start every part independently so one failure can't take the rest down
  const safe = (name, fn) => { try { fn(); } catch (e) { (window.__snErrors = window.__snErrors || []).push(name + ': ' + (e && e.stack || e)); console.error('[StarryNight]', name, e); } };
  safe('css check', () => setTimeout(cssSelfCheck, 300));
  safe('markers', startTagger);
  safe('menu glass', startMenuGlass);
  safe('menu', setupMenu);
  safe('zen button', setupZenButton);
  safe('play state', watchPlayState);
  let started = false;
  const startSky = (top) => {
    if (started) return;
    started = true;
    safe('sky', () => { sky = buildSky(top); });
    safe('panel watch', watchPanel);
    safe('layout', applyLayout);
  };
  waitFor('.Root__top-container', startSky);
  // only if Spotify renamed its main container: fall back after a few seconds
  setTimeout(() => { if (!started) startSky(document.querySelector('.Root__top-container') || document.querySelector('.Root') || document.body); }, 8000);

  // console helpers: StarryNight.set('layout','classic') / StarryNight.meteor()
  window.StarryNight = {
    set(k, v) { setSetting(k, v); },
    settingsPanel() { openSettings(); },
    zen() { zen ? exitZen() : enterZen(); },
    constellation() { sky && sky.showConst(); },
    storm() { sky && sky.storm(); },
    golden() { sky && sky.golden(); },
    comet() { sky && sky.comet(); },
    showerOn(d) { return sky ? sky.shower(d) : null; },
    egg(name) { const f = sky && sky.eggs[name]; if (f) f(); else return 'eggs: ' + (sky ? Object.keys(sky.eggs).join(', ') : ''); },
    meteor(fireball) { sky && sky.spawn(fireball ? { fireball: true } : {}); },
    get settings() { return { ...settings }; },
    perfCheck() { openPerfCheck(); },
    debug() {
      const info = {
        version: 'sn-33', layout: settings.layout, errors: window.__snErrors || [], rootFound: !!document.querySelector('.Root__top-container'),
        sky: sky ? sky.tintInfo() : 'sky not built',
        coversFound: document.querySelectorAll(SPIN_SEL).length,
        spinAnimations: spinAnims().map((a) => a.playState + ' x' + a.playbackRate),
        music: sky ? sky.audioInfo() : '-',
        drops: sky ? sky.dropsInfo() : '-',
        perf: sky ? sky.perfInfo() : '-',
        resting: resting(),
        profileMenu: menuInfo,
        artistPhoto: hero ? 'found' : 'none on this page',
        css: cssInfo,
        shootingStars: sky ? sky.spawned() : 0,
        playerReady: !!(window.Spicetify && Spicetify.Player && Spicetify.Player.data),
      };
      console.log(info);
      return info;
    },
  };
  window.__starryNight = { destroy() { panel && panel(); exitZen(); unmountDock(); cleanups.forEach((f) => { try { f(); } catch (e) {} }); } };
})();
