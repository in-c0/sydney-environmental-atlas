// Wiring: one state, one shell, two worlds (the home and the city). Input, saving, sharing, searching and playback live here.
import { MODES, SLUGS, createProject, cleanProject, encodeShare, decodeShare, shareSlug, serialise, createStore, lighting, takeAt, totalSecs, freshId, toolDef, sideOf, homeCamera, openingView, aboveCamera, inArea, metres, dist3, contour, uprightFov } from './core.mjs';
import { CATALOGUE, MAX_ITEMS, rectOf, rectInRoom, snap, clearances, clashes } from '../walk/plan-core.js';
import { createShell, h } from './shell.mjs';
import { createPanels } from './panels.mjs';
import { createHomeWorld } from './home-world.mjs';
import { createStills } from './stills.mjs';
import { createMapWorld } from './map-world.mjs';

const $ = id => document.getElementById(id), app = $('app'), city = $('city'), marks = $('marks');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches, GLIDE = 560, ms = v => reduced() ? 0 : v;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wide = () => innerWidth >= 1000 && innerHeight >= 480;
const read = k => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const KEY = 'showhaus.canvas.', kept = new Map(); // kept: homes left during this visit, with their unsaved changes and undo steps
let canvas = $('home');

const ui = { extra: null, panel: null, side: 'left', manip: false, playing: false, names: read(KEY + 'names') === '1', hint: false, baked: true, sun: null, draft: null, drawing: false, draftArea: [], zones: null,
  find: { busy: false, error: null, query: null, results: null, searched: 0 }, fact: { busy: false, error: null, data: null }, suburbs: [], formError: null, file: null, saved: 0, seek: 0, link: '', canShare: !!navigator.share,
  canRecord: typeof MediaRecorder !== 'undefined' && !!canvas.captureStream, canUndo: null, canRedo: null, dirty: false, stills: read(KEY + 'stills') !== '0', still: false, hasStills: false };
let store, shell, home = null, city3 = null, cityState = 'idle', homeState = 'loading', homeError = null, progress = 0, savedDoc = null, baseDoc = null, panelFocus = null, lookTo = '';
const S = () => store.get(), isMap = () => MODES[S().mode].world === 'map', selected = () => S().doc.items.find(i => i.id === S().selected) || null;
const say = t => { $('say').textContent = ''; requestAnimationFrame(() => { $('say').textContent = t; }); };

// ---------------------------------------------------------------- drawing state onto the screen
function refresh(force) {
  const s = S(), p = ui.extra || s.panels[s.mode]; ui.panel = p; ui.side = ui.extra ? (ui.extra === 'evidence' ? 'left' : 'right') : sideOf(s.mode, p) || 'right';
  ui.canUndo = ui.drawing ? (ui.draftArea.length ? 'last corner' : null) : store.canUndo(); ui.canRedo = ui.drawing ? null : store.canRedo(); ui.dirty = s.doc !== savedDoc;
  if (ui.extra === 'share') ui.link = `${location.origin}${location.pathname}?home=${s.sceneId}#s=${encodeShare(s)}`;
  if (p && !wide()) creditsShut();
  syncStill(); shell.render(s, ui, force); shell.gizmo(s, selected()); canvas.dataset.tool = s.tools[s.mode];
}
// On a small screen the map credits fold to their button while a panel is open. Opening them closes the panel.
const creditsShut = () => { const c = city.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show'); if (c) { c.classList.remove('maplibregl-compact-show'); c.removeAttribute('open'); } };
city.addEventListener('click', e => { if (e.target.closest('.maplibregl-ctrl-attrib-button') && ui.panel && !wide()) { ui.extra = null; setPanel(null); } }, true);
let wantShow = false;
// A photograph of the room view, once nothing moves. Any movement or change brings the 3D home back first.
const stills = createStills({ after: canvas, base: './stills/', reduced, onChange: v => { ui.still = v; if (!inRefresh) refresh(); } }); let inRefresh = false;
function syncStill() { if (!store) return; inRefresh = true; stills.sync(S(), { w: innerWidth, h: innerHeight, fov: home?.pose?.fov || 64, still: !!home && homeState === 'ready' && ui.stills && ui.baked && !home.moving && !ui.playing && !ui.manip && !held.size, pose: home?.pose }); inRefresh = false; ui.hasStills = stills.any(innerWidth, innerHeight); ui.how = stills.how; }
function light() { // which lighting, and whether the ceiling is open
  if (!home) return; const s = S(), high = home.pose && home.pose.p.y > 2.4, above = s.cam.kind === 'above' || (home.moving && high); wantShow = home.moving && high;
  home.show(lighting(ui.playing ? { ...s, cam: { ...s.cam, kind: 'walk' } } : above ? { ...s, cam: { ...s.cam, kind: 'above' } } : s), above && !ui.playing);
}
function syncHome() { if (!home) return; const s = S(), it = selected(); ui.sun = home.setDoc(s.doc); home.setSelected(ui.playing ? null : it, it && clashes(s.doc.items).has(it.id)); light(); }
function syncMap() {
  if (!city3) return; const s = S(), a = ui.drawing ? ui.draftArea : s.doc.area, d = s.mode === 'discover';
  const res = (ui.find.results || []).filter(r => r.lng != null && (s.doc.area.length < 3 || ui.drawing || inArea(s.doc.area, [r.lng, r.lat])));
  city3.set('listings', res.map(r => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lng, r.lat] }, properties: { id: r.id, on: r.id === s.listing } })));
  city3.visible('listings', d && s.layers.listings); city3.visible('b3d', s.layers.buildings); for (const l of ['schools-fill', 'schools-line']) city3.visible(l, s.layers.schools); for (const l of ['area-fill', 'area-line', 'area-pt']) city3.visible(l, d);
  city3.set('area', a.length >= 3 && !ui.drawing ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...a, a[0]]] } }] : [...a.map(c => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } })), ...(a.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: a } }] : [])]);
  city3.set('place', s.place ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: s.place.at } }] : []);
}
function cover() {
  const again = fn => h('button', { type: 'button', class: 'btn pri', onclick: fn }, 'Try again'); let c = null;
  if (isMap()) c = cityState === 'loading' ? { title: 'Loading the map' } : cityState === 'error' ? { title: 'The map did not load', text: navigator.onLine ? 'The map service did not answer. The home still works.' : 'You are offline. The home still works.', actions: [again(openCity), h('button', { type: 'button', class: 'btn', onclick: () => act.mode('explore') }, 'Back to the home')] } : null;
  else c = homeState === 'loading' ? { title: 'Loading the home', progress } : homeState === 'nogl' ? { title: 'This browser cannot draw 3D', text: 'Turn on hardware acceleration, or open this page in another browser. Discover and Neighbourhood need 3D as well.', actions: [again(() => location.reload())] } : homeState === 'error' ? { title: 'The home did not load', text: navigator.onLine ? homeError : 'You are offline.', actions: [again(() => openHome(wantSlug, wantLink).then(() => enterWorld())), home && store && wantSlug !== S().sceneId && h('button', { type: 'button', class: 'btn', onclick: act.stayHome }, 'Back to the last home')].filter(Boolean) } : null;
  shell.cover(c);
}
const NS = 'http://www.w3.org/2000/svg';
function drawMarks() {
  const out = [], s = store && S(); if (!s || ui.playing) { marks.replaceChildren(); return; }
  const el = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; out.push(e); };
  const line = (a, b, t, dash) => { const q = home.project(a, b); if (!q) return; const [[x1, y1], [x2, y2]] = q, p = { x1, y1, x2, y2 }; el('line', { ...p, class: 'mk-h' }); el('line', { ...p, class: 'mk' + (dash ? ' mk-d' : '') });
    if (t) { const x = (x1 + x2) / 2, y = (y1 + y2) / 2, w = t.length * 7.4 + 14; el('rect', { x: x - w / 2, y: y - 11, width: w, height: 22, rx: 5, class: 'mk-b' }); el('text', { x, y, class: 'mk-t' }, t); } };
  const cross = (x, y) => { for (const c of ['mk-h', 'mk']) el('path', { d: `M${x - 9} ${y}h18M${x} ${y - 9}v18`, class: c, fill: 'none' }); };
  if (!isMap() && home) {
    if (s.mode === 'explore') { for (const m of s.doc.measures) line(m.a, m.b, metres(dist3(m.a, m.b)), m.est);
      if (ui.draft) { const q = home.project(ui.draft.p, ui.draft.p); if (q) { el('circle', { cx: q[0][0], cy: q[0][1], r: 6, class: 'mk-h', fill: 'none' }); el('circle', { cx: q[0][0], cy: q[0][1], r: 6, class: 'mk', fill: 'none' }); } } }
    const it = selected();
    if (it) { const bad = clashes(s.doc.items).has(it.id) ? ' bad' : '', full = ui.manip, L = full ? home.outline(it) : contour(home.outline(it)), q = full ? '' : ' rest'; // at rest only the outer contour, so no line crosses the piece
      for (const c of ['mk-sh' + q, 'mk-s' + bad + q]) for (const [[x1, y1], [x2, y2]] of L) el('line', { x1, y1, x2, y2, class: c }); }
    if (it && s.mode === 'furnish' && (ui.manip || ui.panel === 'dimensions')) { const c = clearances(s.plan, s.doc.items, it), r = rectOf(it), z = Math.min(it.h || 0.1, 1.1), // at the top of the piece, so a gap behind it is not hidden by it
      mx = (r[0] + r[2]) / 2, my = (r[1] + r[3]) / 2;
      if (c.w > 0.02) line([r[0], my, z], [r[0] - c.w, my, z], metres(c.w)); if (c.e > 0.02) line([r[2], my, z], [r[2] + c.e, my, z], metres(c.e)); if (c.s > 0.02) line([mx, r[1], z], [mx, r[1] - c.s, z], metres(c.s)); if (c.n > 0.02) line([mx, r[3], z], [mx, r[3] + c.n, z], metres(c.n)); }
    if (keyed && s.tools[s.mode] === 'measure' && document.activeElement === canvas) cross(innerWidth / 2, innerHeight / 2);
  } else if (keyed && city.contains(document.activeElement)) cross(innerWidth / 2, innerHeight / 2);
  marks.replaceChildren(...out);
}
let keyed = false; addEventListener('keydown', () => { keyed = true; }, true); addEventListener('pointerdown', () => { keyed = false; }, true); addEventListener('focusin', () => drawMarks());

