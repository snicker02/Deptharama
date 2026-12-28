/* Deptharama — a picture becomes a carved relief, and the relief is photographed. MIT, Brad Stefanov
   The camera and the light come from the Delirium Darkroom (engine/photo.js, engine/bvh.js). */
import { Photo, FINISHES, FRAMES, IRISES, clamp } from './engine/photo.js?v=1.3.0';
import { plan, around, drape, findLight, layer, tidy, sheetColors, farPart, bestSplit } from './engine/relief.js?v=1.3.0';
import { resize, blur, HINTS } from './engine/depth.js?v=1.3.0';
import { Edits } from './engine/edits.js?v=1.3.0';
import { SOURCES } from './engine/sources.js?v=1.3.0';
import { EXAMPLES } from './engine/examples.js?v=1.3.0';

const VERSION = '1.3.0', $ = id => document.getElementById(id), viewer = $('viewer'), stage = $('stage'), state = $('state'), paper = $('paper'), depthCv = $('depth'), tip = $('tip');
const small = Math.min(screen.width, screen.height) < 700, coarse = matchMedia('(pointer: coarse)').matches, nap = t => new Promise(r => setTimeout(r, t));
const DEPTH = small ? 480 : 960, PICTURE = small ? 2048 : 4096;
const names = o => Object.entries(o).map(([value, x]) => ({ value, label: Array.isArray(x) ? x[0] : x.name || x }));
const p = (id, label, value, o) => ({ id, label, value, min: 0, max: 1, step: .01, wide: true, ...o }), press = (id, label, run, tip) => ({ id, label, run, tip, wide: true });
const SHAPE = { picture: 'As the picture', window: 'Fill the window', wide: ['Wide 3:2', 1.5], film: ['Screen 16:9', 16 / 9], square: ['Square', 1], tall: ['Tall 4:5', .8], poster: ['Tall 2:3', 2 / 3], phone: ['Phone 9:16', 9 / 16] };
const SIZE = small ? { 540: 'Fast', 720: 'Normal', 1080: 'Sharp' } : { 900: 'Fast', 1400: 'Normal', 2000: 'Sharp' }, CARE = { 100: 'Quick', 400: 'Good', 1500: 'Best' }, DETAIL = small ? { 240: 'Coarse', 360: 'Normal', 480: 'Fine' } : { 320: 'Coarse', 640: 'Normal', 960: 'Fine' };
const PLACE = { wall: 'On a wall', table: 'Standing on a table', air: 'In front of soft lights' };
const SHEET = { print: 'The picture on all of them', flat: 'One color each' };
const keep = { norand: true };

