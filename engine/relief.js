/* relief.js — a picture and its depth as a solid thing: a carved panel, its sides, a frame, and what it hangs on or stands on.
   The panel's long side is 2 units. x: right, y: up, z: towards the viewer. MIT, Brad Stefanov */
export const MODE = { front: 0, side: 1, ground: 2, frame: 3 }, THICK = .09;
const half0 = new Float32Array(1), half1 = new Uint32Array(half0.buffer);
const half = v => { half0[0] = v; const x = half1[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112; if (e <= 0) return s; if (e > 30) return s | 0x7bff; return s | e << 10 | x >>> 13 & 1023; };
const octa = (x, y, z) => { const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= l; y /= l; if (z < 0) { const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1), b = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = a; y = b; } const f = v => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 65535; return (f(x) | f(y) << 16) >>> 0; };

/* how big the panel is, and the grid that carries it */
export function plan(w, h, detail) {
  const a = w / h, hx = a >= 1 ? 1 : a, hy = a >= 1 ? 1 / a : 1, k = detail / Math.max(w, h);
  return { hx, hy, gw: Math.max(8, Math.round(w * k)), gh: Math.max(8, Math.round(h * k)) };
}
/* which spot of the picture each point of the grid shows. A steep side would show what lies behind, stretched out of shape:
   it takes the color of the edge above it instead: the most usual one just inside, not that of a stray spot.
   P: the picture, { d: rgba, w, h } */