// ---------------------------------------------------------------- the two worlds
let wantSlug, wantLink = null, turn = 0, drawn = false, lost = false;
async function openHome(slug, fromLink) {
  const mine = ++turn, was = homeState, stay = store && S().sceneId === slug; wantSlug = slug; wantLink = fromLink || null; homeState = 'loading'; progress = 0; if (store) cover(); else shellless('Loading the home');
  let plan; try { plan = await fetch(`../arrange/plans/${slug}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }); plan.slug ||= slug; } catch { if (mine === turn) { homeState = 'error'; homeError = 'The floor plan did not arrive.'; if (store) cover(); else shellless('The home did not load', navigator.onLine ? 'The floor plan did not arrive.' : 'You are offline.', () => openHome(slug, fromLink)); } return; }
  if (mine !== turn) return;
  const mem = kept.get(slug), disk = read(KEY + slug); let mineSaved = null; if (disk) try { mineSaved = cleanProject(JSON.parse(disk), plan); } catch { /* unreadable file: start fresh */ }
  const linked = fromLink ? decodeShare(fromLink, plan) : null, own = stay ? null : mem?.state, next = own || linked || mineSaved || createProject(slug, plan);
  wantLink = null; // used once: a later Try again must not put it back over newer work
  const quick = stay && home && fromLink && was === 'ready'; // the same home, already drawn: a link only moves things in it
  if (!stay || linked) { // a new home or another view of this one: nothing read for the last one may be shown under it
    findCtl?.abort(); factCtl?.abort(); findCtl = factCtl = null; ui.find = { busy: false, error: null, query: null, results: null, searched: 0 }; ui.fact = { busy: false, error: null, data: null }; ui.zones = null; ui.draft = null; ui.seek = 0; lightWas = null;
  }
  if (!stay) {
    if (store) { drop(); stop(); cancelDraft(); kept.set(S().sceneId, { state: S(), savedDoc, baseDoc, saved: ui.saved, history: store.history() }); } // taken now, not when the switch was asked for, so an edit made while it loaded is kept
    ui.saved = own ? mem.saved : mineSaved?.version || 0;
    if (!store) { store = createStore(next); start(); } else store.replace(next, own && mem.history);
    savedDoc = own ? mem.savedDoc : linked ? null : next.doc; baseDoc = own ? mem.baseDoc : next.doc; kept.delete(slug);
  }
  if (linked && (stay || own)) openLink(linked);
  if (!stay || linked) showCity();
  if (quick) { homeState = 'ready'; home.setCamera(S().cam, 0); }
  app.removeAttribute('data-boot'); write(KEY + 'last', slug); refresh(true); cover();
  if (fromLink && !linked) shell.toast('That link could not be read, so this is the home as it was.', 5000);
  else if (linked) shell.toast(mineSaved ? 'Opened from a link. Your own saved version stays until you press Save view.' : 'Opened from a link. Press Save view to keep it.', 5000);
  if (quick) { syncHome(); return; }
  stills.load(slug).then(() => { if (mine === turn) refresh(); }); if (home) { home.dispose(); home = null; } if (drawn) freshCanvas(); drawn = true; lost = false; // never two homes on one canvas, even when one is still loading
  let made; try { made = await createHomeWorld({ canvas: $('home'), plan, base: `../walk/data/${slug}/`, onProgress: p => { if (mine === turn) { progress = p; cover(); } } }); }
  catch (e) { if (mine === turn) { homeState = /webgl/i.test(e.message) ? 'nogl' : 'error'; homeError = 'The 3D code did not arrive.'; cover(); } return; }
  if (mine !== turn) { made.dispose(); return; } home = made;
  home.resize(innerWidth, innerHeight); home.setDoc(S().doc); home.setCamera(S().cam, 0); home.show('live', S().cam.kind === 'above'); home.onSwap = holdPicture; home.onDraw = () => { if (wantShow) light(); const was = ui.still; syncStill(); if (was !== ui.still) refresh(); drawMarks(); };
  try { await home.loadBaked(); ui.baked = true; } catch { ui.baked = false; }
  if (mine !== turn) return; homeState = 'ready'; syncHome(); home.setActive(!isMap()); cover(); refresh(true); hint();
  if (!ui.baked) shell.toast('The stored light did not load. You are seeing live light.', 5000);
}
// Keep the last picture over the canvas and fade it, so stored and live light dissolve into each other instead of jumping.
function holdPicture() { if (reduced() || isMap() || homeState !== 'ready') return; home.draw(); const src = $('home'), c = h('canvas', { class: 'held', width: src.width, height: src.height, 'aria-hidden': 'true' }); c.getContext('2d').drawImage(src, 0, 0); document.querySelectorAll('.held').forEach(x => x.remove()); src.after(c); c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'cubic-bezier(.22,.8,.36,1)' }).onfinish = () => c.remove(); }
function shellless(title, text, retry) { const c = $('cover'); c.classList.add('on'); c.replaceChildren(h('div', null, h('h2', null, title), text && h('p', { class: 'note' }, text), retry && h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn pri', onclick: retry }, 'Try again')))); }
// A disposed or lost WebGL context cannot be used again, so each home draws on a new canvas.
function freshCanvas() { const had = document.activeElement === canvas, c = canvas.cloneNode(false); canvas.replaceWith(c); canvas = c; bindHome(); if (had) c.focus({ preventScroll: true }); }
// A link to the home that is already open arrives as one change, so Undo brings back what was there.
function openLink(l) { const { doc, plan, version, projectId, sceneId, schema, ...view } = l; store.commit('opening the link', doc); store.set(view, 'ui'); }
const unsaved = () => (S().doc !== savedDoc && S().doc !== baseDoc) || [...kept.values()].some(k => k.state.doc !== k.savedDoc && k.state.doc !== k.baseDoc);

let cityJob = null;
function openCity() {
  if (city3) return Promise.resolve(); if (cityJob) return cityJob; const offline = !navigator.onLine; let again = false; cityState = 'loading'; city.hidden = false; cover();
  return cityJob = createMapWorld({ container: city, view: S().map, reduced, on: { tap: tapMap, move: v => { if (city3 && isMap()) store.set({ map: v }, 'map'); }, settle() {} } })
    .then(m => { city3 = m; cityState = 'ready'; m.jump(S().map); syncMap(); drawZones(); const fold = () => { if (ui.panel && !wide()) creditsShut(); }; fold(); m.map.once('idle', fold); }).catch(() => { cityState = 'error'; city.replaceChildren(); again = offline && navigator.onLine; }).finally(() => { cityJob = null; if (again) return openCity(); // the connection came back while we were failing
      cover(); city.classList.toggle('off', !isMap()); });
}
// Puts an open map where the project says it is, with this project's marks and records.
function showCity() { if (city3) { city3.jump(S().map); syncMap(); drawZones(); } if (isMap()) enterWorld(); }
let veilT = 0, inMap = null;
function enterWorld() {
  const map = isMap(), swap = inMap !== null && inMap !== map; inMap = map; clearTimeout(veilT);
  // Through a plain smoked surface, never one world drawn over the other
  if (swap && !reduced()) { $('veil').getAnimations().forEach(a => a.cancel()); $('veil').animate([{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 1, offset: 0.52 }, { opacity: 0 }], { duration: 200, easing: 'linear' }); city.classList.toggle('off', map); veilT = setTimeout(() => city.classList.toggle('off', !isMap()), 97); } else city.classList.toggle('off', !map);
  canvas.inert = map; city.inert = !map; home?.setActive(!map); cover(); drawMarks();
  if (map) { openCity(); city3?.resize(); syncMap(); if (S().mode === 'discover' && !ui.find.results && !ui.find.busy) act.search(S().query, true); if (S().mode === 'neighbourhood') { loadSuburbs(); if (S().place && !ui.fact.data && !ui.fact.busy) act.place(S().place.at, S().place.name, true); } } else if (home) syncHome();
}

// ---------------------------------------------------------------- records
let findCtl = null, factCtl = null, lookup = null, zonesFile = null;
const getJSON = async (url, ctl, wait = 20000) => { const t = setTimeout(() => ctl.abort('slow'), wait); try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } };
const loadSuburbs = () => lookup ??= fetch('../data/place-lookup.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => { const in_ = j.suburbs.filter(x => x[2] > -34.9 && x[2] < -32.6 && x[3] > 149.6 && x[3] < 152.6); ui.suburbs = in_.map(x => `${x[0]} ${x[1]}`); refresh(true); return in_; }).catch(() => { lookup = null; return null; });
async function drawZones() {
  const s = S(); if (!s.layers.schools || !city3) return; if (!s.place) { city3.set('schools', []); ui.zones = null; return; }
  try { zonesFile ??= fetch('../data/schools-syd.json').then(r => { if (!r.ok) throw 0; return r.json(); }); const z = await zonesFile, [x, y] = S().place.at;
    const hit = z.zones.filter(o => x >= o.bb[0] && y >= o.bb[1] && x <= o.bb[2] && y <= o.bb[3] && o.p.some(poly => inArea(poly[0], [x, y]) && !poly.slice(1).some(hole => inArea(hole, [x, y]))));
    ui.zones = hit.length ? hit.map(o => o.name).join(', ') : 'No zone covers the chosen place'; city3.set('schools', hit.map(o => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: o.p } })));
  } catch { zonesFile = null; ui.zones = 'School zones did not load'; } refresh(true);
}

// On a touch screen nothing shows a tool's name by hovering, so the names show for four seconds the first time each mode is opened.
let hintT = 0; function hint() { const m = S().mode, k = KEY + 'seen', seen = (read(k) || '').split(','); if (!matchMedia('(hover: none)').matches || seen.includes(m)) return; write(k, [...seen, m].filter(Boolean).join()); ui.hint = true; refresh(); clearTimeout(hintT); hintT = setTimeout(() => { ui.hint = false; refresh(); }, 4000); }
addEventListener('pointerdown', e => { if (ui.hint && e.target.closest?.('#home, #city')) { clearTimeout(hintT); ui.hint = false; refresh(); } }, true);

// ---------------------------------------------------------------- what a person can do
const setPanel = (id, kbd) => { const s = S(); ui.extra = null; ui.formError = null; store.set({ panels: { ...s.panels, [s.mode]: id } }, 'ui'); if (id && kbd) shell.focusPanel(); };
const edit = (label, doc, before) => { const ok = store.commit(label, doc, before); return ok; };
const patchItem = (it, p) => S().doc.items.map(i => i.id === it.id ? { ...i, ...p } : i);
const setCam = (kind, p, t = 0, calm) => { const s = S(), cam = { ...s.cam, kind, [kind]: { ...s.cam[kind], ...p } }, swap = kind !== s.cam.kind; store.set({ cam }, 'cam'); home?.setCamera(cam, ms(t && far(s.cam, cam))); if (swap) { light(); refresh(!calm); } };
// 400 to 900 ms, longer for a longer move; 800 ms between the room and the view from above
const far = (a, b) => { if (a.kind !== b.kind) return 800; if (b.kind === 'above') return GLIDE; const d = Math.hypot(a.walk.x - b.walk.x, a.walk.y - b.walk.y), r = Math.abs(Math.atan2(Math.sin(a.walk.yaw - b.walk.yaw), Math.cos(a.walk.yaw - b.walk.yaw))); return clamp(320 + d * 70 + r * 90, 400, 900); };
const here = () => { const s = S(), c = s.cam.walk; if (s.cam.kind === 'above') return [s.cam.above.x, s.cam.above.y]; return [c.x - Math.sin(c.yaw) * 2.2, c.y + Math.cos(c.yaw) * 2.2]; };
const movable = () => { const i = selected(); return i && !i.fixed && S().mode === 'furnish' ? i : null; };
const focusScene = () => { if (!isMap()) return $('home').focus({ preventScroll: true }); const c = city3?.map.getCanvas(); c ? c.focus({ preventScroll: true }) : shell.focusMode(); };
// A key or button that changes the project while a piece is still being dragged puts the piece back first.
const drop = () => { if (g?.kind === 'move') { endMove(false); g = null; } };
const act = {
  say: t => shell.toast(t),
  mode(m) { if (m === S().mode) return; drop(); stop(); shell.toast('', 0); cancelDraft(); ui.extra = null; ui.formError = null; const on = document.activeElement, scene = keyed && (on === $('home') || city.contains(on)); store.set({ mode: m }, 'ui'); enterWorld(); if (scene) focusScene(); say(`${MODES[m].label} mode`); hint(); },
  open(id) { if (!['panel', 'both'].includes(toolDef(S().mode, id)?.[2])) return; setPanel(id); shell.focusPanel(); },
  stills(v) { ui.stills = v; write(KEY + 'stills', v ? '1' : '0'); refresh(true); },
  // home
  room(v) { setCam('walk', homeCamera(v), GLIDE); say(v.name); },
  view(k) { if (k !== S().cam.kind) setCam(k, {}, GLIDE); },
  fov: v => setCam('walk', { fov: v }), dist: v => setCam('above', { dist: v }),
  resetView() { const s = S(); s.cam.kind === 'walk' ? setCam('walk', homeCamera(openingView(s.plan)), GLIDE) : setCam('above', aboveCamera(s.plan), GLIDE); refresh(true); },
  light: p => edit('light', { light: { ...S().doc.light, ...p } }, lightFrom()),
  lightLive(p) { lightWas ??= S().doc; store.preview({ light: { ...S().doc.light, kind: 'live', ...p } }); },
  dropMeasure: id => edit('remove line', { measures: S().doc.measures.filter(m => m.id !== id) }),
  // furniture
  select(id, quiet) { const s = S(); if (id === s.selected) return; const p = { selected: id }; if (!id && !toolDef(s.mode, s.panels[s.mode])) p.panels = { ...s.panels, [s.mode]: null };
    if (id && s.mode === 'furnish' && !s.panels.furnish && !ui.extra && wide()) p.panels = { ...s.panels, furnish: 'properties' }; store.set(p, 'ui'); const i = selected(); if (!quiet) say(i ? `${i.label} selected` : 'Nothing selected'); },
  add(p, own) {
    const s = S(); if (s.doc.items.length >= MAX_ITEMS) return shell.toast(`This home already has ${MAX_ITEMS} pieces, the most it can hold.`);
    const it = { id: freshId(s.doc.items, 'u'), t: p.t, x: 0, y: 0, r: 0, w: p.w, d: p.d, h: p.h, label: p.label, fixed: false, ...(own ? { own: true } : {}) }, [cx, cy] = here(), walkView = s.cam.kind === 'walk' && home && !isMap(); let spot = null, squeeze = null, seen = false, hidden = null;
    for (let r = 0; r < 14 && !spot; r += 0.25) for (let a = 0; a < (r ? 6.28 : 0.1) && !spot; a += 0.4) for (const turn of [0, 90]) { const c = { ...it, r: turn, x: +(cx + Math.cos(a) * r).toFixed(3), y: +(cy + Math.sin(a) * r).toFixed(3) }; if (!rectInRoom(s.plan, rectOf(c, false))) continue; squeeze ??= c; if (clashes([...s.doc.items, c]).has(c.id)) continue; if (walkView && !(home.sees(c.x, c.y, c.h * 0.7) && home.sees(c.x, c.y, 0.02))) { hidden ??= c; continue; } spot = c; seen = true; break; }
    const put = spot || hidden || squeeze; if (!put) return shell.toast(`${p.label} is too big for this home.`);
    edit(`add ${p.label.toLowerCase()}`, { items: [...s.doc.items, put] }); store.set({ selected: put.id }, 'ui'); if (!seen && walkView) setCam('above', {}, GLIDE); shell.toast(spot || hidden ? `${p.label} added. Drag it to move it.` : `${p.label} added, but it overlaps something.`); return true;
  },
  own(f) { const v = k => parseFloat(f.elements[k].value), w = v('w'), d = v('d'), hh = v('h'), bad = [['Width', w, 10, 600], ['Depth', d, 10, 600], ['Height', hh, 1, 300]].find(([, x, a, b]) => !(x >= a && x <= b));
    if (bad) { ui.formError = `${bad[0]} must be between ${bad[2]} and ${bad[3]} cm.`; const keep = Object.fromEntries(['name', 'w', 'd', 'h'].map(k => [k, f.elements[k].value])); refresh(true); for (const k in keep) { const i = document.querySelector(`#panel [name=${k}]`); if (i) i.value = keep[k]; } document.querySelector(`#panel [name=${bad[0][0].toLowerCase()}]`)?.focus(); return; }
    ui.formError = null; act.add({ t: 'box', w: w / 100, d: d / 100, h: hh / 100, label: f.elements.name.value.replace(/[<>]/g, '').trim().slice(0, 30) || 'My piece' }, true) && document.querySelectorAll('#panel form input').forEach(i => { i.value = ''; }); },
  nudge(dx, dy) { drop(); const i = movable(); if (!i) return; const step = 0.05, s = S(), yaw = s.cam[s.cam.kind].yaw, q = Math.round(yaw / (Math.PI / 2)) * Math.PI / 2, x = Math.round(dx * Math.cos(q) - dy * Math.sin(q)), y = Math.round(dx * Math.sin(q) + dy * Math.cos(q)), c = { ...i, x: +(i.x + x * step).toFixed(3), y: +(i.y + y * step).toFixed(3) };
    if (!rectInRoom(s.plan, rectOf(c, false))) { say('A wall is in the way'); return shell.toast('A wall is in the way.', 1600); } edit(`move ${i.label.toLowerCase()}`, { items: patchItem(i, { x: c.x, y: c.y }) });
    const n = clearances(s.plan, S().doc.items, selected()), k = x > 0 ? ['e', 'east'] : x < 0 ? ['w', 'west'] : y > 0 ? ['n', 'north'] : ['s', 'south']; say(`Moved ${k[1]}. ${n[k[0]] == null ? 'Open' : metres(n[k[0]])} clear${clashes(S().doc.items).has(i.id) ? '. Overlaps another piece' : ''}`); },
  turn() { drop(); const i = movable(); if (!i) return; const s = S(); let c = { ...i, r: (i.r + 90) % 360 }; if (!rectInRoom(s.plan, rectOf(c, false))) { let ok = null; for (let r = 0.1; r <= 1.2 && !ok; r += 0.1) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = { ...c, x: +(i.x + a * r).toFixed(3), y: +(i.y + b * r).toFixed(3) }; if (rectInRoom(s.plan, rectOf(t, false))) { ok = t; break; } } if (!ok) return shell.toast('There is no room to turn it here.'); c = ok; }
    edit(`turn ${i.label.toLowerCase()}`, { items: patchItem(i, { r: c.r, x: c.x, y: c.y }) }); say(`Turned to ${c.r} degrees`); },
  remove() { drop(); const i = movable(); if (!i) return; edit(`remove ${i.label.toLowerCase()}`, { items: S().doc.items.filter(x => x.id !== i.id) }); act.select(null, true); shell.toast(`${i.label} removed. Undo brings it back.`); },
  colour: c => { const i = movable(); if (i) edit('colour', { items: patchItem(i, { color: c }) }); }, floor: f => edit('floor', { floor: f }),
  resize(f) { const i = movable(); if (!i) return; const [w, d, hh] = ['w', 'd', 'h'].map(k => Math.round(parseFloat(f.elements[k].value) * 100) / 100), bad = ![w, d].every(x => x >= 0.1 && x <= 6) ? 'Width and depth must be between 0.10 and 6.00 m.' : !(hh >= 0.01 && hh <= 3) ? 'Height must be 3.00 m or less.' : !rectInRoom(S().plan, rectOf({ ...i, w, d }, false)) ? 'That size runs into a wall where it stands now.' : null; ui.formError = bad; if (bad) { for (const i of f.querySelectorAll('input')) i.setAttribute('value', ''); return refresh(true); }
    edit(`resize ${i.label.toLowerCase()}`, { items: patchItem(i, { w, d, h: hh }) }); },
  // shots
  addShot() { const s = S(); if (s.cam.kind !== 'walk') { act.view('walk'); return shell.toast('Shots are filmed from inside. Frame the view, then add it.'); } const L = s.doc.shots; if (L.length >= 24) return shell.toast('A take can hold 24 shots.'); const id = freshId(L, 's'), no = L.reduce((n, x) => Math.max(n, +(/^Shot (\d+)$/.exec(x.name)?.[1] || 0)), 0) + 1, w = s.cam.walk;
    edit('add shot', { shots: [...L, { id, name: `Shot ${no}`, pose: { x: +w.x.toFixed(3), y: +w.y.toFixed(3), yaw: +w.yaw.toFixed(4), pitch: +w.pitch.toFixed(4), fov: w.fov }, move: 'push', secs: 4 }] }); store.set({ shot: id }, 'ui'); say(`Shot ${no} added`); },
  goShot(id) { const x = S().doc.shots.find(v => v.id === id); store.set({ shot: id }, 'ui'); setCam('walk', x.pose, GLIDE); },
  shot(p) { const s = S(); edit('change shot', { shots: s.doc.shots.map(x => x.id === s.shot ? { ...x, ...p } : x) }); },
  retake() { if (S().cam.kind !== 'walk') { act.view('walk'); return shell.toast('Shots are filmed from inside. Frame the view, then use it.'); } const { x, y, yaw, pitch, fov } = S().cam.walk; act.shot({ pose: { x, y, yaw, pitch, fov } }); shell.toast('The shot now uses this view.'); },
  moveShot(d) { const L = [...S().doc.shots], i = L.findIndex(x => x.id === S().shot); [L[i], L[i + d]] = [L[i + d], L[i]]; edit('reorder shots', { shots: L }); },
  dropShot() { const s = S(), L = s.doc.shots, i = L.findIndex(x => x.id === s.shot), next = L[i + 1] || L[i - 1]; edit('remove shot', { shots: L.filter(x => x.id !== s.shot) }); store.set({ shot: next?.id || null }, 'ui'); },
  scrub(t) { ui.seek = t; const k = takeAt(S().doc.shots, t); if (k) setCam('walk', k.pose, 0, true); }, play: () => play(false), record: () => ui.canRecord && play(true),
  // city
  layer(k, v) { store.set({ layers: { ...S().layers, [k]: v } }, 'ui'); syncMap(); drawZones(); },
  startArea() { ui.drawing = true; ui.draftArea = []; store.set({ tools: { ...S().tools, discover: 'area' } }, 'ui'); syncMap(); refresh(true); },
  lastCorner() { ui.draftArea = ui.draftArea.slice(0, -1); syncMap(); refresh(true); },
  finishArea() { const a = ui.draftArea; ui.drawing = false; ui.draftArea = []; edit('draw area', { area: a }); store.set({ tools: { ...S().tools, discover: 'map' } }, 'ui'); syncMap(); refresh(true); },
  clearArea: () => edit('clear area', { area: [] }),
  async search(q, quiet) {
    q = String(q || '').trim().slice(0, 200); if (!q) return; findCtl?.abort(); const c = findCtl = new AbortController(); store.set({ query: q }, 'ui'); ui.find = { ...ui.find, busy: true, error: null }; refresh(true);
    try { const j = await getJSON(`/api/find?q=${encodeURIComponent(q)}&limit=48`, c); if (findCtl !== c) return; if (!j.query || !Array.isArray(j.results)) throw new Error('shape'); ui.find = { busy: false, error: null, query: j.query, results: j.results, searched: j.searched }; say(`${j.results.length} homes found`); }
    catch { if (findCtl !== c) return; ui.find = { ...ui.find, busy: false, error: navigator.onLine ? 'The listing search did not answer.' : 'You are offline, so listings cannot be searched.' }; }
    syncMap(); refresh(true); if (!quiet && !ui.find.error) act.fit();
  },
  // Frames what the list shows. One far result in ten is left out at each edge, so the rest stay readable.
  fit() { const s = S(), area = s.doc.area, at = (ui.find.results || []).filter(r => r.lng != null && (area.length < 3 || inArea(area, [r.lng, r.lat]))); if (!city3 || !at.length) return;
    const xs = at.map(r => r.lng).sort((a, b) => a - b), ys = at.map(r => r.lat).sort((a, b) => a - b), k = Math.floor(at.length * 0.1), e = at.length - 1 - k; city3.map.fitBounds([[xs[k], ys[k]], [xs[e], ys[e]]], { padding: pad(), maxZoom: 14.5, pitch: s.map.pitch, bearing: s.map.bearing, duration: ms(GLIDE) }); },
  listing(id, fly) { let r = (ui.find.results || []).find(x => x.id === id); if (!r) return; if (!fly) { const same = ui.find.results.filter(x => x.lng === r.lng && x.lat === r.lat), k = same.findIndex(x => x.id === S().listing); if (same.length > 1) { r = same[(k + 1) % same.length]; id = r.id; shell.toast(`${same.length} homes at this point. Tap again for the next one.`); } } ui.extra = null; store.set({ listing: id, panels: { ...S().panels, discover: 'property' } }, 'ui'); syncMap(); if (fly) { shell.focusPanel(); if (r.lng != null) city3?.to({ center: [r.lng, r.lat], zoom: Math.max(S().map.zoom, 14.5), padding: pad() }); else shell.toast('This listing has no map position.'); } say(r.address); },
  async place(at, name, quiet) {
    factCtl?.abort(); const c = factCtl = new AbortController(); ui.fact = { busy: true, error: null, data: null }; ui.formError = null; store.set({ place: { at, name: name || '' } }, 'ui'); syncMap(); if (S().layers.schools) drawZones(); refresh(true);
    try { const j = await getJSON(`/api/hud/point?ll=${at.join(',')}`, c, 30000); if (factCtl !== c) return; ui.fact = { busy: false, error: null, data: j }; if (!quiet) say(`Records ready for ${j.label || j.suburb || 'this point'}`); }
    catch { if (factCtl !== c) return; ui.fact = { busy: false, data: null, error: navigator.onLine ? 'The public records did not answer.' : 'You are offline, so records cannot be read.' }; } refresh(true);
  },
  async suburb(v) { ui.tried = v; const L = await loadSuburbs(); if (!L) { ui.formError = 'The suburb list did not load. Tap the map instead.'; return refresh(true); } const q = v.trim().toLowerCase(), m = L.find(x => `${x[0]} ${x[1]}`.toLowerCase() === q) || L.find(x => x[0].toLowerCase() === q) || L.find(x => q.length > 2 && x[0].toLowerCase().startsWith(q));
    if (!m) { ui.formError = `No Sydney suburb matches “${v.trim()}”.`; return refresh(true); } const at = [m[3], m[2]]; city3?.to({ center: at, zoom: 14.2, padding: pad() }); act.place(at, m[0]); },
  topic: t => store.set({ topic: t }, 'ui'),
  // project
  names(v) { ui.names = v; write(KEY + 'names', v ? '1' : '0'); refresh(true); },
  undo() { drop(); if (ui.drawing) { if (ui.draftArea.length) { act.lastCorner(); say('Last corner removed'); } return; } if (ui.draft) return cancelDraft(); const l = store.undo(); if (l) { shell.toast(`Undid ${l}.`, 1800); after(); } }, redo() { drop(); if (ui.drawing || ui.draft) return; const l = store.redo(); if (l) { shell.toast(`Redid ${l}.`, 1800); after(); } },
  save() { drop(); const s = S(), disk = (() => { try { return JSON.parse(read(KEY + s.sceneId))?.version || 0; } catch { return 0; } })(); if (disk > ui.saved) { ui.saved = disk; return shell.toast(`Another tab saved version ${disk} of this home. Press Save view again to replace it.`, 6000); } const v = Math.max(s.version, disk) + 1, was = s.version; store.set({ version: v }, 'ui'); if (!write(KEY + s.sceneId, JSON.stringify(serialise(S())))) { store.set({ version: was }, 'ui'); return shell.toast('This browser would not save. Copy a share link to keep this view.', 5000); }
    savedDoc = S().doc; ui.saved = v; if (location.hash) history.replaceState(null, '', location.pathname + location.search); refresh(true); shell.toast(`Saved on this device, version ${v}.`); },
  async copy() { try { await navigator.clipboard.writeText(ui.link); shell.toast('Link copied.'); } catch { document.querySelector('#panel [name=link]')?.select(); shell.toast('Press Copy on your keyboard. The link is selected.'); } },
  send() { navigator.share({ title: 'SHOWHAUS home', url: ui.link }).catch(() => {}); },
  fresh() { const s = S(); edit('start again', createProject(s.sceneId, s.plan).doc); store.set({ selected: null, shot: null }, 'ui'); act.resetView(); shell.toast('Back to the plan. Undo brings your version back.'); },
  // The next home did not arrive and this one is still here.
  stayHome() { if (!home || wantSlug === S().sceneId) return; if (lost) { history.replaceState(null, '', `${location.pathname}?home=${S().sceneId}`); return openHome(S().sceneId); } turn++; wantLink = null; wantSlug = S().sceneId; homeState = 'ready'; history.replaceState(null, '', `${location.pathname}?home=${wantSlug}`); syncHome(); cover(); refresh(true); },
  home(k) { const s = S(); if (k === s.sceneId) { if (homeState === 'error') act.stayHome(); return; } if (homeState === 'loading') return; drop(); stop(); cancelDraft(); history.replaceState(null, '', `${location.pathname}?home=${k}`); ui.extra = null; ui.file = null; openHome(k).then(() => enterWorld()); },
};
let lightWas = null; const lightFrom = () => { const b = lightWas || S().doc; lightWas = null; return b; };
const after = () => { cancelDraft(); syncMap(); if (!isMap()) return; };
const pad = () => wide() && ui.panel ? { top: 80, bottom: 40, left: ui.side === 'left' ? 400 : 80, right: ui.side === 'right' ? 400 : 80 } : { top: 110, bottom: 100, left: 70, right: 70 };
function cancelDraft() { const had = ui.draft || ui.drawing; ui.draft = null; if (ui.drawing) { ui.drawing = false; ui.draftArea = []; store.set({ tools: { ...S().tools, discover: 'map' } }, 'ui'); syncMap(); } if (had) { refresh(true); home?.redraw(); } return had; }

