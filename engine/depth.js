/* depth.js — how near is each part of a picture? Read from the picture itself, without any trained model.
   No single hint is reliable, so several are measured once (read) and then weighed against each other (mix):
     subject  what differs from the edges of the picture stands out (minimum barrier distance + contrast to the border)
     puff     that subject as a rounded form (a membrane blown up inside its outline)
     light    bright is near            low    the bottom of the picture is near
     sharp    what is in focus is near  haze   clear air is near, pale mist is far
   suggest() decides how much each hint is worth for this picture. The result is snapped to the picture's own edges.
   Works in a worker of its own. MIT, Brad Stefanov */
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* mean over a square of (2r+1)², cut off at the edges */
export function blur(src, w, h, r) {
  r = Math.max(0, Math.round(r)); if (!r) return Float32Array.from(src);
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const k = y * w; let s = 0; for (let x = 0; x < Math.min(r, w); x++) s += src[k + x];
    for (let x = 0; x < w; x++) { if (x + r < w) s += src[k + x + r]; if (x - r - 1 >= 0) s -= src[k + x - r - 1]; t[k + x] = s / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1); }
  }
  const s = new Float64Array(w); for (let y = 0; y < Math.min(r, h); y++) for (let x = 0; x < w; x++) s[x] += t[y * w + x];
  for (let y = 0; y < h; y++) {
    const n = 1 / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1), a = (y + r) * w, b = (y - r - 1) * w, k = y * w;
    for (let x = 0; x < w; x++) { if (y + r < h) s[x] += t[a + x]; if (y - r - 1 >= 0) s[x] -= t[b + x]; o[k + x] = s[x] * n; }
  }
  return o;
}
/* smooths p, but not across the edges of the picture I (He's guided filter) */
export function guided(I, p, w, h, r, eps) {
  const n = w * h, II = new Float32Array(n), Ip = new Float32Array(n);
  for (let i = 0; i < n; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
  const mI = blur(I, w, h, r), mp = blur(p, w, h, r), vI = blur(II, w, h, r), c = blur(Ip, w, h, r), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = (c[i] - mI[i] * mp[i]) / (Math.max(0, vI[i] - mI[i] * mI[i]) + eps); b[i] = mp[i] - a[i] * mI[i]; }
  const A = blur(a, w, h, r), B = blur(b, w, h, r); for (let i = 0; i < n; i++) A[i] = A[i] * I[i] + B[i]; return A;
}
/* spread between the lo and hi share of all values, onto 0..1 */
export function stretch(a, lo = .01, hi = .99) {
  const s = Float32Array.from({ length: Math.min(a.length, 20000) }, (_, i) => a[Math.floor(i * a.length / Math.min(a.length, 20000))]).sort(), l = s[Math.floor(lo * (s.length - 1))], g = s[Math.floor(hi * (s.length - 1))], d = g - l, o = new Float32Array(a.length);
  if (d < 1e-6) return o.fill(.5); for (let i = 0; i < a.length; i++) o[i] = clamp((a[i] - l) / d); return o;
}
export function resize(a, w, h, W, H) {
  if (w === W && h === H) return Float32Array.from(a);
  const o = new Float32Array(W * H);
  /* smaller: first a mean over what one new point covers, so that nothing flickers */
  const f = Math.max(w / W, h / H); if (f > 1.5) a = blur(a, w, h, (f - 1) / 2);
  for (let y = 0; y < H; y++) {
    const v = clamp((y + .5) * h / H - .5, 0, h - 1), j = Math.min(h - 2, Math.floor(v)) < 0 ? 0 : Math.min(h - 2, Math.floor(v)), q = v - j, J = Math.min(h - 1, j + 1);
    for (let x = 0; x < W; x++) { const u = clamp((x + .5) * w / W - .5, 0, w - 1), i = Math.max(0, Math.min(w - 2, Math.floor(u))), p = u - i, I = Math.min(w - 1, i + 1); o[y * W + x] = (a[j * w + i] * (1 - p) + a[j * w + I] * p) * (1 - q) + (a[J * w + i] * (1 - p) + a[J * w + I] * p) * q; }
  }
  return o;
}
const GAMMA = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
/* L 0..1, a and b in the same measure */
export function lab(d, n) {
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + .1379;
  for (let i = 0; i < n; i++) { const r = GAMMA[d[i * 4]], g = GAMMA[d[i * 4 + 1]], b = GAMMA[d[i * 4 + 2]], y = f(.2126 * r + .7152 * g + .0722 * b), x = f((.4124 * r + .3576 * g + .1805 * b) / .9505), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089); L[i] = 1.16 * y - .16; A[i] = 5 * (x - y); B[i] = 2 * (y - z); }
  return [L, A, B];
}