const sections = [
  { id: 'pic', title: 'Picture', icon: 'post', params: [
    press('openpic', 'Open a picture', () => $('file').click()), press('example', 'Next example', () => example()),
    { id: 'shape', label: 'Photo shape', value: 'picture', options: names(SHAPE), wide: true, ...keep },
    { id: 'size', label: 'Viewing size', value: small ? '720' : '1400', options: names(SIZE), wide: true, ...keep },
    { id: 'care', label: 'Clear up', value: '400', options: names(CARE), wide: true, ...keep }] },
  { id: 'depth', title: 'Depth', icon: 'layers', params: [
    p('amount', 'Relief height', .38, { max: 1.2, tip: 'How far the nearest parts stand out', ...keep }),
    { id: 'from', label: 'Depth from', value: 'picture', options: names(SOURCES), wide: true, dropdown: true, ...keep },
    { type: 'group', label: 'What counts as near' },
    p('subject', 'The subject', HINTS.subject, { tip: 'What differs from the edges of the picture stands out', ...keep }), p('round', 'Rounded subject', HINTS.round, { tip: 'Puffs the subject up instead of cutting it out flat', ...keep }),
    p('light', 'Light or dark', HINTS.light, { min: -1, tip: 'Right: bright is near. Left: dark is near', ...keep }), p('low', 'Bottom of the picture', HINTS.low, { tip: 'For ground and landscapes. Left of 0: the top is near', min: -1, ...keep }),
    p('sharp', 'What is in focus', HINTS.sharp, keep), p('haze', 'Clear air', HINTS.haze, { tip: 'Pale, misty parts go to the back', ...keep }),
    { type: 'group', label: 'Shaping' },
    p('smooth', 'Smoothness', HINTS.smooth, keep), p('detail', 'Fine detail', HINTS.detail, keep), p('sep', 'Separation', HINTS.sep, { tip: 'Pushes near and far apart', ...keep }), p('step', 'Drop at outlines', HINTS.step, { tip: (SOURCES.ai ? 'With the AI model or a depth map' : 'With a depth map') + '. Left: a figure rises gently out of the background. Right: it stands off it like a block', ...keep }), { id: 'invert', label: 'Swap near and far', value: false, wide: true, ...keep },
    { type: 'group', label: 'Flat layers' },
    p('layers', 'Layers', 0, { max: 16, step: 1, tip: '0: none. Otherwise the relief is cut into this many flat sheets, like a paper shadow box', ...keep }), { id: 'sheet', label: 'Color of the layers', value: 'print', options: names(SHEET), wide: true, dropdown: true, ...keep },
    { type: 'group', label: 'All of it' },
    { id: 'mesh', label: 'Carving', value: small ? '360' : '640', options: names(DETAIL), wide: true, ...keep },
    press('reread', 'Read the picture again', () => reread(), 'Puts these settings back to what suits this picture. Brush work stays'), press('savemap', 'Save the depth map', () => saveMap())] },
  { id: 'brush', title: 'Brush', icon: 'brush', params: [
    p('bsize', 'Size', .12, { min: .01, max: .5, ...keep }), p('bpower', 'Strength', .5, { min: .02, ...keep }), p('bhold', 'Stick to one color', .55, { tip: 'Keeps the brush on parts that look like the spot under it, so it stops at edges', ...keep }),
    p('bshow', 'See the picture', .4, { tip: 'Left: only the depth. Right: only the picture', ...keep }), press('bclear', 'Remove all brush work', () => clearBrush())] },
  { id: 'stuff', title: 'Material', icon: 'shape', params: [
    { id: 'finish', label: 'Made of', value: 'picture', options: names(FINISHES), wide: true, dropdown: true }, p('tint', 'Color of the picture', 1), p('shine', 'Shine', .45), p('bump', 'Surface texture', .25, { tip: 'Fine grooves from the picture itself' }), p('glow', 'Bright parts glow', 0, { tip: 'Bright parts give off light of their own' }), p('deep', 'Light sinks in', 0, { tip: 'Light goes in and comes out nearby, as in marble, jade and wax. Does nothing to metal and glass' }),
    { type: 'group', label: 'Second material' },
    { id: 'finish2', label: 'Far parts made of', value: 'none', options: [{ value: 'none', label: 'The same' }, ...names(FINISHES)], wide: true, dropdown: true }, p('split', 'Where it changes', .5, { tip: 'Left: only the farthest parts are of the second material. Right: nearly all of it. The Materials button above the picture lets you paint it', ...keep }), p('tint2', 'Color of the picture there', 0), p('shine2', 'Shine there', .5),
    { type: 'group', label: 'Around it' },
    { id: 'place', label: 'Where', value: 'wall', options: names(PLACE), wide: true, dropdown: true }, { id: 'frame', label: 'Frame', value: 'none', options: names(FRAMES), wide: true, dropdown: true }, p('frameWidth', 'Frame width', .1, { min: .02, max: .3 }), { id: 'wall', label: 'Background color', value: '#6a6660', wide: true }, p('bokeh', 'Soft lights', .5, { tip: 'Shows with “In front of soft lights”' })] },
  { id: 'light', title: 'Light', icon: 'light', params: [
    { id: 'dragLight', label: 'Drag moves the light', value: false, wide: true, ...keep }, p('angle', 'From which side', 130, { min: 0, max: 360, step: 1, unit: '°', wrap: true, tip: '0 right, 90 above, 180 left' }), p('height', 'Height', 34, { min: 4, max: 88, step: 1, unit: '°', tip: 'Low light grazes the relief and draws long shadows' }), press('findlight', 'Find a good light', () => goodLight()),
    p('key', 'Strength', 1, { max: 2 }), p('soft', 'Soft shadows', .4), p('warm', 'Warmth', .55), p('fill', 'Light all around', .8, { max: 2 }),
    { type: 'group', label: 'Second light' }, p('key2', 'Second strength', .22), { id: 'color2', label: 'Second color', value: '#8fb8ff', wide: true }, p('angle2', 'Second side', 340, { min: 0, max: 360, step: 1, unit: '°', wrap: true }),
    { type: 'group', label: 'In the air' }, p('fog', 'Fog', 0, { tip: 'Haze that gets thicker towards the back' }), { id: 'fogColor', label: 'Fog color', value: '#e6ebf0', wide: true }, p('beams', 'Light beams', 0, { tip: 'The main light comes through a screen with slits. With some fog you see the beams' }), p('beamWidth', 'Width of the beams', .35)] },
  { id: 'lens', title: 'Lens', icon: 'camera', params: [
    p('blur', 'Blur', .4), { id: 'iris', label: 'Shape of the blur', value: 'round', options: names(IRISES), wide: true, dropdown: true }, p('swirl', 'Old lens swirl', 0, { tip: 'Blur turns around the middle, as in old portrait lenses' }), p('tilt', 'Tilted focus', 0, { tip: 'Only a band stays sharp, so that things look like a small model. Click where the band should be' }), p('tiltTurn', 'Direction of the band', 0, { min: -90, max: 90, step: 1, unit: '°' }),
    { type: 'group', label: 'Camera' }, press('middle', 'Find the focus again', () => { focus = null; touched(); kit.commit(); }), p('zoom', 'Closer', 1.12, { min: .5, max: 12, log: true, ...keep }), p('yaw', 'Turn', -17, { min: -85, max: 85, step: .1, unit: '°', ...keep }), p('pitch', 'Tilt', 11, { min: -80, max: 85, step: .1, unit: '°', ...keep }),
    p('panX', 'Move sideways', 0, { min: -1.5, max: 1.5, step: .001, ...keep }), p('panY', 'Move up', 0, { min: -1.5, max: 1.5, step: .001, ...keep }), p('fov', 'Lens angle', 32, { min: 12, max: 90, step: 1, unit: '°', ...keep }), press('front', 'Look straight at it', () => { focus = null; kit.setAll({ yaw: 0, pitch: 0, panX: 0, panY: 0, zoom: 1.05 }); })] },
  { id: 'finishing', title: 'Finish', icon: 'render', params: [p('exposure', 'Brightness', 0, { min: -2, max: 2, ...keep }), p('con', 'Contrast', .3, keep), p('sat', 'Saturation', 1.12, { max: 2, ...keep }), p('bloom', 'Glow', .35, keep), p('vig', 'Dark corners', .4, keep), p('grain', 'Film grain', .15, keep)] }
];
const LOOK = ['fov', 'yaw', 'pitch', 'zoom', 'panX', 'panY', 'blur', 'place', 'wall', 'bokeh', 'finish', 'tint', 'shine', 'bump', 'glow', 'frame', 'frameWidth', 'angle', 'height', 'key', 'soft', 'warm', 'fill', 'key2', 'color2', 'angle2', 'deep', 'finish2', 'tint2', 'shine2', 'iris', 'swirl', 'tilt', 'tiltTurn', 'fog', 'fogColor', 'beams', 'beamWidth', 'exposure', 'con', 'sat', 'bloom', 'vig', 'grain'];
const CAMERA = new Set(['fov', 'yaw', 'pitch', 'zoom', 'panX', 'panY']), DEPTHS = new Set(['subject', 'round', 'light', 'low', 'sharp', 'haze', 'smooth', 'detail', 'sep', 'step', 'invert']), SOLID = new Set(['amount', 'mesh', 'layers', 'sheet', 'place', 'frame', 'frameWidth']);

let kit, photo = null, pic = null, edits = null, mixer = null, partTool = 'near', byPaper = false, focus = null, mode = 'photo', tool = 'raise', saving = null, less = 1, live = 0, quickDue = true, plain = true, shown = false, last = -1, broken = false;
const look = () => ({ ...Object.fromEntries(LOOK.map(k => [k, kit.get(k)])), focus });
let note = null; const say = (t, k) => { if (note) [t, k] = note; state.hidden = !t; state.firstElementChild.textContent = t || ''; state.lastElementChild.style.display = k == null ? 'none' : ''; if (k != null) state.querySelector('b').style.width = Math.round(clamp(k, 0, 1) * 100) + '%'; };
const oops = e => { console.warn(e); say(''); kit.toast(e.message || 'That did not work', 5000); };