// ---------------------------------------------------------------- playback
let roll = null;
function play(record) {
  const s = S(), L = s.doc.shots; if (!L.length || roll || !home) return; const total = totalSecs(L), back = { cam: s.cam, focus: document.activeElement }; ui.playing = true; let rec = null; const bits = [];
  if (record) { const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)); try { rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 12e6 }); } catch { ui.playing = false; ui.canRecord = false; refresh(true); return shell.toast('This browser cannot record the view.'); } rec.ondataavailable = e => e.data.size && bits.push(e.data); }
  home.setSelected(null); light(); refresh(); shell.focusPlay(); say('Playing'); let t = 0, last = performance.now();
  roll = { raf: 0, end(done) { cancelAnimationFrame(roll.raf); roll = null; ui.playing = false;
    if (rec) { rec.onstop = () => { if (!done) return; const b = new Blob(bits, { type: rec.mimeType }); if (ui.file) URL.revokeObjectURL(ui.file.url); ui.file = { url: URL.createObjectURL(b), bytes: b.size, name: `${S().sceneId}-take.${/mp4/.test(rec.mimeType) ? 'mp4' : 'webm'}` }; store.set({ panels: { ...S().panels, cinema: 'roll' } }, 'ui'); shell.toast('Recorded. Save the file from Roll.'); }; rec.stop(); if (!done) shell.toast('Recording stopped. Nothing was kept.'); }
    home.setCamera(back.cam, 0); syncHome(); refresh(); if (back.focus?.isConnected && back.focus !== document.body) back.focus.focus({ preventScroll: true }); say('Stopped'); } };
  const step = now => { if (!roll) return; t += Math.min(0.1, (now - last) / 1000); last = now; const k = takeAt(L, t); home.setCamera({ kind: 'walk', walk: k.pose }, 0); home.redraw(); shell.time(Math.min(t, total), total); if (k.done) return roll.end(true); roll.raf = requestAnimationFrame(step); };
  rec?.start(500); roll.raf = requestAnimationFrame(step);
}
const stop = () => roll?.end(false);