export function drape(G, H, amount, P) {
  const { gw, gh, hx, hy } = G, n = gw * gh, U = new Float32Array(n * 2), X = new Float32Array(n), Y = new Float32Array(n), dx = 2 * hx / (gw - 1), dy = 2 * hy / (gh - 1), far = Math.ceil(Math.max(gw, gh) * .03), in1 = Math.max(gw, gh) * .002, T = 7, L = new Float32Array(T), O = new Float32Array(T);
  const lum = (x, y) => { const k = (Math.max(0, Math.min(P.h - 1, Math.round(y / (gh - 1) * (P.h - 1)))) * P.w + Math.max(0, Math.min(P.w - 1, Math.round(x / (gw - 1) * (P.w - 1))))) * 4; return P.d[k] * .3 + P.d[k + 1] * .59 + P.d[k + 2] * .11; };
  const slope = (x, y) => { const i = Math.max(1, Math.min(gw - 2, Math.round(x))), j = Math.max(1, Math.min(gh - 2, Math.round(y))), k = j * gw + i; return [(H[k + 1] - H[k - 1]) * amount / 2 / dx, (H[k + gw] - H[k - gw]) * amount / 2 / dy]; };
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const s = slope(i, j), l = Math.hypot(...s), w = Math.max(0, Math.min(1, (l - 2.5) / 2)); if (!w) continue; let x = i, y = j, vx = s[0] / l, vy = s[1] / l, k = 0, peak = l; for (; k < far; k++) { const q = slope(x, y), m = Math.hypot(...q); peak = Math.max(peak, m); if (m < Math.max(2, peak * .45) || q[0] * vx + q[1] * vy < 0) break; vx = vx * .6 + q[0] / m * .4; vy = vy * .6 + q[1] / m * .4; const a = Math.hypot(vx, vy); vx /= a; vy /= a; x += vx; y += vy; } for (let t = 0; t < T; t++) L[t] = lum(x + vx * in1 * (t + 1), y + vy * in1 * (t + 1)); O.set(L); O.sort(); const mid = O[T >> 1]; const o = in1 * (L.indexOf(mid) + 1); X[j * gw + i] = (x + vx * o - i) * w; Y[j * gw + i] = (y + vy * o - j) * w; }
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { let x = 0, y = 0, c = 0; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) { const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= gw || q >= gh) continue; x += X[q * gw + p]; y += Y[q * gw + p]; c++; } const k = j * gw + i; U[k * 2] = Math.max(0, Math.min(1, (i + x / c) / (gw - 1))); U[k * 2 + 1] = Math.max(0, Math.min(1, (j + y / c) / (gh - 1))); }
  return U;
}
/* before the sheets are cut: scraps too small to cut out join the sheet around them. H: 0..1, soft; scrap: how many grid points are too few */
export function tidy(H, w, h, n, scrap) {
  const N = w * h, X = Float32Array.from(H, v => Math.max(0, Math.min(.9999, v)) * n), L = Uint8Array.from(X), seen = new Uint8Array(N), Q = new Int32Array(N);
  for (let s = 0; s < N; s++) { if (seen[s]) continue; const me = L[s], C = new Map(); let a = 0, b = 0; Q[b++] = s; seen[s] = 1; while (a < b) { const k = Q[a++], x = k % w; for (const q of [x ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) { if (q < 0 || q >= N) continue; if (L[q] !== me) C.set(L[q], (C.get(L[q]) || 0) + 1); else if (!seen[q]) { seen[q] = 1; Q[b++] = q; } } }
    if (b >= scrap || !C.size) continue; let to = me, m = 0; for (const [l, c] of C) if (c > m) { m = c; to = l; } for (let i = 0; i < b; i++) { L[Q[i]] = to; X[Q[i]] = to + (to < me ? .8 : .2); } }
  return X.map(v => v / n);
}
/* flat steps, like sheets of card laid on one another. Each edge runs where the depth crosses from one sheet to the next, finer
   than the grid. H should be a little soft already */
export function layer(H, w, h, n) {
  const O = new Float32Array(H.length); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i, X = v => Math.max(0, Math.min(.9999, v)) * n, x = X(H[k]), gx = X(H[j * w + Math.min(w - 1, i + 1)]) - X(H[j * w + Math.max(0, i - 1)]), gy = X(H[Math.min(h - 1, j + 1) * w + i]) - X(H[Math.max(0, j - 1) * w + i]), b = Math.max(1, Math.min(n - 1, Math.round(x))); O[k] = (b - 1 + Math.max(0, Math.min(1, (x - b) / Math.max(1e-4, Math.hypot(gx, gy) / 2) + .5))) / (n - 1); }
  return O;
}
/* the color that stands for each sheet: the middle one of what the picture shows there, as light (0..1). P: { d: rgba, w, h } */
export function sheetColors(H, w, h, n, P) {
  const L = Array.from({ length: n }, () => [[], [], []]); for (let j = 0; j < h; j += 3) for (let i = 0; i < w; i += 3) { const x = H[j * w + i] * (n - 1), s = Math.round(x); if (Math.abs(x - s) > .05) continue; const k = (Math.min(P.h - 1, Math.floor((j + .5) / h * P.h)) * P.w + Math.min(P.w - 1, Math.floor((i + .5) / w * P.w))) * 4; for (let c = 0; c < 3; c++) L[s][c].push(P.d[k + c]); }
  const C = L.map(q => q[0].length ? q.map(a => { a.sort((x, y) => x - y); let s = 0, m = 0; for (let i = a.length >> 2; i <= a.length * 3 >> 2 && i < a.length; i++) { s += a[i]; m++; } return (s / m / 255) ** 2.2; }) : null); for (let i = 0; i < n; i++) C[i] ||= C.slice(0, i).reverse().find(Boolean) || C.slice(i).find(Boolean) || [.5, .5, .5]; return C;
}
/* how much of the far material a place is: by its height h and where the change lies, unless it was painted (paint: 0 near, .5 not painted, 1 far) */
export const farPart = (h, split, paint = .5) => { const a = Math.max(0, Math.min(1, (split - h) / .02 + .5)), w = Math.max(0, Math.min(1, Math.abs(paint - .5) * 4 - .5)); return a + ((paint > .5 ? 1 : 0) - a) * w; };
/* the height that best parts what is near from what is far (Otsu) */
export function bestSplit(H) {
  const B = new Float64Array(64); let s = 0; for (const v of H) { const k = Math.max(0, Math.min(63, Math.floor(v * 64))); B[k]++; s += k; } let a = 0, sa = 0, best = -1, at = [32]; for (let k = 0; k < 63; k++) { a += B[k]; sa += B[k] * k; const b = H.length - a; if (!a || !b) continue; const d = (sa / a - (s - sa) / b) ** 2 * a * b; if (d > best * 1.0001) { best = d; at = [k]; } else if (d > best * .9999) at.push(k); } return ((at[0] + at[at.length - 1]) / 2 + 1) / 64;
}
export const uvOf = (G, i, j) => [i / (G.gw - 1), j / (G.gh - 1)];