/* ── workers: one job at a time, and of those that wait only the newest ── */
function line(url, done) {
  let W = null, busy = false, next = null, id = 0, want = 0;
  const start = () => { W = new Worker(new URL(url, import.meta.url), { type: 'module' }); W.onmessage = e => { busy = false; const m = e.data; if (next) go(); if (m.error) oops(new Error(m.error)); else if (m.id > want) done(m); }; W.onerror = e => { busy = false; oops(new Error(e.message || 'A part of the app could not be loaded')); }; };
  const go = () => { const [m, t] = next(); next = null; busy = true; W.postMessage(m, t || []); };
  return { ask(make) { if (!W) start(); const k = ++id; next = () => { const [m, t] = make(); return [{ ...m, id: k }, t]; }; if (!busy) go(); return k; }, forget() { want = id; next = null; }, get busy() { return busy || !!next; } };
}
const reader = line('./engine/depth.js?v=1.3.0', m => { if (!edits) return; if (m.id === firstRead) { hints = m.hints; quiet(() => kit.setAll(hints, { nocommit: true })); edits.base(m.d); begin(); } else { edits.base(m.d); if (relight) { relight = false; autoSplit(); goodLight(true); kit.toast('The AI model has read the depth. The brush still works on top of it'); } carve(); drawDepth(); } });
const sorter = line('./engine/scene-worker.js?v=1.3.0', m => { if (photo && m.id === newest) { photo.sorted(m); quickDue = true; } });
let hints = HINTS, firstRead = -1, newest = -1, hush = false, given = null, token = 0, relight = false; const quiet = f => { hush = true; try { f(); } finally { hush = false; } };
const mixNow = () => Object.fromEntries([...DEPTHS].map(k => [k, kit.get(k)]));
const read = () => { if (pic) reader.ask(() => [{ mix: mixNow() }]); };

/* ── from the depth to a solid relief ── */
let G = null, H = null, carveT = 0;
function carve(wait = 0) {
  if (!edits || !edits.final || !photo) return; const amount = Math.max(.001, kit.get('amount')); G = plan(pic.width, pic.height, +kit.get('mesh')); H = resize(edits.final, edits.w, edits.h, G.gw, G.gh); const n = +kit.get('layers'), cut = n > 1; if (cut) { const m = Math.max(G.gw, G.gh); H = layer(blur(tidy(blur(H, G.gw, G.gh, Math.max(1, Math.round(m * .010))), G.gw, G.gh, n, m * m * .0008), G.gw, G.gh, 1), G.gw, G.gh, n); }
  const o = { amount, place: kit.get('place'), frame: kit.get('frame'), frameWidth: kit.get('frameWidth') }, A = around(G, H, o), P = { d: pic.rgba, w: edits.w, h: edits.h }, U = given || cut ? drape(G, H, amount, P) : null; photo.sheets = cut && kit.get('sheet') === 'flat' ? sheetColors(H, G.gw, G.gh, n, P) : null; photo.wide = o.frame === 'none' ? 0 : o.frameWidth; photo.heights(G, H, amount, A, U); parts(); fit(); photo.set(look()); photo.light(); quickDue = true;
  clearTimeout(carveT); carveT = setTimeout(() => { newest = sorter.ask(() => { const h = H.slice(), a = A.slice(); return [{ G, H: h, amount, A: a, U }, [h.buffer, a.buffer]]; }); }, wait);
}
/* which parts are of the second material. The AI model and a depth map know far from near better than the relief, where a figure rises gently: then their own depth decides */
const nearness = () => { if (!given || +kit.get('layers') > 1) return null; return kit.get('invert') ? given.map(v => 1 - v) : given; };
const mixed = () => kit.get('finish2') !== 'none';
function parts() { if (!photo || !G || !H || !mixer || !mixed()) return; const M = new Uint8Array(H.length), t = kit.get('split'), P = mixer.touched ? resize(mixer.final, mixer.w, mixer.h, G.gw, G.gh) : null, own = nearness(), Z = own ? resize(own, edits.w, edits.h, G.gw, G.gh) : H; for (let i = 0; i < M.length; i++) M[i] = Math.round(farPart(Z[i], t, P ? P[i] : .5) * 255); photo.parts(M, G.gw, G.gh); quickDue = true; plain = true; last = -1; }
const autoSplit = () => { if (edits && edits.final && mixed()) quiet(() => kit.setAll({ split: +bestSplit(nearness() || edits.final).toFixed(2) }, { nocommit: true })); };
function mixBar() { const on = mixed(), name = k => (FINISHES[k] || {}).name || ''; document.querySelector('#bar [data-mode=mix]').hidden = !on; if (!on && mode === 'mix') setMode('photo'); for (const [part, k] of [['near', 'finish'], ['far', 'finish2']]) { const b = document.querySelector('#bar [data-part=' + part + ']'); b.textContent = kit.get('finish') === kit.get('finish2') ? (part === 'near' ? 'Near' : 'Far') : name(kit.get(k)); b.title = 'Paint with: ' + name(kit.get(k)); } }
const aspect = () => { if (!kit) return 1; const s = kit.get('shape'), w = photo && photo.wide || 0; if (s === 'window') { const b = stage.getBoundingClientRect(); return clamp(b.width / Math.max(1, b.height), .3, 3.5); } if (s !== 'picture') return SHAPE[s][1]; if (!pic) return 1; const a = pic.width / pic.height, hx = Math.min(1, a), hy = Math.min(1, 1 / a); return clamp((hx + w) / (hy + w), .3, 3.5); };
const dims = (long = +kit.get('size') * less) => { const a = aspect(), k = v => Math.max(64, Math.round(v / 2) * 2); return a >= 1 ? [k(long), k(long / a)] : [k(long * a), k(long)]; };
function fit(force) { const [w, h] = dims(); if (!photo || !force && photo.W === w && photo.H2 === h) return; const c = photo.gl.canvas; c.width = w; c.height = h; photo.size(w, h); quickDue = true; }