// ---------------------------------------------------------------- hands on the home
const pts = new Map(); let g = null;
function dropPoint(x, y) {
  const p = home.pick(x, y); if (!p.point) return shell.toast('There is nothing there to measure to. Aim at a wall, the floor or a piece.'); const pt = p.point, est = !!p.item || pt[2] > 0.05;
  if (!ui.draft) { ui.draft = { p: pt, est }; say('First point set'); } else { const s = S(), d = dist3(ui.draft.p, pt); if (d <= 0.02) return shell.toast('That is the same point. Move, then choose the second one.'); { edit('measure', { measures: [...s.doc.measures, { id: freshId(s.doc.measures, 'm'), a: ui.draft.p, b: pt, est: est || ui.draft.est }].slice(-20) }); say(`Measured ${metres(d)}`); } ui.draft = null; } refresh(true); home.redraw();
}
function tapHome(x, y) {
  const s = S(), tool = s.tools[s.mode]; if (tool === 'measure') return dropPoint(x, y); const p = home.pick(x, y); let it = p.item; if (it && CATALOGUE[it.t]?.flat && s.mode !== 'furnish') it = null;
  if (it) return act.select(it.id === s.selected ? null : it.id); if (s.selected) return act.select(null);
  const f = p.floor || (p.item && home.floorAt(x, y)); if (f && tool === 'navigate') { const to = home.nearestStand(...f); if (to) setCam('walk', { x: to[0], y: to[1] }, GLIDE); else say('There is no space to stand there'); }
}
function walk(f, r) { const c = S().cam.walk, x = c.x - Math.sin(c.yaw) * f + Math.cos(c.yaw) * r, y = c.y + Math.cos(c.yaw) * f + Math.sin(c.yaw) * r; const to = home.canStand(x, y) ? [x, y] : home.canStand(x, c.y) ? [x, c.y] : home.canStand(c.x, y) ? [c.x, y] : home.canStand(c.x, c.y) ? null : home.nearestStand(c.x, c.y); if (to) setCam('walk', { x: to[0], y: to[1] }); }
function look(dx, dy, k = 1) { const s = S(), kind = s.cam.kind, c = s.cam[kind], a = kind === 'walk' ? [-0.9, 0.8] : [-1.55, -0.5]; setCam(kind, { yaw: c.yaw + dx * k, pitch: clamp(c.pitch + dy * k, ...a) }); }
function dolly(v) { const s = S(); if (s.cam.kind === 'walk') walk(v, 0); else setCam('above', { dist: clamp(s.cam.above.dist * (1 - v * 0.12), 4, 40) }); }
function manip(v) { if (ui.manip === v) return; ui.manip = v; refresh(); if (!v && panelFocus?.isConnected) panelFocus.focus({ preventScroll: true }); else if (!v && panelFocus) document.querySelector(`#panel [data-k="${CSS.escape(panelFocus.dataset.k || '')}"]`)?.focus({ preventScroll: true }); }
function bindHome() {
  const c = canvas;
  c.addEventListener('pointerdown', e => {
    if (!home || ui.playing || homeState !== 'ready' || e.button) return; panelFocus = $('panel').contains(document.activeElement) ? document.activeElement : null; c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { if (g?.kind === 'move') endMove(false); const [a, b] = [...pts.values()]; g = { kind: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; return; }
    g = { kind: 'press', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, mouse: e.pointerType === 'mouse' };
    if (S().mode === 'furnish') { const p = home.pick(e.clientX, e.clientY), i = p.item; if (i && !i.fixed && (g.mouse || i.id === S().selected)) g.grab = { it: i, z: p.point[2], at: home.floorAt(e.clientX, e.clientY, p.point[2]) }; }
  });
  c.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !g) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (g.kind === 'pinch') { if (pts.size < 2) return; const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); dolly((d - g.d) * 0.012); g.d = d; return; }
    const dx = e.clientX - g.x, dy = e.clientY - g.y; g.x = e.clientX; g.y = e.clientY;
    if (g.kind === 'press') { if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < (g.mouse ? 4 : 9)) return; if (g.grab?.at) { g.kind = 'move'; g.before = S().doc; act.select(g.grab.it.id, true); manip(true); } else { g.kind = 'look'; c.dataset.drag = ''; } }
    if (g.kind === 'look') { const f = S().cam.walk.fov; return look(dx, dy, 0.0042 * f / 64 * (innerWidth > innerHeight ? uprightFov(f, innerWidth, innerHeight) / f : 1)); } // a wide window draws a smaller angle, so the room keeps to the hand
    if (g.kind === 'move') { const p = home.floorAt(e.clientX, e.clientY, g.grab.z); if (!p) return; const s = S(), i = g.grab.it, now = selected(), to = { ...i, x: i.x + p[0] - g.grab.at[0], y: i.y + p[1] - g.grab.at[1] }, ok = q => rectInRoom(s.plan, rectOf(q, false));
      let q = snap(s.plan, to); if (!ok(q)) q = [snap(s.plan, { ...to, y: now.y }), snap(s.plan, { ...to, x: now.x })].find(ok); if (q) store.preview({ items: patchItem(i, { x: q.x, y: q.y }) }); }
  });
  const end = e => { if (!pts.delete(e.pointerId) || !g) return; delete c.dataset.drag; const k = g; if (k.kind === 'pinch') { if (!pts.size) g = null; return; } if (k.kind === 'move') endMove(e.type === 'pointerup'); g = null; if (k.kind === 'press' && e.type === 'pointerup') { tapHome(e.clientX, e.clientY); } };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  c.addEventListener('wheel', e => { e.preventDefault(); if (home && !ui.playing) dolly(clamp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0032), -0.5, 0.5)); }, { passive: false });
  c.addEventListener('webglcontextlost', e => { e.preventDefault(); if (c !== canvas || !home || home.canvas !== c) return; lost = true; drop(); stop(); homeState = 'error'; homeError = 'The graphics card stopped drawing. Your changes are still here.'; cover(); });
}
function endMove(keep) { const s = S(), b = g.before, i = s.doc.items.find(x => x.id === g.grab.it.id) || g.grab.it; edit(`move ${i.label.toLowerCase()}`, keep ? s.doc : b, b); manip(false); if (keep && clashes(S().doc.items).has(i.id)) shell.toast(`${i.label} overlaps another piece.`, 2000); }