/* everything but the front, nine numbers a corner: place, normal, uv, mode. H: heights (0..1) on the grid, row 0 on top */
export function around(G, H, o) {
  const { hx, hy, gw, gh } = G, V = [], back = -THICK, wide = o.frame === 'none' ? 0 : o.frameWidth, up = o.amount;
  const quad = (a, b, c, d, m) => { for (const p of [a, b, c, a, c, d]) V.push(...p, m); };
  /* the sides */
  const rim = (n, at, nx, ny) => { for (let k = 0; k < n - 1; k++) { const [i, j] = at(k), [I, J] = at(k + 1), q = (i, j, z) => { const [u, v] = uvOf(G, i, j); return [(u * 2 - 1) * hx, (1 - v * 2) * hy, z, nx, ny, 0, u, v]; }; quad(q(i, j, back), q(I, J, back), q(I, J, H[J * gw + I] * up), q(i, j, H[j * gw + i] * up), MODE.side); } };
  rim(gw, k => [k, 0], 0, 1); rim(gw, k => [k, gh - 1], 0, -1); rim(gh, k => [0, k], -1, 0); rim(gh, k => [gw - 1, k], 1, 0);
  const flat = (x0, y0, x1, y1, z, nz, m) => quad([x0, y0, z, 0, 0, nz, 0, 0], [x1, y0, z, 0, 0, nz, 1, 0], [x1, y1, z, 0, 0, nz, 1, 1], [x0, y1, z, 0, 0, nz, 0, 1], m);
  /* a frame with a rounded profile, mitred at the corners */
  if (wide > 0) {
    let top = 0; for (let i = 0; i < gw; i++) top = Math.max(top, H[i], H[(gh - 1) * gw + i]); for (let j = 0; j < gh; j++) top = Math.max(top, H[j * gw], H[j * gw + gw - 1]);
    const z = Math.min(top * up, .5) + .02 + wide * .35, P = [[0, back], [0, z - wide * .30], [.05, z - wide * .24], [.16, z - wide * .22], [.22, z - wide * .10], [.36, z - wide * .02], [.52, z], [.72, z - wide * .02], [.88, z - wide * .10], [.97, z - wide * .24], [1, z - wide * .40], [1, back]].map(([d, q]) => [d * wide, q]);
    const N = P.slice(1).map((p, i) => { const a = p[0] - P[i][0], b = p[1] - P[i][1], l = Math.hypot(a, b) || 1; return [-b / l, a / l]; }), nAt = (i, s) => { const a = N[s], b = N[i === s ? s - 1 : s + 1]; if (!b || a[0] * b[0] + a[1] * b[1] < .35) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
    for (const [ax, ay] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) for (let s = 0; s < P.length - 1; s++) {
      const q = (i, e) => { const [d, z] = P[i], n = nAt(i, s), x = ax ? ax * (hx + d) : e * (hx + d), y = ay ? ay * (hy + d) : e * (hy + d); return [x, y, z, ax * n[0], ay * n[0], n[1], ax ? y : x, d]; };
      quad(q(s, -1), q(s, 1), q(s + 1, 1), q(s + 1, -1), MODE.frame); }
  }
  const X = hx + wide, Y = hy + wide;
  if (o.place === 'wall') flat(-30, -30, 30, 30, back, 1, MODE.ground);
  else flat(-X, -Y, X, Y, back, -1, MODE.side);
  if (o.place === 'table') {   // a sheet of paper that curves up behind it
    const y = -Y, r = 1.8, z0 = -2.4, S = [[y, 30, 1, 0], [y, z0, 1, 0]]; for (let k = 1; k <= 24; k++) { const a = k / 24 * Math.PI / 2; S.push([y + r - r * Math.cos(a), z0 - r * Math.sin(a), Math.cos(a), Math.sin(a)]); } S.push([30, z0 - r, 0, 1]);
    for (let k = 0; k < S.length - 1; k++) { const [a, b] = [S[k], S[k + 1]], q = (s, x) => [x, s[0], s[1], 0, s[2], s[3], 0, 0]; quad(q(a, -30), q(a, 30), q(b, 30), q(b, -30), MODE.ground); }
  }
  return new Float32Array(V);
}

/* all triangles for the tree of boxes (bvh.js): P, nine numbers each, and S, eight whole numbers of what each looks like */
export function triangles(G, H, amount, A, U = null) {
  const { hx, hy, gw, gh } = G, m = A.length / 27, n = (gw - 1) * (gh - 1) * 2 + m, P = new Float32Array(n * 9), S = new Uint32Array(n * 8), N = new Uint32Array(gw * gh), UV = new Uint32Array(gw * gh), Z = new Float32Array(gw * gh);
  for (let i = 0; i < Z.length; i++) Z[i] = H[i] * amount;
  const dx = 2 * hx / (gw - 1), dy = 2 * hy / (gh - 1);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const a = Math.max(0, i - 1), b = Math.min(gw - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(gh - 1, j + 1), x = -(Z[j * gw + b] - Z[j * gw + a]) / ((b - a) * dx), y = (Z[d * gw + i] - Z[c * gw + i]) / ((d - c) * dy), l = Math.hypot(x, y, 1), k = j * gw + i; N[k] = octa(x / l, y / l, 1 / l); UV[k] = (half(U ? U[k * 2] : i / (gw - 1)) | half(U ? U[k * 2 + 1] : j / (gh - 1)) << 16) >>> 0; }
  let t = 0; const put = (...K) => { K.forEach((k, a) => { const i = k % gw, j = (k - i) / gw; P[t * 9 + a * 3] = -hx + i * dx; P[t * 9 + a * 3 + 1] = hy - j * dy; P[t * 9 + a * 3 + 2] = Z[k]; S[t * 8 + a] = N[k]; S[t * 8 + 4 + a] = UV[k]; }); t++; };
  for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) { const k = j * gw + i; put(k, k + gw, k + 1); put(k + 1, k + gw, k + gw + 1); }
  for (let q = 0; q < m; q++, t++) { for (let a = 0; a < 3; a++) { const c = (q * 3 + a) * 9; for (let b = 0; b < 3; b++) P[t * 9 + a * 3 + b] = A[c + b]; S[t * 8 + a] = octa(A[c + 3], A[c + 4], A[c + 5]); S[t * 8 + 4 + a] = (half(A[c + 6]) | half(A[c + 7]) << 16) >>> 0; } S[t * 8 + 7] = A[q * 27 + 8]; }
  return { P, S, n };
}