/* ── a picture comes in ── */
async function openPicture(src, name) {
  if (saving) { kit.toast('One picture is being saved. Try again in a moment'); return; } say('Opening the picture', .05);
  try {
    const m = src instanceof Blob ? await createImageBitmap(src, { imageOrientation: 'from-image' }).catch(() => { throw new Error('That file is not a picture this browser can open'); }) : src, k = Math.min(1, PICTURE / Math.max(m.width, m.height)), c = document.createElement('canvas');
    if (Math.min(m.width, m.height) < 16) throw new Error('That picture is too small'); if (Math.max(m.width, m.height) / Math.min(m.width, m.height) > 8) throw new Error('That picture is too long and thin'); c.width = Math.round(m.width * k); c.height = Math.round(m.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, c.width, c.height); if (m.close) m.close();
    const q = DEPTH / Math.max(c.width, c.height), w = Math.max(16, Math.round(c.width * q)), h = Math.max(16, Math.round(c.height * q)), s = document.createElement('canvas'); s.width = w; s.height = h; const t = s.getContext('2d', { willReadFrequently: true }); t.imageSmoothingQuality = 'high'; t.drawImage(c, 0, 0, w, h);
    const rgba = t.getImageData(0, 0, w, h).data; if (!photo) start(); reader.forget(); sorter.forget(); newest = -1; clearTimeout(carveT); note = null; relight = false; pic = c; pic.name = name || 'Picture'; pic.rgba = rgba; given = null; token = Math.random().toString(36).slice(2); edits = new Edits(rgba, w, h); mixer = new Edits(rgba, w, h, edits.C); mixer.base(new Float32Array(w * h).fill(.5)); focus = null; view = null; shown = false; photo.fresh = false; photo.picture(c, c.width, c.height);
    const K = colorsOf(rgba); photo.colors = K.five; fromWas = 'picture'; quiet(() => kit.setAll({ from: kit.get('from') === 'ai' ? 'ai' : 'picture', wall: K.wall, invert: false, yaw: -17, pitch: 11, zoom: 1.12, panX: 0, panY: 0 }, { nocommit: true }));
    say('Reading its depth', .3); firstRead = reader.ask(() => { const d = rgba.slice(); return [{ rgba: d, w, h, auto: true, mix: mixNow() }, [d.buffer]]; });
  } catch (e) { oops(e); }
}
function begin() { goodLight(true); autoSplit(); carve(); depthCv.width = edits.w; depthCv.height = edits.h; drawDepth(); placePaper(); kit.resetHistory(); if (kit.get('from') === 'ai') chooseSource('ai'); }
/* five colors that stand for the picture, and a quiet one to put behind it */
function colorsOf(d) {
  const B = new Map(); let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 13) { const k = (d[i] >> 5) << 6 | (d[i + 1] >> 5) << 3 | d[i + 2] >> 5, q = B.get(k) || [0, 0, 0, 0]; q[0] += d[i]; q[1] += d[i + 1]; q[2] += d[i + 2]; q[3]++; B.set(k, q); r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  const L = [...B.values()].map(q => { const c = [q[0] / q[3], q[1] / q[3], q[2] / q[3]], hi = Math.max(...c), lo = Math.min(...c); return { c, k: Math.sqrt(q[3] / n) * (.15 + (hi - lo) / 255) }; }), five = []; while (five.length < 5) { let best = L[0], s = -1; for (const q of L) { const far = five.reduce((a, f) => Math.min(a, Math.hypot(...q.c.map((v, i) => v - f[i])) / 160), 1), v = q.k * (far + .02); if (v > s) { s = v; best = q; } } five.push(best.c); }
  const hex = c => '#' + c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''), m = [r / n, g / n, b / n], l = .3 * m[0] + .59 * m[1] + .11 * m[2] || 1, to = l > 128 ? 92 : 128; return { five: five.map(hex), wall: hex(m.map(v => (l + (v - l) * .55) * to / l)) };
}
let nth = -1; function example(i = nth + 1) { nth = i % EXAMPLES.length; const [name, f] = EXAMPLES[nth]; return openPicture(f(), name); }
async function reread() { if (!pic) return; const was = given; given = null; fromWas = 'picture'; quiet(() => kit.setAll({ from: 'picture', ...HINTS, ...hints }, { nocommit: true })); reader.ask(() => [{ mix: mixNow(), ...(was ? { given: null } : {}) }]); kit.commit(); }
const pickFile = input => new Promise(ok => { const el = $(input); el.value = ''; const end = v => { el.onchange = el.oncancel = null; ok(v); }; el.onchange = () => end(el.files[0] || null); el.oncancel = () => end(null); el.click(); });
let fromWas = 'picture', aiRead = null; async function chooseSource(k) {
  if (!pic) return; const t = token, here = () => t === token && kit.get('from') === k, say2 = (...a) => { if (here()) { note = a; say(); } };
  try {
    const S = SOURCES[k]; if (!S) throw new Error('That is not available on this device'); const d = k === 'ai' && aiRead && aiRead.t === t ? aiRead.d : await S.run({ canvas: pic, rgba: pic.rgba, w: edits.w, h: edits.h, pickFile: () => pickFile('mapfile'), say: say2 }); if (k === 'ai' && t === token) aiRead = { t, d };
    if (!here()) return; note = null; say(''); if (d === undefined) { quiet(() => kit.set('from', fromWas)); return; }
    const fresh = k === 'ai' && fromWas !== 'ai'; fromWas = k; given = d; if (fresh) relight = true; reader.ask(() => [{ given: d, mix: mixNow() }]); if (d && k === 'map') kit.toast('Depth map in use. “What counts as near” has no effect on it');
  } catch (e) { if (!here()) return; note = null; quiet(() => kit.set('from', fromWas)); oops(e); }
}
function saveMap() { if (!edits || !edits.final) return; const { w, h, final: F } = edits, c = document.createElement('canvas'), g = c.getContext('2d'), m = g.createImageData(w, h); c.width = w; c.height = h; let lo = 9, hi = -9; for (const v of F) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < F.length; i++) { m.data[i * 4] = m.data[i * 4 + 1] = m.data[i * 4 + 2] = Math.round((F[i] - lo) / (hi - lo || 1) * 255); m.data[i * 4 + 3] = 255; } g.putImageData(m, 0, 0); c.toBlob(b => { const a = document.createElement('a'); a.download = 'Deptharama depth.png'; a.href = URL.createObjectURL(b); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }); }
function goodLight(silent) { if (!edits || !edits.final) return; const a = pic.width / pic.height, L = findLight(edits.final, edits.w, edits.h, kit.get('amount'), Math.min(1, a), Math.min(1, 1 / a)); const v = { angle: L.angle, height: L.height, angle2: (L.angle + 200) % 360 }; if (silent) quiet(() => kit.setAll(v, { nocommit: true })); else kit.setAll(v); }

