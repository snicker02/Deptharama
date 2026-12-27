/* sources.js — where the depth comes from. Each source answers with one number per pixel (0 far, 1 near) at the size it is
   asked for, row 0 on top, or null to let depth.js read it from the picture. Everything after that (smoothness, detail,
   the brush, the relief) works the same for all of them.
   The AI model is only there on a computer: on a phone or tablet it is not in the list, and nothing of it is downloaded.
   MIT, Brad Stefanov */
import { resize, stretch } from './depth.js?v=1.2.0';
/* an iPad says it is a Mac, but a Mac has no touch screen */
export const computer = (n = navigator) => !(n.userAgentData && n.userAgentData.mobile) && !/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk/i.test(n.userAgent) && !(/Mac/.test(n.platform || n.userAgent) && n.maxTouchPoints > 1);
let W = null, nr = 0; const jobs = new Map();
function ask(rgba, w, h, say) {
  if (!W) { W = new Worker(new URL('./ai-worker.js?v=1.2.0', import.meta.url), { type: 'module' });
    W.onmessage = ({ data: m }) => { const j = jobs.get(m.id); if (!j) return; if (m.text) return j.say(m.text, m.k); jobs.delete(m.id); m.error ? j.no(new Error(m.error)) : j.ok(m); };
    W.onerror = () => { W.terminate(); W = null; for (const j of jobs.values()) j.no(new Error('The AI model could not be started')); jobs.clear(); }; }
  return new Promise((ok, no) => { jobs.set(++nr, { ok, no, say }); W.postMessage({ id: nr, rgba, w, h }); });
}
export const SOURCES = {
  picture: { name: 'The picture', async run() { return null; } },
  map: { name: 'A depth map file', async run({ w, h, pickFile }) {
    const f = await pickFile(); if (!f) return undefined;      // nothing chosen: stay with what there was
    const m = await createImageBitmap(f), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0, w, h); m.close();
    const d = g.getImageData(0, 0, w, h).data, o = new Float32Array(w * h); let lo = 1, hi = 0; for (let i = 0; i < o.length; i++) { const v = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765; o[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo < .01) throw new Error('That file is one flat color, not a depth map'); return o.map(v => (v - lo) / (hi - lo)); } }
};
if (computer()) SOURCES.ai = { name: 'AI model (42 MB, once)', async run({ rgba, w, h, say }) { const m = await ask(rgba, w, h, say); return stretch(resize(m.d, m.w, m.h, w, h), .002, .998); } };
