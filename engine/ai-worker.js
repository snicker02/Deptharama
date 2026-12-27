/* ai-worker.js — depth from a trained model: Depth Anything V2 Small (Apache 2.0), run by ONNX Runtime Web (MIT).
   Started only when someone picks it, and never on a phone or tablet. The files come from fixed versions, are checked against
   their known sums before they are used, and stay in the browser's cache. The picture itself goes nowhere.
   Works in a worker of its own. MIT, Brad Stefanov */
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/', FILES = {
  model: ['https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx', 27258801, 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d'],
  wasm: [ORT + 'ort-wasm-simd-threaded.wasm', 14848852, '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d'],
  glue: [ORT + 'ort-wasm-simd-threaded.mjs', 24738, '30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3'],
  ort: [ORT + 'ort.wasm.min.mjs', 53725, 'c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234'] };
const CACHE = 'deptharama-ai-1', MEAN = [.485, .456, .406], STD = [.229, .224, .225];
const total = Object.values(FILES).reduce((s, f) => s + f[1], 0), sum = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(v => v.toString(16).padStart(2, '0')).join('');

async function get([url, size, want], tick) {
  const store = await caches.open(CACHE).catch(() => null), had = store && await store.match(url).catch(() => null);
  if (had) { const b = await had.arrayBuffer(); if (await sum(b) === want) { tick(size); return b; } await store.delete(url); }
  const r = await fetch(url).catch(() => null); if (!r || !r.ok) throw new Error('The AI model could not be downloaded. Is this computer online?');
  const b = new Uint8Array(size), R = r.body.getReader(); let n = 0;
  for (;;) { const { done, value } = await R.read().catch(() => { throw new Error('The download of the AI model broke off. Try again'); }); if (done) break; if (n + value.length > size) { n = -1; break; } b.set(value, n); n += value.length; tick(value.length, true); }
  if (n !== size || await sum(b) !== want) throw new Error('The AI model did not arrive whole. Try again');
  if (store) await store.put(url, new Response(b)).catch(() => {}); return b.buffer;
}
let ready = null; async function load(say) {
  let got = 0, fetched = false; const tick = (n, net) => { got += n; fetched ||= net; if (fetched) say('Downloading the AI model, only this once', got / total); };
  const [model, wasm, glue, ort] = await Promise.all(['model', 'wasm', 'glue', 'ort'].map(k => get(FILES[k], tick))), link = b => URL.createObjectURL(new Blob([b], { type: 'text/javascript' }));
  say('Starting the AI model'); const O = await import(link(ort)); O.env.wasm.numThreads = 1; O.env.wasm.proxy = false; O.env.wasm.wasmBinary = wasm; O.env.wasm.wasmPaths = { mjs: link(glue) };
  return { O, S: await O.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] }) };
}
/* the model likes about 518 points on the short side, in steps of 14 */
async function depth({ O, S }, rgba, w, h) {
  const k = Math.min(518 / Math.min(w, h), 924 / Math.max(w, h)), to = v => Math.max(14, Math.round(v * k / 14) * 14), W = to(w), H = to(h), g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  g.drawImage(await createImageBitmap(new ImageData(new Uint8ClampedArray(rgba), w, h)), 0, 0, W, H); const p = g.getImageData(0, 0, W, H).data, n = W * H, x = new Float32Array(n * 3); for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) x[c * n + i] = (p[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const r = await S.run({ [S.inputNames[0]]: new O.Tensor('float32', x, [1, 3, H, W]) }), t = r[S.outputNames[0]], [oh, ow] = t.dims.slice(-2); return { d: Float32Array.from(t.data), w: ow, h: oh };
}
self.onmessage = async e => {
  const { id, rgba, w, h } = e.data, say = (text, k) => self.postMessage({ id, text, k });
  try { ready ||= load(say); const M = await ready; say('The AI model is looking at the picture'); const o = await depth(M, rgba, w, h); self.postMessage({ id, ...o }, [o.d.buffer]); }
  catch (x) { ready = null; self.postMessage({ id, error: x.message || 'The AI model did not work here' }); }
};