/* ── the card ── */
function start() {
  const c = $('cv'), gl = c.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('Deptharama needs WebGL 2, which this browser does not offer.'); photo = new Photo(gl, small); c.addEventListener('webglcontextlost', e => { e.preventDefault(); if (photo && photo.gl === gl) revive(); });
}
/* a card that gives up gets a fresh start with a smaller picture */
function revive() {
  if (broken) return; broken = true; if (saving) saving.stop = true; photo = null; say('Starting again with a smaller picture'); less *= .7; setTimeout(() => { broken = false; if (less < .3) { say(''); kit.toast('The graphics card keeps giving up. Try a smaller picture or coarser carving', 8000); return; } const old = $('cv'), n = old.cloneNode(false); old.replaceWith(n); try { start(); photo.picture(pic, pic.width, pic.height); photo.colors = colorsOf(pic.rgba).five; shown = false; carve(); } catch (e) { oops(e); } }, 700);
}
const touched = () => { live = performance.now(); quickDue = true; plain = true; if (photo) photo.set(look()); };
async function run() {
  let seen = 0, busy = false;
  for (;;) {
    await new Promise(r => { const t = setTimeout(r, 80); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
    if (!photo || saving || document.hidden || !photo.G || !photo.a) { if (saving) await nap(60); continue; }
    const now = performance.now(), moving = now - live < 170 || mode !== 'photo' || !photo.ready, want = +kit.get('care');
    if (moving) { if (quickDue) { quickDue = false; try { photo.quick(); } catch (e) { if (photo && photo.gl.isContextLost()) revive(); else oops(e); } plain = true; last = -1; } if (mode === 'photo' && !photo.ready) say('Carving the relief', .7); else if (mode !== 'photo') say(''); continue; }
    if (photo.metered && photo.n >= want) { if (last !== -2) { photo.show(); last = -2; say('Done', 1); setTimeout(() => { if (last === -2 && !saving) say(''); }, 1800); } await nap(60); continue; }
    if (busy) continue; busy = true; const mine = photo; try { await mine.work(small ? 50 : 30); } catch (e) { if (photo === mine) { if (/ran out/.test(e.message)) revive(); else { oops(e); await nap(2000); } } } busy = false;
    if (photo !== mine || saving || !mine.ready || performance.now() - live < 170) continue;
    if (mine.metered && mine.n >= (plain ? Math.min(6, want) : 1)) { const t = performance.now(); if (plain || t - seen > (mine.n < 40 ? 150 : 500)) { mine.show(); seen = t; plain = false; last = mine.n; if (!shown) { shown = true; hello(); } } }
    say('Clearing up ' + (mine.metered ? Math.min(99, Math.round(100 * mine.n / want)) : 0) + '%', mine.metered ? mine.n / want : 0);
  }
}
let met = false; const hello = () => { if (met) return; met = true; kit.toast(coarse ? 'Drag to turn it, pinch to go closer, tap what should be sharp' : 'Drag to turn it, scroll to go closer, click what should be sharp', 6000); };

/* ── hands on the photo ── */
const fingers = new Map(); let grip = null, travelled = 0, button = 0;
const pair = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
const frameBox = () => { const b = $('cv').getBoundingClientRect(), a = photo.W / photo.H2, w = Math.min(b.width, b.height * a), h = w / a; return { x: b.left + (b.width - w) / 2, y: b.top + (b.height - h) / 2, w, h }; };
function slide(dx, dy) { const C = photo.C, b = frameBox(), k = 2 * C.tn * C.dist / b.h; kit.set('panX', kit.get('panX') - dx * k / Math.max(.25, Math.cos(kit.get('yaw') * Math.PI / 180))); kit.set('panY', kit.get('panY') + dy * k / Math.max(.25, Math.cos(kit.get('pitch') * Math.PI / 180))); }
const closer = k => kit.set('zoom', clamp(kit.get('zoom') * k, .5, 12));
stage.addEventListener('contextmenu', e => e.preventDefault());
stage.addEventListener('pointerdown', e => { if (mode !== 'photo' || !photo || !photo.C || saving) return; stage.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) { travelled = 0; button = e.button || (e.shiftKey ? 2 : 0); } else { travelled = 99; grip = pair(); } });
stage.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f || !photo || !photo.C) return; const dx = e.clientX - f[0], dy = e.clientY - f[1];
  if (fingers.size > 1) { fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) { const g = pair(); closer(g.d / Math.max(1, grip.d)); slide(g.x - grip.x, g.y - grip.y); grip = g; } return; }
  if (travelled < (coarse ? 9 : 4)) { travelled = Math.max(travelled, Math.hypot(dx, dy)); if (travelled < (coarse ? 9 : 4)) return; } fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (kit.get('dragLight') && !button) { const b = frameBox(), x = (e.clientX - b.x - b.w / 2) / (b.w / 2), y = -(e.clientY - b.y - b.h / 2) / (b.h / 2), a = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; kit.set('angle', a); kit.set('height', clamp(88 - Math.hypot(x, y) * 74, 6, 88)); }
  else if (button) slide(dx, dy); else { kit.set('yaw', clamp(kit.get('yaw') - dx * .28, -85, 85)); kit.set('pitch', clamp(kit.get('pitch') + dy * .28, -80, 85)); }
});
const lift = e => { const had = fingers.delete(e.pointerId); if (!had) return; if (fingers.size === 1) { grip = null; button = 0; return; } if (fingers.size) return; if (e.type === 'pointerup' && travelled < 5 + (coarse ? 4 : 0) && !button) sharpen(e); else if (travelled) kit.commit(); };
stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift);
let wheelT = 0; stage.addEventListener('wheel', e => { if (saving) return; e.preventDefault(); if (mode !== 'photo') { zoomPaper(Math.exp(-clamp(e.deltaY, -120, 120) * .0016), e.clientX, e.clientY); return; } if (!photo) return; closer(Math.exp(-clamp(e.deltaY, -120, 120) * .0012)); clearTimeout(wheelT); wheelT = setTimeout(() => kit.commit(), 400); }, { passive: false });
function sharpen(e) {
  if (!photo.V) return; const b = frameBox(), q = photo.spot([(e.clientX - b.x) / b.w, 1 - (e.clientY - b.y) / b.h]); if (!q) return; const uv = photo.uvAt(q); focus = uv.every(v => v >= 0 && v <= 1) && q[2] > -.02 ? { uv } : q;
  const s = stage.getBoundingClientRect(), r = $('ring'); r.hidden = true; void r.offsetWidth; r.style.left = e.clientX - s.left + 'px'; r.style.top = e.clientY - s.top + 'px'; r.hidden = false; photo.set(look()); kit.commit();
}