/* what differs from the rim of the picture. The lower rim does not count: people and vases are cut off there */
function standsOut(C, w, h) {
  const n = w * h, bar = new Float32Array(n), rim = i => { const x = i % w, y = i / w | 0; return y < 2 || (x < 2 || x > w - 3) && y < h * .85; };
  for (const c of C) {      // the least that brightness has to change on any way in from the rim
    const D = new Float32Array(n).fill(9), U = Float32Array.from(c), L = Float32Array.from(c); for (let i = 0; i < n; i++) if (rim(i)) D[i] = 0;
    const step = (i, j) => { const u = Math.max(U[j], c[i]), l = Math.min(L[j], c[i]); if (u - l < D[i]) { D[i] = u - l; U[i] = u; L[i] = l; } };
    for (let pass = 0; pass < 4; pass++) {
      if (pass % 2 === 0) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) step(i, i - 1); if (y) step(i, i - w); }
      else for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) step(i, i + 1); if (y < h - 1) step(i, i + w); }
    }
    for (let i = 0; i < n; i++) bar[i] += D[i];
  }
  /* and how unlike the colors of each side it is */
  const e = Math.max(2, Math.round(Math.min(w, h) * .06)), sides = [(x, y) => y < e, (x, y) => x < e && y < h * .85, (x, y) => x >= w - e && y < h * .85], far = sides.map(on => {
    const m = [0, 0, 0], v = [1e-4, 1e-4, 1e-4]; let k = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) { k++; C.forEach((c, j) => { m[j] += c[y * w + x]; }); }
    m.forEach((_, j) => { m[j] /= k; }); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) C.forEach((c, j) => { v[j] += (c[y * w + x] - m[j]) ** 2 / k; });
    const o = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; C.forEach((c, j) => { s += (c[i] - m[j]) ** 2 / (v[j] + .012); }); o[i] = Math.min(3, Math.sqrt(s)); } return o;
  });
  const S = new Float32Array(n), b = stretch(bar, .02, .98); for (let i = 0; i < n; i++) { const q = Math.min(far[0][i], far[1][i], far[2][i]) / 3; S[i] = .62 * b[i] + .38 * Math.min(1, q * 1.6); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x + .5) / w * 2 - 1, v = (y + .5) / h * 2 - 1.1; S[y * w + x] *= .55 + .45 * Math.exp(-(u * u * 1.1 + v * v * .8)); }
  return stretch(S, .02, .985);
}
/* the best line between dark and light in a heap of values (Otsu), and how clear that line is */
function line(a) {
  const H = new Float64Array(64); for (const v of a) H[Math.min(63, v * 64 | 0)]++;
  let all = 0, sum = 0, sq = 0; H.forEach((c, i) => { all += c; sum += c * i; sq += c * i * i; }); const vt = sq / all - (sum / all) ** 2; let n = 0, s = 0, best = 0, at = 32;
  for (let i = 0; i < 63; i++) { n += H[i]; s += H[i] * i; if (!n || n === all) continue; const d = s / n - (sum - s) / (all - n), v = n * (all - n) / all / all * d * d; if (v > best) { best = v; at = i + 1; } }
  return { at: at / 64, clear: vt > 0 ? best / vt : 0 };
}
/* a skin fixed along the outline and blown up from below */
function puff(m, w, h) {
  const u = new Float32Array(w * h), k = 1.93; for (let it = 0; it < 150; it++) for (let c = 0; c < 2; c++) for (let y = 0; y < h; y++) for (let x = (y + c) & 1; x < w; x += 2) {
    const i = y * w + x; if (m[i] < .05) { u[i] = 0; continue; }
    const l = x ? u[i - 1] : 0, r = x < w - 1 ? u[i + 1] : 0, t = y ? u[i - w] : 0, b = y < h - 1 ? u[i + w] : u[i];
    u[i] = Math.max(0, u[i] + k * (m[i] * (l + r + t + b + 1) / 4 - u[i])); }
  let M = 1e-6; for (const v of u) if (v > M) M = v; return u.map(v => Math.sqrt(v / M));
}