function tapMap(ll, id) {
  const sub = document.querySelector('#panel [name=sub]'); if (sub && !ui.drawing) sub.value = sub.getAttribute('value') || ''; // the tap is the answer now, not what was being typed
  if (ui.drawing) { if (ui.draftArea.length < 40) ui.draftArea = [...ui.draftArea, ll]; syncMap(); refresh(true); return say(`Corner ${ui.draftArea.length}`); }
  if (S().mode === 'discover') { if (id && S().layers.listings) act.listing(id); else if (S().listing) { store.set({ listing: null }, 'ui'); syncMap(); } return; }
  const p = S().panels.neighbourhood; if (!p || p === 'ask' || p === 'residents') setPanel('topics'); act.place(ll, '');
}

// ---------------------------------------------------------------- keys
const held = new Set(); let walkRaf = 0, walkT = 0;
function stride(now) { const dt = Math.min(0.05, (now - walkT) / 1000); walkT = now; if (!held.size || isMap() || ui.playing) { walkRaf = 0; return; }
  const f = (held.has('w') ? 1 : 0) - (held.has('s') ? 1 : 0), r = (held.has('d') ? 1 : 0) - (held.has('a') ? 1 : 0), t = (held.has('q') || held.has('ArrowLeft') ? 1 : 0) - (held.has('e') || held.has('ArrowRight') ? 1 : 0), v = (held.has('ArrowUp') ? 1 : 0) - (held.has('ArrowDown') ? 1 : 0), s = S();
  if (f || r) { if (s.cam.kind === 'walk') walk(f * 1.9 * dt, r * 1.9 * dt); else { const c = s.cam.above; setCam('above', { x: clamp(c.x + (Math.cos(c.yaw) * r - Math.sin(c.yaw) * f) * 4 * dt, -5, 60), y: clamp(c.y + (Math.sin(c.yaw) * r + Math.cos(c.yaw) * f) * 4 * dt, -5, 60) }); } } if (t || v) look(t, v, 1.5 * dt); walkRaf = requestAnimationFrame(stride); }