/* ── fixing the depth ── */
let view = null, stroke = null, art = null;
const base = () => { const b = stage.getBoundingClientRect(), k = Math.min(b.width / edits.w, b.height / edits.h); return { k, x: (b.width - edits.w * k) / 2, y: (b.height - edits.h * k) / 2 }; };
function placePaper() { if (!edits || mode === 'photo') return; view ||= { z: 1, x: 0, y: 0 }; const b = base(), k = b.k * view.z; depthCv.style.transform = `translate(${b.x + view.x}px,${b.y + view.y}px) scale(${k})`; }
function zoomPaper(k, cx, cy) { if (!view) return; const s = stage.getBoundingClientRect(), b = base(), z = clamp(view.z * k, 1, 10), f = z / view.z, x = cx - s.left - b.x, y = cy - s.top - b.y; view = z === 1 ? { z, x: 0, y: 0 } : { z, x: x - (x - view.x) * f, y: y - (y - view.y) * f }; placePaper(); }
const onPaper = e => { const s = stage.getBoundingClientRect(), b = base(), k = b.k * view.z; return [(e.clientX - s.left - b.x - view.x) / k, (e.clientY - s.top - b.y - view.y) / k]; };
/* gray by nearness, lit from the upper left so that every dent shows, with the picture shining through */
function drawDepth(part) {
  if (!edits || !edits.final || mode === 'photo') return; if (mode === 'mix') return drawParts(part); const { w, h, final: F } = edits, g = depthCv.getContext('2d'), show = kit.get('bshow'), P = pic.rgba; if (!art || art.width !== w || art.height !== h) { art = g.createImageData(w, h); part = null; }
  let [x0, y0, x1, y1] = part || [0, 0, w, h]; x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w, x1 + 1); y1 = Math.min(h, y1 + 1); const D = art.data, s = Math.max(w, h) * .16;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x, dx = F[y * w + Math.min(w - 1, x + 1)] - F[y * w + Math.max(0, x - 1)], dy = F[Math.min(h - 1, y + 1) * w + x] - F[Math.max(0, y - 1) * w + x], l = clamp(1 + (dx + dy) * s * .28, .45, 1.6), v = clamp(18 + F[i] * 215, 0, 255) * l; for (let c = 0; c < 3; c++) D[i * 4 + c] = v * (1 - show) + P[i * 4 + c] * (show + (1 - show) * 0) * (1 + (l - 1) * (1 - show)); D[i * 4 + 3] = 255; }
  g.putImageData(art, 0, 0, x0, y0, x1 - x0, y1 - y0);
}
/* the picture, with the parts of the second material striped */
function drawParts(part) {
  const { w, h } = edits, F = nearness() || edits.final, M = mixer.final, g = depthCv.getContext('2d'), P = pic.rgba, t = kit.get('split'), n = +kit.get('layers'), step = Math.max(6, Math.round(Math.max(w, h) / 90)); if (!art || art.width !== w || art.height !== h) { art = g.createImageData(w, h); part = null; }
  let [x0, y0, x1, y1] = part || [0, 0, w, h]; x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1); const D = art.data;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x, v = n > 1 ? Math.min(n - 1, Math.floor(clamp(F[i], 0, .9999) * n)) / (n - 1) : F[i], f = farPart(v, t, M[i]), s = (x + y) % step < step / 2 ? .62 : .34, l = (P[i * 4] * .3 + P[i * 4 + 1] * .59 + P[i * 4 + 2] * .11) * .6; for (let c = 0; c < 3; c++) D[i * 4 + c] = P[i * 4 + c] * (1 - f) + f * (l * (1 - s) + [86, 150, 235][c] * s); D[i * 4 + 3] = 255; }
  g.putImageData(art, 0, 0, x0, y0, x1 - x0, y1 - y0);
}
const radius = () => kit.get('bsize') * Math.max(edits.w, edits.h) * .5 / Math.sqrt(view.z);
function showTip(e) { if (!edits || !view) return; const s = stage.getBoundingClientRect(), d = radius() * base().k * view.z * 2; tip.hidden = false; tip.style.width = tip.style.height = d + 'px'; tip.style.left = e.clientX - s.left + 'px'; tip.style.top = e.clientY - s.top + 'px'; }
const join = (a, b) => !a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
function paint(to, pressure) { const S = stroke, r = radius(), step = Math.max(1, r * .18), d = Math.hypot(to[0] - S.at[0], to[1] - S.at[1]), n = Math.floor(d / step), at = S.at; if (!n && S.any) return; const pw = kit.get('bpower') * (pressure || 1), t = S.flip ? { raise: 'lower', lower: 'raise' }[tool] || tool : tool; for (let i = S.any ? 1 : 0; i <= n; i++) { const k = d ? i * step / d : 0; S.at = [at[0] + (to[0] - at[0]) * k, at[1] + (to[1] - at[1]) * k]; S.dirty = join(S.dirty, S.mix ? mixer.dab(partTool === 'erase' ? 'erase' : 'level', S.at[0], S.at[1], r, pw * 1.6, kit.get('bhold'), (partTool === 'far') !== S.flip ? 1 : 0) : edits.dab(t, S.at[0], S.at[1], r, pw, kit.get('bhold'), S.level)); } S.any = true; if (!S.due) { S.due = true; requestAnimationFrame(() => { S.due = false; drawDepth(S.dirty); S.dirty = null; if (S.mix) parts(); else carve(500); }); } }
const force = e => e.pointerType === 'pen' ? clamp(e.pressure * 1.6, .05, 1.6) : 1, touches = new Map(); let two = null;
paper.addEventListener('pointerdown', e => {
  if (!edits || !edits.final || saving) return; e.stopPropagation(); paper.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) { if (stroke) { const E = stroke.mix ? mixer : edits; stroke = null; E.own.size && rollback(E); } const [a, b] = [...touches.values()]; two = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; tip.hidden = true; return; } if (touches.size > 2) return;
  if (e.button === 1 || e.button === 2) { two = { x: e.clientX, y: e.clientY }; return; } const at = onPaper(e), i = clamp(Math.round(at[1]), 0, edits.h - 1) * edits.w + clamp(Math.round(at[0]), 0, edits.w - 1); stroke = { at, level: edits.final[i], flip: e.altKey, id: e.pointerId, mix: mode === 'mix' }; showTip(e); paint(at, force(e));
});
/* a second finger means moving the view: take back the dab that the first one left */
function rollback(E) { const id = E.id; E.id = -1; E.go(id); drawDepth(); if (E === mixer) parts(); else carve(200); }
paper.addEventListener('pointermove', e => {
  if (mode === 'photo' || !edits || !view) return; if (!touches.has(e.pointerId)) { showTip(e); return; } touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (two) { if (touches.size === 2) { const [a, b] = [...touches.values()], n = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; view.x += n.x - two.x; view.y += n.y - two.y; zoomPaper(n.d / Math.max(1, two.d), n.x, n.y); two = n; } else if (touches.size === 1 && two.d == null) { view.x += e.clientX - two.x; view.y += e.clientY - two.y; two = { x: e.clientX, y: e.clientY }; placePaper(); } return; }
  if (stroke && stroke.id === e.pointerId) { showTip(e); for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) paint(onPaper(q), force(e)); }
});
const off = e => { if (!touches.delete(e.pointerId)) return; if (stroke && stroke.id === e.pointerId) { (stroke.mix ? mixer : edits).keep(); stroke = null; kit.commit(); if (e.pointerType === 'touch') tip.hidden = true; } if (!touches.size) two = null; };
paper.addEventListener('pointerup', off); paper.addEventListener('pointercancel', off); paper.addEventListener('pointerleave', () => { if (!touches.size) tip.hidden = true; });
function clearBrush() { const E = mode === 'mix' ? mixer : edits; if (E && E.clear()) { drawDepth(); if (E === mixer) parts(); else carve(); kit.commit(); } else kit.toast('There is no brush work to remove'); }
function setMode(m) { if (m === mode || saving || m !== 'photo' && !(edits && edits.final) || m === 'mix' && !mixed()) return; mode = m; const fix = m !== 'photo'; paper.hidden = !fix; stage.classList.toggle('fix', fix); viewer.classList.toggle('fix', fix); tip.hidden = true; document.querySelector('#bar .dig').hidden = m !== 'depth'; document.querySelector('#bar .mix').hidden = m !== 'mix'; document.querySelectorAll('#bar [data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m)); if (fix) { placePaper(); drawDepth(); say(''); } quickDue = true; plain = true; }
function setPart(t) { partTool = t; document.querySelectorAll('#bar [data-part]').forEach(b => b.setAttribute('aria-pressed', b.dataset.part === t)); }
function setTool(t) { tool = t; document.querySelectorAll('#bar [data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t)); }
$('bar').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.mode) setMode(b.dataset.mode); if (b.dataset.tool) setTool(b.dataset.tool); if (b.dataset.part) setPart(b.dataset.part); }); setTool('raise'); setPart('near');

/* ── files ── */
$('file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) openPicture(f, f.name); });
let inside = 0; const carries = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', e => { if (carries(e)) { inside++; $('drop').hidden = false; } }); addEventListener('dragleave', () => { if (--inside <= 0) { inside = 0; $('drop').hidden = true; } }); addEventListener('dragover', e => { if (carries(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!carries(e)) return; e.preventDefault(); inside = 0; $('drop').hidden = true; const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/')); if (f) openPicture(f, f.name); else kit.toast('That is not a picture'); });
addEventListener('paste', e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(f => f.type.startsWith('image/')); if (f) openPicture(f, 'Pasted'); });