/* where should the light stand? Tries many places and takes the one that shows the most form without drowning it in shadow */
export function findLight(H, w, h, amount, hx, hy) {
  const k = Math.min(1, 90 / Math.max(w, h)), W = Math.max(8, Math.round(w * k)), Q = Math.max(8, Math.round(h * k)), Z = new Float32Array(W * Q); for (let j = 0; j < Q; j++) for (let i = 0; i < W; i++) Z[j * W + i] = H[Math.min(h - 1, Math.floor((j + .5) / Q * h)) * w + Math.min(w - 1, Math.floor((i + .5) / W * w))] * amount;
  const c = 2 * hx / W; let best = null;
  for (const e of [20, 30, 42]) for (let a = 15; a <= 165; a += 15) {
    const E = e * Math.PI / 180, A = a * Math.PI / 180, lx = Math.cos(A) * Math.cos(E), ly = Math.sin(A) * Math.cos(E), lz = Math.sin(E), dx = Math.cos(A), dy = -Math.sin(A), rise = Math.tan(E) * c; let lit = 0, s = 0, q = 0, n = 0;
    for (let j = 1; j < Q - 1; j++) for (let i = 1; i < W - 1; i++) { n++; const z = Z[j * W + i], nx = (Z[j * W + i - 1] - Z[j * W + i + 1]) / (2 * c), ny = (Z[(j + 1) * W + i] - Z[(j - 1) * W + i]) / (2 * c); let v = (nx * lx + ny * ly + lz) / Math.hypot(nx, ny, 1); if (v > 0) for (let t = 1; t < 40; t++) { const x = Math.round(i + dx * t), y = Math.round(j + dy * t); if (x < 0 || y < 0 || x >= W || y >= Q) break; if (Z[y * W + x] > z + rise * t + .004) { v = 0; break; } } if (v > 0) lit++; v = Math.max(0, v); s += v; q += v * v; }
    const f = lit / n, sd = Math.sqrt(Math.max(0, q / n - (s / n) ** 2)), score = sd * 1.6 + Math.min(.72, f) * 1.1 + .05 * Math.cos((a - 130) * Math.PI / 180); if (!best || score > best.score) best = { score, angle: a, height: e, lit: f };
  }
  return best;
}