/* everything there is to know about the picture, once */
export function read(rgba, w, h) {
  const n = w * h, C = lab(rgba, n), long = Math.max(w, h),
    /* the steps of 8-bit colors would show as terraces: smooth what is nearly flat, keep every edge */ calm = guided(C[0], C[0], w, h, Math.max(3, long * .012), 2.5e-4), L = guided(calm, calm, w, h, Math.max(3, long * .008), 1e-4), q = Math.min(1, 220 / long), sw = Math.max(8, Math.round(w * q)), sh = Math.max(8, Math.round(h * q)), small = C.map(c => resize(c, w, h, sw, sh));
  const S = standsOut(small, sw, sh), cut = line(S), m0 = S.map(v => smooth(cut.at * .7, Math.min(1, cut.at * 1.25), v)), m1 = blur(m0, sw, sh, 1), P = puff(m1, sw, sh);
  const r = Math.max(2, long * .012), snap = a => guided(L, a, w, h, r, 4e-4).map(v => clamp(v));
  /* twice over, with the middle made steeper in between: otherwise the ground right around the subject rises with it */
  let subject = snap(resize(m1, sw, sh, w, h)).map(v => smooth(.3, .75, v)); subject = guided(L, subject, w, h, r / 2, 2e-4).map(v => smooth(.15, .85, v)); const round = snap(resize(P, sw, sh, w, h)).map((v, i) => v * subject[i]);
  const share = m1.reduce((a, b) => a + b, 0) / m1.length; let sure = smooth(.55, .82, cut.clear) * smooth(.015, .07, share) * (1 - smooth(.5, .72, share));
  /* what fills the whole lower rim is ground, not a subject */
  let floor = 0; for (let y = Math.floor(sh * .93); y < sh; y++) for (let x = 0; x < sw; x++) floor += m1[y * sw + x]; floor /= sw * (sh - Math.floor(sh * .93)); const ground = smooth(.7, .95, floor); sure *= 1 - .8 * ground;
  /* focus: how much happens within a few pixels */
  const F = C[0], E = new Float32Array(n); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; E[i] = Math.min(.25, Math.max(0, Math.abs(4 * F[i] - F[i - 1] - F[i + 1] - F[i - w] - F[i + w]) - .008)); }
  const fine = stretch(blur(blur(E, w, h, long * .012), w, h, long * .012).map(v => Math.sqrt(v)), .02, .98);
  /* where the subject is clear, the sharpness of its outline must not spill onto the ground beside it */
  for (let i = 0; i < n; i++) fine[i] *= 1 - sure * (1 - subject[i]);
  const pale = new Float32Array(n); for (let i = 0; i < n; i++) { const R = rgba[i * 4], G = rgba[i * 4 + 1], B = rgba[i * 4 + 2], hi = Math.max(R, G, B), lo = Math.min(R, G, B); pale[i] = lo / 255 * (1 - .6 * (hi ? (hi - lo) / hi : 0)); }
  const clearAir = stretch(blur(pale, w, h, long * .008)).map(v => 1 - v), light = stretch(L), low = new Float32Array(n); for (let y = 0; y < h; y++) low.fill((y + .5) / h, y * w, y * w + w);
  const part = (a, y0, y1) => { let s = 0, k = 0; for (let y = Math.floor(y0 * h); y < y1 * h; y++) for (let x = 0; x < w; x += 3) { s += a[y * w + x]; k++; } return s / k; };
  const land = clamp(.35 * ground + (part(clearAir, .7, 1) - part(clearAir, 0, .3)) * 1.1 + (part(fine, .65, 1) - part(fine, 0, .3)) * 1.1) * (1 - .75 * sure);
  let c = 0, vl = 0, vm = 0, ml = 0, mm = 0; for (let i = 0; i < n; i += 7) { ml += light[i]; mm += subject[i]; } ml /= n / 7; mm /= n / 7; for (let i = 0; i < n; i += 7) { const a = light[i] - ml, b = subject[i] - mm; c += a * b; vl += a * a; vm += b * b; }
  return { w, h, n, L, crisp: blur(C[0], w, h, 1), subject, round, light, low, fine, clearAir, sure, land, share, tone: c / Math.sqrt(vl * vm + 1e-9) };
}
/* how much each hint is worth here */
export function suggest(R) {
  const f = v => Math.round(v * 100) / 100, s = R.sure;
  return { subject: f(.15 + .85 * s), light: f(s > .5 ? .28 * clamp(R.tone * 2, -1, 1) : .45 - .2 * R.land), low: f(.05 + .85 * R.land), sharp: f(.18 + .12 * (1 - s)), haze: f(.55 * R.land), round: f(.35 + .4 * s) };
}
export const HINTS = { subject: .5, light: .4, low: .2, sharp: .2, haze: .1, round: .5, detail: .35, smooth: .35, sep: .2, step: 0, invert: false };

