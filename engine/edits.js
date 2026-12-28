/* edits.js — what the brush has changed about the depth, kept apart from the depth that was read from the picture, so that
   the sliders keep working under it. Stored in small tiles: a step of Undo only keeps the tiles that changed. MIT, Brad Stefanov */
import { lab, blur } from './depth.js?v=1.3.0';
const T = 32, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export class Edits {
  constructor(rgba, w, h, C = null) { this.w = w; this.h = h; this.tx = Math.ceil(w / T); this.tiles = Array(this.tx * Math.ceil(h / T)).fill(null); this.C = C || lab(rgba, w * h).map(c => blur(c, w, h, 1)); this.steps = new Map([[0, this.tiles.slice()]]); this.id = 0; this.last = 0; this.own = new Set(); this.auto = null; this.final = null; }
  get(i) { const x = i % this.w, y = (i - x) / this.w, t = this.tiles[(y / T | 0) * this.tx + (x / T | 0)]; return t ? t[(y % T) * T + x % T] : 0; }
  put(x, y, v) { const k = (y / T | 0) * this.tx + (x / T | 0); if (!this.own.has(k)) { this.tiles[k] = this.tiles[k] ? this.tiles[k].slice() : new Float32Array(T * T); this.own.add(k); } this.tiles[k][(y % T) * T + x % T] = v; }
  /* the depth as read, below the brush's work */
  base(auto) { this.auto = auto; this.final = Float32Array.from(auto); this.fold(); }
  fold(x0 = 0, y0 = 0, x1 = this.w, y1 = this.h) { const { w, auto: A, final: F } = this; for (let ty = y0 / T | 0; ty * T < y1; ty++) for (let tx = x0 / T | 0; tx * T < x1; tx++) { const t = this.tiles[ty * this.tx + tx]; for (let y = ty * T; y < Math.min(this.h, ty * T + T); y++) for (let x = tx * T; x < Math.min(w, tx * T + T); x++) F[y * w + x] = clamp(A[y * w + x] + (t ? t[(y % T) * T + x % T] : 0), -.2, 1.5); } }
  get touched() { return this.tiles.some(t => t); }
  /* one step for Undo */
  keep() { if (!this.own.size) return; this.own.clear(); this.id = ++this.last; this.steps.set(this.id, this.tiles.slice()); }
  go(id) { const s = this.steps.get(id); if (!s || id === this.id) return false; this.own.clear(); this.tiles = s.slice(); this.id = id; if (this.auto) this.fold(); return true; }
  clear() { if (!this.touched) return false; this.own.clear(); this.tiles.fill(null); this.id = ++this.last; this.steps.set(this.id, this.tiles.slice()); if (this.auto) this.fold(); return true; }
  /* one touch of the brush at x, y. Returns the part that changed. hold: stay on parts of about the same color */
  dab(tool, x, y, r, power, hold, level) {
    const { w, h, C, final: F, auto: A } = this, x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w, Math.ceil(x + r) + 1), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h, Math.ceil(y + r) + 1); if (x1 <= x0 || y1 <= y0) return null;
    const c = clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1), me = C.map(q => q[c]), s = hold > .01 ? 1 / (.5 * (1 - hold) ** 1.5 + .025) ** 2 : 0, R = tool === 'smooth' ? Math.max(1, Math.round(r * .22)) : 0; let soft = null, bw = 0, bx = 0, by = 0;
    if (R) { bx = Math.max(0, x0 - R); by = Math.max(0, y0 - R); bw = Math.min(w, x1 + R) - bx; const bh = Math.min(h, y1 + R) - by, B = new Float32Array(bw * bh); for (let j = 0; j < bh; j++) B.set(F.subarray((by + j) * w + bx, (by + j) * w + bx + bw), j * bw); soft = blur(B, bw, bh, R); }
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const d = ((i - x) ** 2 + (j - y) ** 2) / (r * r); if (d >= 1) continue; const k = j * w + i; let q = (1 - d) ** 2 * power; if (s) q *= Math.exp(-((C[0][k] - me[0]) ** 2 + (C[1][k] - me[1]) ** 2 + (C[2][k] - me[2]) ** 2) * s); if (q < 1e-4) continue;
      let v = F[k]; if (tool === 'raise') v += q * .06; else if (tool === 'lower') v -= q * .06; else if (tool === 'smooth') v += (soft[(j - by) * bw + i - bx] - v) * Math.min(1, q * 1.2); else if (tool === 'level') v += (level - v) * Math.min(1, q * .5); else v += (A[k] - v) * Math.min(1, q * .5);
      F[k] = v = clamp(v, -.2, 1.5); this.put(i, j, v - A[k]); }
    return [x0, y0, x1, y1];
  }
}
