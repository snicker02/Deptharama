/* bvh.js — a tree of boxes over all triangles of a picture, so that a ray finds what it hits in a few steps.
   Works in a worker of its own. In: P, nine numbers a triangle, and S, eight whole numbers of what it looks like.
   Out: nodes (16 numbers: both children's boxes and where they are), tris (12: a corner and two edges) and shade,
   both sorted into the order of the leaves. A child below zero is a leaf: -(first * 8 + count) */
const LEAF = 4, BINS = 16, DEEP = 26;
export function build(P, S, n) {
  const C = new Float32Array(n * 3), B = new Float32Array(n * 6), O = new Uint32Array(n);
  for (let i = 0; i < n; i++) { O[i] = i; for (let a = 0; a < 3; a++) { const p = P[i * 9 + a], q = P[i * 9 + 3 + a], r = P[i * 9 + 6 + a], lo = Math.min(p, q, r), hi = Math.max(p, q, r); B[i * 6 + a] = lo; B[i * 6 + 3 + a] = hi; C[i * 3 + a] = (lo + hi) / 2; } }
  const N = new Float32Array(Math.max(2, n) * 16); let used = 0;
  const box = (a, b) => { const o = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = a; i < b; i++) { const k = O[i] * 6; for (let j = 0; j < 3; j++) { if (B[k + j] < o[j]) o[j] = B[k + j]; if (B[k + 3 + j] > o[3 + j]) o[3 + j] = B[k + 3 + j]; } } return o; };
  const cnt = new Uint32Array(BINS), lo = new Float32Array(BINS * 6), R = new Float32Array(BINS), area = (o, i) => { const x = o[i + 3] - o[i], y = o[i + 4] - o[i + 1], z = o[i + 5] - o[i + 2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const acc = new Float32Array(6), clear = () => { acc[0] = acc[1] = acc[2] = 1e30; acc[3] = acc[4] = acc[5] = -1e30; }, grow = (o, i) => { for (let j = 0; j < 3; j++) { if (o[i + j] < acc[j]) acc[j] = o[i + j]; if (o[i + 3 + j] > acc[3 + j]) acc[3 + j] = o[i + 3 + j]; } };
  function split(a, b, depth) {
    let ax = 0, w = -1, c0 = 0; for (let j = 0; j < 3; j++) { let l = 1e30, h = -1e30; for (let i = a; i < b; i++) { const v = C[O[i] * 3 + j]; if (v < l) l = v; if (v > h) h = v; } if (h - l > w) { w = h - l; ax = j; c0 = l; } }
    if (!(w > 1e-9)) return (a + b) >> 1;
    if (depth > DEEP) { const s = O.slice(a, b).sort((x, y) => C[x * 3 + ax] - C[y * 3 + ax]); O.set(s, a); return (a + b) >> 1; }
    cnt.fill(0); for (let i = 0; i < BINS; i++) { lo[i * 6] = lo[i * 6 + 1] = lo[i * 6 + 2] = 1e30; lo[i * 6 + 3] = lo[i * 6 + 4] = lo[i * 6 + 5] = -1e30; }
    const k = BINS * .9999 / w; for (let i = a; i < b; i++) { const t = O[i], g = Math.min(BINS - 1, (C[t * 3 + ax] - c0) * k | 0), q = g * 6, r = t * 6; cnt[g]++; for (let j = 0; j < 3; j++) { if (B[r + j] < lo[q + j]) lo[q + j] = B[r + j]; if (B[r + 3 + j] > lo[q + 3 + j]) lo[q + 3 + j] = B[r + 3 + j]; } }
    clear(); let m = 0; for (let i = BINS - 1; i > 0; i--) { grow(lo, i * 6); m += cnt[i]; R[i] = area(acc, 0) * m; }
    clear(); m = 0; let best = 1e38, at = 1; for (let i = 0; i < BINS - 1; i++) { grow(lo, i * 6); m += cnt[i]; const c = area(acc, 0) * m + R[i + 1]; if (m && m < b - a && c < best) { best = c; at = i + 1; } }
    let i = a, j = b - 1; while (i <= j) { const t = O[i]; if (Math.min(BINS - 1, (C[t * 3 + ax] - c0) * k | 0) < at) i++; else { O[i] = O[j]; O[j--] = t; } } return i > a && i < b ? i : (a + b) >> 1;
  }
  const todo = [[0, n, 0, used++]];
  while (todo.length) { const [a, b, d, me] = todo.pop(), m = n <= 1 ? b : split(a, b, d), k = me * 16; [[a, m], [m, b]].forEach(([x, y], s) => { const o = box(x, y), e = k + s * 8; N[e] = o[0]; N[e + 1] = o[1]; N[e + 2] = o[2]; N[e + 4] = o[3]; N[e + 5] = o[4]; N[e + 6] = o[5]; let to; if (y - x <= LEAF) to = -(x * 8 + (y - x)); else { to = used++; todo.push([x, y, d + 1, to]); } N[k + s * 8 + 3] = to; }); }
  const T = new Float32Array(n * 12), Q = new Uint32Array(n * 8); for (let i = 0; i < n; i++) { const s = O[i] * 9, d = i * 12; for (let j = 0; j < 3; j++) { T[d + j] = P[s + j]; T[d + 3 + j] = P[s + 3 + j] - P[s + j]; T[d + 6 + j] = P[s + 6 + j] - P[s + j]; } Q.set(S.subarray(O[i] * 8, O[i] * 8 + 8), i * 8); }
  return { nodes: N.slice(0, used * 16), tris: T, shade: Q, n };
}
/* the nearest hit along a ray, or -1. any: the first one found will do */
const st = new Int32Array(64);
export function cast(V, o, d, far = 1e30, any = false) {
  const { nodes: N, tris: T } = V, inv = d.map(v => 1 / (Math.abs(v) < 1e-9 ? 1e-9 : v)); let sp = 0, at = 0, hit = -1;
  const near = e => { let a = 0, b = far; for (let j = 0; j < 3; j++) { const p = (N[e + j] - o[j]) * inv[j], q = (N[e + 4 + j] - o[j]) * inv[j]; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } return a <= b ? a : 1e31; };
  for (;;) {
    if (at >= 0) { const k = at * 16, a = near(k), b = near(k + 8), l = N[k + 3], r = N[k + 11]; if (a < 1e31 && b < 1e31) { st[sp++] = a < b ? r : l; at = a < b ? l : r; continue; } if (a < 1e31) { at = l; continue; } if (b < 1e31) { at = r; continue; } }
    else { const f = -at >> 3, c = -at & 7; for (let i = f; i < f + c; i++) { const k = i * 12, ax = T[k + 3], ay = T[k + 4], az = T[k + 5], bx = T[k + 6], by = T[k + 7], bz = T[k + 8], px = d[1] * bz - d[2] * by, py = d[2] * bx - d[0] * bz, pz = d[0] * by - d[1] * bx, D = ax * px + ay * py + az * pz; if (Math.abs(D) < 1e-14) continue; const s = 1 / D, x = o[0] - T[k], y = o[1] - T[k + 1], z = o[2] - T[k + 2], u = (x * px + y * py + z * pz) * s; if (u < 0 || u > 1) continue; const qx = y * az - z * ay, qy = z * ax - x * az, qz = x * ay - y * ax, v = (d[0] * qx + d[1] * qy + d[2] * qz) * s; if (v < 0 || u + v > 1) continue; const t = (bx * qx + by * qy + bz * qz) * s; if (t > 1e-6 && t < far) { far = t; hit = i; if (any) return t; } } }
    if (!sp) return hit < 0 ? -1 : far; at = st[--sp];
  }
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = e => {
  const { P, S, n, points = [], lights = [] } = e.data, V = build(P, S, n);
  /* how much of what the picture shows each of these lights would reach */
  const reach = lights.map(L => { let k = 0; for (const p of points) { const d = L.map((v, i) => v - p[i]), l = Math.hypot(...d); if (cast(V, p, d.map(v => v / l), l, true) < 0) k++; } return points.length ? k / points.length : 0; });
  self.postMessage({ ...V, reach }, [V.nodes.buffer, V.tris.buffer, V.shade.buffer]);
};