/* the smallest (or largest) value within r, in the same time for any r (van Herk) */
export function reach(a, w, h, r, most) {
  const k = 2 * r + 1, sign = most ? -1 : 1, o = Float32Array.from(a, v => v * sign), N = Math.max(w, h) + 2 * r, A = new Float32Array(N), F = new Float32Array(N), B = new Float32Array(N);
  const run = (at, step, len) => { const m = len + 2 * r; for (let i = 0; i < m; i++) A[i] = o[at + Math.max(0, Math.min(len - 1, i - r)) * step]; for (let i = 0; i < m; i++) F[i] = i % k && F[i - 1] < A[i] ? F[i - 1] : A[i]; for (let i = m - 1; i >= 0; i--) B[i] = i < m - 1 && (i + 1) % k && B[i + 1] < A[i] ? B[i + 1] : A[i]; for (let i = 0; i < len; i++) o[at + i * step] = Math.min(B[i], F[i + k - 1]); };
  for (let y = 0; y < h; y++) run(y * w, 1, w); for (let x = 0; x < w; x++) run(x, w, h); if (most) for (let i = 0; i < o.length; i++) o[i] = -o[i]; return o;
}
/* as a carver does it: the drop between a figure and what lies behind it shrinks to a share of itself, every form keeps its
   slopes, and the rest follows. c: 1 where there is such a drop. Found coarse first, then finer (successive over-relaxation) */