addEventListener('keyup', e => { held.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); if (e.key === 'Meta') held.clear(); if (!held.size) home?.redraw(); }); addEventListener('blur', () => { held.clear(); home?.redraw(); });
addEventListener('keydown', e => {
  if (!store) return; const el = document.activeElement, typing = el?.matches?.('input:not([type=range]), textarea'), k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if ((e.metaKey || e.ctrlKey) && !e.altKey) { if (typing) return; if (k === 'z') { e.preventDefault(); if (ui.playing) return; e.shiftKey ? act.redo() : act.undo(); } else if (k === 'y') { e.preventDefault(); if (!ui.playing) act.redo(); } else if (k === 's') { e.preventDefault(); act.save(); } return; }
  if (e.altKey) return; if (ui.playing) { if (k === 'Escape') { e.preventDefault(); stop(); } return; }
  if (k === 'Escape') { if (g?.kind === 'move') { endMove(false); g = null; return; } if (cancelDraft()) return; if (S().selected && !isMap()) return act.select(null); if (ui.panel && !$('panel').contains(el)) return shell.closePanel(); return; }
  if (typing) return; const scene = el === $('home') || el === document.body || city.contains(el); if (!scene) return;
  if (/^[1-5]$/.test(k)) return act.mode(Object.keys(MODES)[k - 1]);
  if (isMap()) { if (k === 'Enter' && city.contains(el) && city3) { e.preventDefault(); const c = city3.map.getCenter(), q = city3.map.project(c), f = city3.map.queryRenderedFeatures([[q.x - 22, q.y - 22], [q.x + 22, q.y + 22]], { layers: ['listings'] })[0]; tapMap([+c.lng.toFixed(6), +c.lat.toFixed(6)], f?.properties.id || null); } return; }
  if (!home || homeState !== 'ready') return; const it = movable(), arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k];
  if (it && arrow) { e.preventDefault(); return act.nudge(...arrow); } if (it && k === 'r') return act.turn(); if (it && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); return act.remove(); }
  if (k === 'Enter' && el === $('home')) { e.preventDefault(); return tapHome(innerWidth / 2, innerHeight / 2); }
  if ('wasdqe'.includes(k) || arrow) { e.preventDefault(); held.add(k); if (!walkRaf) { walkT = performance.now(); walkRaf = requestAnimationFrame(stride); } }
});

