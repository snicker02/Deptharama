/* scene-worker.js — heights in, sorted triangles out, away from the page so that it never stalls. MIT, Brad Stefanov */
import { triangles } from './relief.js?v=1.2.0';
import { build } from './bvh.js?v=1.2.0';
self.onmessage = e => {
  const { id, G, H, amount, A, U } = e.data;
  try { const { P, S, n } = triangles(G, H, amount, A, U), V = build(P, S, n); self.postMessage({ id, ...V }, [V.nodes.buffer, V.tris.buffer, V.shade.buffer]); }
  catch (x) { self.postMessage({ id, error: x.message }); }
};