/* ── saving ── */
const stopBtn = document.createElement('button'); stopBtn.type = 'button'; stopBtn.className = 'dr-stop'; stopBtn.textContent = 'Save now'; stopBtn.title = 'Save it as clear as it is by now'; stopBtn.hidden = true; stopBtn.onclick = () => { if (saving) saving.stop = true; };
async function render(w, h, mime, q) {
  if (!photo || !photo.G) throw new Error('Open a picture first'); if (saving) throw new Error('One picture is being saved already'); const D = photo, W0 = D.W, H0 = D.H2, one = saving = { stop: false }, want = +kit.get('care'), c = D.gl.canvas;
  try {
    stopBtn.hidden = false; for (let i = 0; !D.ready && i < 400; i++) { say('Carving the relief', .5); await nap(50); } if (!D.ready) throw new Error('The relief is not ready yet'); await nap(150); D.set(look());
    if (w !== W0 || h !== H0) { c.width = w; c.height = h; D.size(w, h); }
    while (photo === D && (!D.metered || D.n < want && !(one.stop && D.n >= 4))) { await D.work(80); say('Saving ' + (D.metered ? Math.round(100 * D.n / want) : 0) + '%', D.metered ? D.n / want : 0); if (D.metered && D.n && D.n % 8 === 0) D.show(); await nap(0); }
    if (photo !== D) throw new Error('The graphics card ran out of room. Try a smaller size'); D.show(); const b = await new Promise(r => c.toBlob(r, mime, q)); if (!b) throw new Error('This browser could not make a file that big'); return b;
  } catch (e) { if (/ran out/.test(e.message) && photo === D) setTimeout(revive); throw e; }
  finally { stopBtn.hidden = true; say(''); if (photo === D && !D.gl.isContextLost() && (D.W !== W0 || D.H2 !== H0)) { c.width = W0; c.height = H0; D.size(W0, H0); } saving = null; quickDue = true; plain = true; live = performance.now(); last = -1; }
}
const any = a => a[Math.floor(Math.random() * a.length)], within = (a, b) => +(a + Math.random() * (b - a)).toFixed(2);
function surprise() {
  const f = any(['picture', 'picture', 'picture', 'glazed', 'plaster', 'clay', 'stone', 'bronze', 'gold', 'silver', 'foil', 'marble', 'jade', 'wax', 'wood', 'glass', 'paper']), f2 = Math.random() < .25 ? any(Object.keys(FINISHES).filter(k => k !== f && k !== 'paper' && k !== 'glass')) : 'none', F2 = FINISHES[f2] || { tint: 0, shine: .5 }, beam = Math.random() < .15, a = Math.round(within(25, 155)), wall = any(['#2b2d33', '#8a8378', '#5c4a3d', '#39505a', '#6e3b36', '#c9c2b4', '#40513f']);
  kit.setAll({ finish: f, finish2: f2, deep: FINISHES[f].deep || 0, tint2: F2.tint, shine2: F2.shine, iris: any(['round', 'round', 'hex', 'heart', 'star']), swirl: Math.random() < .25 ? within(.3, 1) : 0, tilt: Math.random() < .12 ? within(.4, .9) : 0, tiltTurn: 0, fog: beam || Math.random() < .15 ? within(.15, .5) : 0, beams: beam ? within(.6, 1) : 0, beamWidth: within(.2, .6), tint: FINISHES[f].tint, shine: clamp(FINISHES[f].shine + within(-.1, .1), 0, 1), place: any(Object.keys(PLACE)), frame: any(['none', 'none', 'black', 'white', 'wood', 'gold']), frameWidth: within(.05, .16), wall, bokeh: within(.2, .9), angle: a, height: Math.round(within(15, 50)), soft: within(.05, .8), warm: within(.3, .9), fill: within(.4, 1.2), key2: within(0, .5), color2: any(['#8fb8ff', '#ff9e6b', '#7fe0c9', '#d79bff', '#ffd98a']), angle2: (a + 200) % 360, blur: within(.1, .7), yaw: Math.round(within(-38, 38)), pitch: Math.round(within(-8, 30)) }); }