// ---------------------------------------------------------------- start
let spin = 0;
function start() {
  const panelFor = createPanels({ store, ui, act });
  shell = createShell({ panelFor, on: { panelFree: () => refresh(),
    mode: act.mode, play: () => ui.playing ? stop() : play(false), close() { if (ui.extra) { ui.extra = null; refresh(); } else setPanel(null); },
    tool(id, kind, side, kbd) { const s = S(), lit = !ui.extra && s.panels[s.mode] === id; if (kind === 'panel') return setPanel(lit ? null : id, kbd); if (id !== 'area' && ui.drawing) cancelDraft(); ui.draft = null;
      if (kind === 'both') { const off = lit && s.tools[s.mode] === id; if (off) cancelDraft(); ui.extra = null; store.set({ tools: { ...S().tools, [s.mode]: off ? MODES[s.mode].tool : id }, panels: { ...S().panels, [s.mode]: off ? null : id } }, 'ui'); if (!off && id === 'area' && !ui.drawing && !S().doc.area.length) act.startArea(); if (!off && kbd) shell.focusPanel(); }
      else { const open = toolDef(s.mode, s.panels[s.mode]); store.set({ tools: { ...S().tools, [s.mode]: id }, panels: { ...S().panels, [s.mode]: open?.[2] === 'both' ? null : s.panels[s.mode] } }, 'ui'); say(toolDef(s.mode, id)[1]); } },
    why: id => shell.toast(id === 'undo' ? 'Nothing to undo yet.' : 'Add a shot first, then press Play.'),
    action(id, kbd) { if (id === 'undo') act.undo(); else if (id === 'save') act.save(); else { ui.extra = ui.extra === id ? null : id; ui.formError = null; refresh(true); if (ui.extra && kbd) shell.focusPanel(); } },
    view() { if (isMap()) city3?.to({ pitch: S().map.pitch > 10 ? 0 : 54 }); else act.view(S().cam.kind === 'walk' ? 'above' : 'walk'); },
    orient(phase, dx = 0, dy = 0) { const it = movable();
      if (isMap()) { if (!city3) return; const m = S().map; if (phase === 'drag') city3.jump({ bearing: m.bearing - dx * 0.8, pitch: clamp(m.pitch - dy * 0.5, 0, 75) }); if (phase === 'key') city3.to({ bearing: m.bearing + dx * 15, pitch: clamp(m.pitch - dy * 8, 0, 75) }, 160); if (phase === 'tap') city3.to({ bearing: 0 }); return; }
      if (it) { if (phase === 'start') spin = 0; if (phase === 'tap' || (phase === 'key' && dx)) act.turn(); if (phase === 'drag') { spin += dx; if (Math.abs(spin) > 40) { spin = 0; act.turn(); } } return; }
      if (phase === 'drag') look(dx, -dy, 0.012); if (phase === 'key') look(-dx, -dy, Math.PI / 12); if (phase === 'tap') { const k = S().cam.kind; setCam(k, { yaw: Math.round(S().cam[k].yaw / (2 * Math.PI)) * 2 * Math.PI }, GLIDE); } },
  } });
  store.on((s, kind) => {
    if (kind === 'cam' || kind === 'map') return shell.gizmo(s, selected()); if (kind === 'replace') return;
    if (kind === 'preview') { if (!isMap()) { syncHome(); drawMarks(); } return; } if (!isMap()) syncHome(); else if (kind === 'doc') syncMap(); refresh(true); home?.redraw();
  });
  bindHome(); enterWorld(); addEventListener('resize', () => { home?.resize(innerWidth, innerHeight); if (home) home.setCamera(S().cam, 0); city3?.resize(); refresh(); });
  addEventListener('beforeunload', e => { if (unsaved()) e.preventDefault(); });
  addEventListener('hashchange', () => { const l = new URLSearchParams(location.hash.slice(1)).get('s'); if (!l) return; const k = shareSlug(l); if (!k) return shell.toast('That link could not be read, so nothing changed.', 5000); drop(); stop(); cancelDraft(); ui.extra = null; openHome(k, l).then(() => enterWorld()); });
  addEventListener('online', () => { if (isMap() && cityState === 'error') openCity(); });
}
const hash = new URLSearchParams(location.hash.slice(1)).get('s'), asked = new URLSearchParams(location.search).get('home'), last = read(KEY + 'last');
openHome((hash && shareSlug(hash)) || (SLUGS.includes(asked) ? asked : SLUGS.includes(last) ? last : SLUGS[0]), hash).then(() => store && enterWorld());
if (new URLSearchParams(location.search).has('debug')) globalThis.__canvas = { get state() { return store.get(); }, get home() { return home; }, get map() { return city3?.map; }, get homeState() { return homeState; }, get cityState() { return cityState; }, ui, act };