export function lower(d, c, w, h, share) {
  const long = Math.max(w, h); let u = null, pw = 0, ph = 0;
  for (const [size, turns] of [[120, 260], [240, 160], [480, 40], [long, 14]]) {
    const k = Math.min(1, size / long); if (size < long || size === long) { const W = Math.max(4, Math.round(w * k)), Q = Math.max(4, Math.round(h * k)), D = resize(d, w, h, W, Q), C = resize(c, w, h, W, Q), n = W * Q, gx = new Float32Array(n), gy = new Float32Array(n), f = new Float32Array(n), cut = (i, j) => (D[j] - D[i]) * (1 - (1 - share) * Math.max(C[i], C[j]));
      for (let y = 0; y < Q; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (x < W - 1) gx[i] = cut(i, i + 1); if (y < Q - 1) gy[i] = cut(i, i + W); }
      for (let y = 0; y < Q; y++) for (let x = 0; x < W; x++) { const i = y * W + x; f[i] = gx[i] + gy[i] - (x ? gx[i - 1] : 0) - (y ? gy[i - W] : 0); }
      u = u ? resize(u, pw, ph, W, Q) : D; pw = W; ph = Q; const o = size === long ? 1.7 : 2 - 6 / Math.max(W, Q);
      for (let t = 0; t < turns; t++) for (let y = 0; y < Q; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let s = -f[i], m = 0; if (x) { s += u[i - 1]; m++; } if (x < W - 1) { s += u[i + 1]; m++; } if (y) { s += u[i - W]; m++; } if (y < Q - 1) { s += u[i + W]; m++; } u[i] += o * (s / m - u[i]); } }
  }
  return u;
}
/* the depth itself: 0 far, 1 near. given: a depth map from somewhere else, instead of the hints */
export function mix(R, o, given = null) {
  const { w, h, n, L } = R, v = { ...HINTS, ...o }, long = Math.max(w, h); let cliff = null, d = new Float32Array(n);
  if (given) d.set(given);
  else {
    const k = .62 * v.round, put = (a, g) => { if (Math.abs(g) < .005) return; const s = Math.abs(g); if (g > 0) for (let i = 0; i < n; i++) d[i] += s * a[i]; else for (let i = 0; i < n; i++) d[i] += s * (1 - a[i]); };
    if (Math.abs(v.subject) > .005) for (let i = 0; i < n; i++) d[i] += v.subject * ((1 - k) * R.subject[i] + k * R.round[i]);
    put(R.light, v.light); put(R.low, v.low); put(R.fine, v.sharp); put(R.clearAir, v.haze); d = stretch(d, .005, .995);
  }
  const r = 1 + v.smooth * v.smooth * long * .05; if (v.smooth > .01) { const e = (.012 + .07 * v.smooth) ** 2; /* a given depth has outlines of its own: the picture's texture would only fray them */ const I = given || L; d = guided(I, d, w, h, r, e); if (r > 5) d = guided(I, d, w, h, r / 3, e); if (!given) d = stretch(d, .002, .998); }
  if (given) { /* one clean, short drop where something stands in front of something else */
    const r = Math.max(2, Math.round(long * .006)), lo = reach(d, w, h, r, false), hi = reach(d, w, h, r, true); cliff = new Float32Array(n);
    for (let i = 0; i < n; i++) { const g = hi[i] - lo[i], c = cliff[i] = smooth(.1, .25, g); if (c > 0) d[i] += (lo[i] + g * smooth(.2, .8, (d[i] - lo[i]) / g) - d[i]) * c * (1 - v.smooth * .7) * smooth(.3, 1, v.step); }
    d = blur(d, w, h, 1); if (v.step < .99) { /* the whole width of the drop, foot and top included, or a small ridge is left along it */ const wide = blur(reach(cliff.map(q => smooth(0, .5, q)), w, h, Math.max(2, Math.round(long * .006)), true), w, h, 2); d = lower(d, wide, w, h, v.step); cliff = wide.map(q => q * v.step); const s = Float32Array.from({ length: 4000 }, (_, i) => d[Math.floor(i * n / 4000)]).sort(), l = s[20], g = Math.max(.45, s[3979] - l); for (let i = 0; i < n; i++) d[i] = (d[i] - l) / g; } }
  if (v.invert) for (let i = 0; i < n; i++) d[i] = 1 - d[i];
  if (v.sep > 0) for (let i = 0; i < n; i++) { const t = clamp(d[i]), s = t * t * (3 - 2 * t), u = s * s * (3 - 2 * s); d[i] = t + (u - t) * v.sep; }
  if (v.detail > .005) { /* against a mean that keeps edges, so that no moat runs around them; the steps of 8-bit colors are left out */ const b = guided(L, L, w, h, Math.max(2, long * .012), .006), l = R.crisp, calm = R.sure; for (let i = 0; i < n; i++) { const q = l[i] - b[i]; d[i] += v.detail * .8 * clamp(q - clamp(q, -.006, .006), -.3, .3) * (cliff ? 1 - cliff[i] : 1 - calm * .6 * (1 - R.subject[i])); } }
  d = blur(d, w, h, 1); for (let i = 0; i < n; i++) d[i] = clamp(d[i], -.1, 1.2); return d;
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let R = null, given = null;
  self.onmessage = e => {
    const m = e.data; try {
      if (m.rgba) { R = read(m.rgba, m.w, m.h); given = null; }
      if (m.given !== undefined) given = m.given;
      const hints = suggest(R), d = mix(R, m.auto ? { ...m.mix, ...hints } : m.mix, given); self.postMessage({ id: m.id, d, hints, sure: R.sure, land: R.land }, [d.buffer]);
    } catch (x) { self.postMessage({ id: m.id, error: x.message }); }
  };
}