/* ── controls ── */
const shelfBtn = document.createElement('button'); shelfBtn.hidden = true; document.body.append(shelfBtn);
let readT = 0; kit = SnickerKit.create({
  app: 'Deptharama', version: VERSION, viewer, sections,
  about: 'Carves a picture into a relief and photographs it. The depth is read from the picture itself, by hints such as what stands out, what is bright and what is in focus. For people, animals and scenes, a computer can use an AI model instead: Depth, then Depth from. Where it guesses wrong, press Fix depth and paint. Near and far parts can be of different materials: Material, then Far parts made of. The photo follows light for real: it starts grainy and clears up while you wait.',
  keys: [['Drag', 'Turn the relief'], ['Right-drag or Shift-drag', 'Move it'], ['Scroll', 'Closer or further away'], ['Click', 'Make this spot sharp'], ['B', 'Photo or brush'], ['[ and ]', 'Smaller or larger brush'], ['Alt while painting', 'Raise and Lower swap']],
  actions: { open: () => $('file').click(), random: () => surprise(), reset: () => { focus = null; byPaper = false; if (edits) { edits.clear(); mixer.clear(); } if (pic) { reread(); goodLight(); quiet(() => kit.set('wall', colorsOf(pic.rgba).wall)); drawDepth(); carve(); } }, shelf: window.SnickerShelf ? () => shelfBtn.click() : null },
  state: { get: () => ({ t: token, e: edits ? edits.id : 0, m: mixer ? mixer.id : 0, f: focus }), set: s => { if (!s || s.t !== token || !edits) return; focus = s.f || null; const dug = edits.go(s.e), put = mixer.go(s.m || 0); if (dug || put) drawDepth(); if (dug) carve(); else if (put) parts(); touched(); } },
  export: { maxSize: small ? 2400 : 6000, aspect: () => { const [w, h] = dims(4000); return w / h; }, render },
  onChange(id, v) {
    if (id === 'finish' && !hush) { const F = FINISHES[v], o = { tint: F.tint, shine: F.shine, deep: F.deep || 0 }, n = +kit.get('layers'); if (F.layers && n < 2) { o.layers = F.layers; byPaper = true; } else if (!F.layers && byPaper) { o.layers = 0; byPaper = false; } quiet(() => kit.setAll(o, { nocommit: true })); if ('layers' in o) carve(120); }
    if (id === 'finish2' && !hush && v !== 'none') { const F = FINISHES[v]; quiet(() => kit.setAll({ tint2: F.tint, shine2: F.shine }, { nocommit: true })); autoSplit(); }
    if (id === 'finish' || id === 'finish2') { mixBar(); if (id === 'finish2' && !hush) { parts(); drawDepth(); } } if (id === 'split' && !hush) { parts(); drawDepth(); } if (id === 'layers' && !hush) byPaper = false; if (id === 'dragLight') $('cv').classList.toggle('light', v); if (id === 'bshow') drawDepth(); if (hush || !pic) return;
    if (id === 'from') { note = null; chooseSource(v); } else if (DEPTHS.has(id)) { clearTimeout(readT); readT = setTimeout(read, 30); } else if (SOLID.has(id)) { clearTimeout(solidT); solidT = setTimeout(() => carve(120), 0); } else if (id === 'shape' || id === 'size') { if (id === 'size') less = 1; if (!saving) fit(); }
    if (LOOK.includes(id) && !saving) { if (CAMERA.has(id) || !photo || !photo.ready || ['angle', 'height', 'angle2'].includes(id)) { live = performance.now(); quickDue = true; } plain = true; clearTimeout(lookT); lookT = setTimeout(() => { if (photo && photo.G && !saving) { photo.set(look()); quickDue = true; if (photo.metered && photo.n) { photo.show(); plain = false; } last = -1; } }, 0); }
  }
}); let solidT = 0, lookT = 0;
kit.addTop(stopBtn);
if (window.SnickerShelf) window.SnickerShelf.mount({ app: 'Deptharama', button: shelfBtn, onImage: f => openPicture(f, 'From the shelf'), getImage: async () => { if (!photo || !shown) throw new Error('There is no photo yet'); if (photo.metered && photo.n) photo.show(); const c = $('cv'), o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); return o; } });
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range') return; if (e.key === 'b' || e.key === 'B') setMode(mode !== 'photo' ? 'photo' : 'depth'); if (e.key === '[' || e.key === ']') kit.set('bsize', clamp(kit.get('bsize') * (e.key === ']' ? 1.2 : 1 / 1.2), .01, .5)); });
let sizeT = 0; new ResizeObserver(() => { placePaper(); clearTimeout(sizeT); sizeT = setTimeout(() => { if (kit.get('shape') === 'window' && photo && photo.G && !saving) fit(); }, 200); }).observe(stage);
window.deptharama = { kit, openPicture, example, render, setMode, setTool, surprise, get photo() { return photo; }, get edits() { return edits; }, get mixer() { return mixer; }, setPart, get shown() { return shown; }, get mode() { return mode; }, get hints() { return hints; } };
run(); if (!/[?&]shelf=/.test(location.search)) example(0);
