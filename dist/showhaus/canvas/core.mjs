// Spatial Canvas core: mode configuration, project state, undo, persistence, share links and shot paths.
// Pure functions and one small store. No DOM, no three.js: scripts/showhaus-canvas.test.mjs imports this file directly.
// One shell serves all five modes. A mode is a row in MODES, never a copy of the interface.
import { CATALOGUE, fromPlanItem, MAX_ITEMS } from '../walk/plan-core.js';

export const SCHEMA = 1;
export const SLUGS = ['buildtec-erina', 'buildtec-avalon']; // the first one opens by default

// kind: 'tool' changes what a tap on the scene does; 'panel' opens an inspector; 'both' does the two together.
// off: the capability has no backend. The button still opens, and the panel says what is missing and what works instead.
export const MODES = {
  explore: { letter: 'A', label: 'Explore', world: 'home', tool: 'navigate',
    left: [['navigate', 'Look and walk', 'tool'], ['rooms', 'Rooms', 'panel'], ['measure', 'Measure', 'both']],
    right: [['atmosphere', 'Atmosphere', 'panel'], ['lights', 'Lights', 'panel'], ['camera', 'Camera', 'panel']] },
  furnish: { letter: 'B', label: 'Furnish', world: 'home', tool: 'select',
    left: [['select', 'Select and move', 'tool'], ['furniture', 'Add furniture', 'panel'], ['import', 'Add your own piece', 'panel'], ['objects', 'Objects in this home', 'panel']],
    right: [['properties', 'Properties', 'panel'], ['materials', 'Materials', 'panel'], ['dimensions', 'Dimensions', 'panel']] },
  cinema: { letter: 'C', label: 'Cinema', world: 'home', tool: 'select',
    left: [['shots', 'Shots', 'panel'], ['select', 'Select', 'tool'], ['timeline', 'Timeline', 'panel']],
    right: [['roll', 'Roll', 'panel'], ['direct', 'Direct', 'panel'], ['edit', 'Edit', 'panel']] },
  discover: { letter: 'D', label: 'Discover', world: 'map', tool: 'map',
    left: [['map', 'Move the map', 'tool'], ['maplayers', 'Map layers', 'panel'], ['area', 'Draw an area', 'both']],
    right: [['filters', 'Filters', 'panel'], ['property', 'Property', 'panel'], ['match', 'Match evidence', 'panel']] },
  neighbourhood: { letter: 'E', label: 'Neighbourhood', world: 'map', tool: 'map',
    left: [['places', 'Places', 'panel'], ['residents', 'Residents', 'panel', 'off'], ['maplayers', 'Map layers', 'panel']],
    right: [['topics', 'Topics', 'panel'], ['ask', 'Ask', 'panel', 'off'], ['sources', 'Sources', 'panel']] },
};
export const MODE_IDS = Object.keys(MODES);
export const sideOf = (mode, id) => MODES[mode].left.some(t => t[0] === id) ? 'left' : MODES[mode].right.some(t => t[0] === id) ? 'right' : null;
export const toolDef = (mode, id) => [...MODES[mode].left, ...MODES[mode].right].find(t => t[0] === id) || null;

export const STATUS = { measured: 'Measured', reconstructed: 'Reconstructed', imagined: 'Imagined' };
// The status of the scene as a whole is its weakest claim that fills the view.
export function sceneStatus(s) {
  if (MODES[s.mode].world === 'map') return { id: 'reconstructed', why: 'Building shapes and heights come from OpenStreetMap. Some heights are estimates.' };
  if (!s.plan) return { id: 'imagined', why: 'The home has not loaded.' };
  return s.plan.source === 'plan'
    ? { id: 'reconstructed', why: 'Room layout follows the published floor plan. Nobody has measured a built home.' }
    : { id: 'imagined', why: 'The layout is an estimate, not a published plan.' };
}

const num = (v, lo, hi, dp = 3) => { const n = typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, +n.toFixed(dp))) : null; };
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);
const COLOR = /^#[0-9a-f]{6}$/i, ITEM_ID = /^[pu]\d{1,4}$/;
export const FLOORS = ['oak', 'tile', 'concrete', 'carpet'];
export const MOVES = { hold: 'Hold', push: 'Push in', pan: 'Pan right' };

// A plan may leave out a size. The stored picture then uses the sizes of walk-pipeline/walkgen.py, so the app states those and no others.
const DRAWN = { sofa: i => ({ w: i.len ?? 2.4, d: i.depth ?? 0.98, h: 0.84 }), armchair: () => ({ w: 0.95, d: 0.92, h: 0.84 }), coffee_table: i => ({ w: i.size ?? 0.9, d: i.size ?? 0.9, h: 0.35 }), dining: () => ({ h: 0.765 }), outdoor_table: () => ({ h: 0.765 }),
  tv_unit: i => ({ w: i.len ?? 2.2 }), rug: i => ({ w: i.len ?? 2.6, d: i.depth ?? 3, h: 0.018 }), bed: () => ({ h: 1.1 }), bedside: () => ({ h: 0.5 }), floor_lamp: () => ({ w: 0.4, d: 0.4, h: 1.68 }), tall: i => ({ h: i.h ?? 2.3 }), kitchen_run: i => ({ w: (i.len ?? 3) + 0.04, h: 0.92 }),
  island: i => ({ w: (i.len ?? 2.6) + 0.1, d: (i.depth ?? 0.94) + 0.1 + (i.stools ? 0.54 : 0), h: 0.92 }) };
export const planItems = plan => (plan.items || []).map((p, n) => { const i = fromPlanItem(p, n); return i && { ...i, ...DRAWN[p.type]?.(p) }; }).filter(Boolean);
export function yawTo(pos, look) { return Math.atan2(-(look[0] - pos[0]), look[1] - pos[1]); }
const WIDE = 16 / 9, WIDEST = 2.4; // window shapes: past the first the room keeps its width and loses a little floor and ceiling, as a film crop does; past the second it widens again
export const uprightFov = (f, w, h) => w < h ? Math.min(88, f * 1.28) // a phone held upright sees the same width of room
  : w <= h * WIDE ? f : Math.atan(Math.tan(f * Math.PI / 360) * Math.max(WIDE * h / w, WIDE / WIDEST)) * 360 / Math.PI;
export function homeCamera(view) { return { x: view.pos[0], y: view.pos[1], yaw: yawTo(view.pos, view.look), pitch: view.pitch || 0, fov: 64 }; }
export const openingView = plan => plan.views.find(v => /^living|^family from/i.test(v.name)) || plan.views[0]; // the view that shows most of the home
export function aboveCamera(plan) {
  const xs = plan.outline.map(p => p[0]), ys = plan.outline.map(p => p[1]);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, yaw: 0, pitch: -1.12, dist: Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * 1.5) * 1.05 };
}

export function createProject(slug, plan) {
  return {
    schema: SCHEMA, sizes: SIZES, projectId: `sh-${slug}`, sceneId: slug, version: 0, plan,
    mode: 'explore', tools: Object.fromEntries(MODE_IDS.map(m => [m, MODES[m].tool])), panels: Object.fromEntries(MODE_IDS.map(m => [m, null])),
    selected: null, cam: { kind: 'walk', walk: homeCamera(openingView(plan)), above: aboveCamera(plan) },
    map: { center: [151.196, -33.888], zoom: 13.4, pitch: 54, bearing: -17 },
    shot: null, listing: null, place: null, topic: 'rent', query: 'sunny 2 bed under $900/week', layers: { listings: true, buildings: true, schools: false },
    // doc = what the person made. Undo, redo, Save and Share act on it.
    doc: { items: planItems(plan), floor: plan.finishes?.floor || 'oak', light: { kind: 'baked', hour: 12, lamps: false }, measures: [], shots: [], area: [] },
  };
}

const SIZES = 2; // written into every project since the drawn sizes are the stated ones
// Projects without that mark hold the catalogue's sizes for the plan's own pieces, not the drawn ones. Nobody chose those numbers, so they become today's.
function resize(i, plan) {
  const now = [num(i.w, 0.1, 6), num(i.d, 0.1, 6), num(i.h, 0.01, 3)]; if (i.own === true) return now;
  const n = /^p(\d+)$/.exec(i.id)?.[1], src = n != null && plan.items?.[n], old = src && src.type === i.t && fromPlanItem(src, +n);
  if (old && same(now, [num(old.w, 0.1, 6), num(old.d, 0.1, 6), num(old.h, 0.01, 3)])) { const p = { ...old, ...DRAWN[src.type]?.(src) }; return [num(p.w, 0.1, 6), num(p.d, 0.1, 6), num(p.h, 0.01, 3)]; }
  return i.t === 'bed' && now[2] === CATALOGUE.bed.h ? [now[0], now[1], 1.1] : now;
}

// ---- untrusted input (share links, stored files) -> a valid project, or null
export function cleanItem(i, plan, old) {
  if (!i || typeof i !== 'object' || !Object.hasOwn(CATALOGUE, i.t) || !ITEM_ID.test(i.id)) return null;
  const fixed = !!CATALOGUE[i.t].fixed;
  if (fixed) { const own = planItems(plan).find(p => p.id === i.id && p.t === i.t); return own || null; } // built-ins come from the plan, never from a link
  const x = num(i.x, -50, 80), y = num(i.y, -50, 80), [w, d, h] = old ? resize(i, plan) : [num(i.w, 0.1, 6), num(i.d, 0.1, 6), num(i.h, 0.01, 3)];
  if ([x, y, w, d, h].includes(null)) return null;
  const out = { id: i.id, t: i.t, x, y, r: [0, 90, 180, 270].includes(i.r) ? i.r : 0, w, d, h, label: text(i.label, 30) || CATALOGUE[i.t].label, fixed: false };
  if (COLOR.test(i.color || '')) out.color = i.color.toLowerCase();
  if (i.own === true) out.own = true;
  return out;
}
const cleanWalk = (c, fb) => { const x = num(c?.x, -50, 80), y = num(c?.y, -50, 80), yaw = num(c?.yaw, -1e4, 1e4, 4), pitch = num(c?.pitch, -0.9, 0.8, 4), fov = num(c?.fov, 24, 90, 1);
  return [x, y, yaw, pitch, fov].includes(null) ? fb : { x, y, yaw, pitch, fov }; };
const cleanAbove = (c, fb) => { const x = num(c?.x, -50, 80), y = num(c?.y, -50, 80), yaw = num(c?.yaw, -1e4, 1e4, 4), pitch = num(c?.pitch, -1.55, -0.5, 4), dist = num(c?.dist, 3, 60);
  return [x, y, yaw, pitch, dist].includes(null) ? fb : { x, y, yaw, pitch, dist }; };
const pt3 = p => Array.isArray(p) && p.length === 3 ? p.map(v => num(v, -50, 80)) : null;
const ll = p => Array.isArray(p) && p.length === 2 && num(p[0], 140, 160, 6) != null && num(p[1], -45, -10, 6) != null ? [num(p[0], 140, 160, 6), num(p[1], -45, -10, 6)] : null;

export function cleanProject(raw, plan) {
  if (!raw || typeof raw !== 'object' || raw.schema !== SCHEMA || raw.sceneId !== plan.slug) return null;
  const base = createProject(plan.slug, plan), d = raw.doc || {}, seen = new Set(), arr = v => Array.isArray(v) ? v : [];
  const items = arr(d.items).slice(0, MAX_ITEMS).map(i => cleanItem(i, plan, raw.sizes !== SIZES)).filter(i => i && !seen.has(i.id) && seen.add(i.id));
  for (const p of planItems(plan)) if (p.fixed && !seen.has(p.id)) items.push(p);
  const shots = arr(d.shots).slice(0, 24).map((s, k) => { const pose = cleanWalk(s?.pose, null); return pose && { id: 's' + k, name: text(s.name, 30) || `Shot ${k + 1}`, pose, move: Object.hasOwn(MOVES, s.move) ? s.move : 'hold', secs: num(s.secs, 1, 12, 1) ?? 4 }; }).filter(Boolean);
  const measures = arr(d.measures).slice(0, 20).map((m, k) => { const a = pt3(m?.a), b = pt3(m?.b); return a && b && !a.includes(null) && !b.includes(null) ? { id: 'm' + k, a, b, est: m.est !== false } : null; }).filter(Boolean);
  const area = arr(d.area).slice(0, 40).map(ll).filter(Boolean);
  const pick = (v, list, fb) => list.includes(v) ? v : fb;
  const out = { ...base,
    version: num(raw.version, 0, 1e6, 0) ?? 0, mode: pick(raw.mode, MODE_IDS, 'explore'),
    cam: { kind: raw.cam?.kind === 'above' ? 'above' : 'walk', walk: cleanWalk(raw.cam?.walk, base.cam.walk), above: cleanAbove(raw.cam?.above, base.cam.above) },
    selected: items.some(i => i.id === raw.selected) ? raw.selected : null,
    topic: pick(raw.topic, ['rent', 'crime', 'schools'], 'rent'), query: text(raw.query, 200) || base.query,
    listing: /^[\w:.-]{1,60}$/.test(raw.listing || '') ? raw.listing : null,
    place: ll(raw.place?.at) ? { at: ll(raw.place.at), name: text(raw.place.name, 60) } : null,
    layers: Object.fromEntries(Object.keys(base.layers).map(k => [k, typeof raw.layers?.[k] === 'boolean' ? raw.layers[k] : base.layers[k]])),
    doc: { items, floor: pick(d.floor, FLOORS, base.doc.floor), measures, shots, area: area.length >= 3 ? area : [],
      light: { kind: d.light?.kind === 'live' ? 'live' : 'baked', hour: num(d.light?.hour, 5, 21, 2) ?? 12, lamps: d.light?.lamps === true } } };
  for (const m of MODE_IDS) {
    if (toolDef(m, raw.tools?.[m])?.[2] !== 'panel' && toolDef(m, raw.tools?.[m])) out.tools[m] = raw.tools[m];
    if (toolDef(m, raw.panels?.[m]) && toolDef(m, raw.panels[m])[2] !== 'tool') out.panels[m] = raw.panels[m];
  }
  const c = ll(raw.map?.center), z = num(raw.map?.zoom, 8, 20, 2), p = num(raw.map?.pitch, 0, 75, 1), b = num(raw.map?.bearing, -360, 360, 1);
  if (c && ![z, p, b].includes(null)) out.map = { center: c, zoom: z, pitch: p, bearing: b };
  out.shot = shots[0]?.id || null;
  return out;
}

const b64 = s => { let t = ''; for (const b of new TextEncoder().encode(s)) t += String.fromCharCode(b); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = s => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export const serialise = s => { const { plan, ...rest } = s; return rest; };
export const encodeShare = s => b64(JSON.stringify(serialise(s)));
export function decodeShare(str, plan) { try { return str.length > 60000 ? null : cleanProject(JSON.parse(unb64(str)), plan); } catch { return null; } }
export function shareSlug(str) { try { const id = JSON.parse(unb64(str)).sceneId; return SLUGS.includes(id) ? id : null; } catch { return null; } }

// ---- does the baked light still match the home?
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function bakedReason(s) {
  const now = s.doc.items.map(({ id, x, y, r, w, d, h, color }) => ({ id, x, y, r, w, d, h, color })), was = planItems(s.plan).map(({ id, x, y, r, w, d, h, color }) => ({ id, x, y, r, w, d, h, color }));
  if (!same(now, was)) return 'The furniture has changed, so the stored light no longer matches the room.';
  if (s.doc.floor !== (s.plan.finishes?.floor || 'oak')) return 'The floor has changed, so the stored light no longer matches the room.';
  return null;
}
export const lighting = s => s.doc.light.kind === 'baked' && !bakedReason(s) ? 'baked' : 'live';

// ---- shots
export const totalSecs = shots => shots.reduce((n, s) => n + s.secs, 0);
export const ease = t => t * t * (3 - 2 * t);
export function shotPose(shot, t) { // t seconds into the shot
  const k = ease(Math.min(1, Math.max(0, t / shot.secs))), p = shot.pose;
  if (shot.move === 'push') { const step = 0.22 * shot.secs * k; return { ...p, x: p.x - Math.sin(p.yaw) * step, y: p.y + Math.cos(p.yaw) * step }; }
  if (shot.move === 'pan') return { ...p, yaw: p.yaw - 0.07 * shot.secs * k };
  return { ...p };
}
export function takeAt(shots, t) {
  let at = 0;
  for (let i = 0; i < shots.length; i++) { if (t < at + shots[i].secs || i === shots.length - 1) return { index: i, pose: shotPose(shots[i], t - at), done: t >= at + shots[i].secs }; at += shots[i].secs; }
  return null;
}

// ---- geometry
export const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const metres = v => `${v.toFixed(2)} m`;
export function inArea(area, [x, y]) {
  let c = false;
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) { const [xi, yi] = area[i], [xj, yj] = area[j]; if ((yi > y) !== (yj > y) && x < xj + (y - yj) * (xi - xj) / (yi - yj)) c = !c; }
  return c;
}
const WIND = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const heading = yaw => ((-yaw * 180 / Math.PI) % 360 + 360) % 360; // yaw 0 looks along plan north, positive yaw turns west
export const facing = deg => WIND[Math.round(deg / 45) % 8];

// ---- store: one state object, undo on doc, change events
export function createStore(initial) {
  let s = initial, past = [], future = []; const subs = new Set();
  const tell = kind => { for (const f of [...subs]) f(s, kind); };
  return {
    get: () => s,
    on(f) { subs.add(f); return () => subs.delete(f); },
    set(patch, kind = 'view') { s = { ...s, ...patch }; tell(kind); },
    preview(doc) { s = { ...s, doc: { ...s.doc, ...doc } }; tell('preview'); },        // during a drag: no undo step yet
    commit(label, doc, before = s.doc) {
      const next = { ...s.doc, ...doc };
      if (same(next, before)) { if (s.doc !== before) { s = { ...s, doc: before }; tell('doc'); } return false; }
      past.push({ label, doc: before }); if (past.length > 100) past.shift(); future = [];
      s = { ...s, doc: next }; tell('doc'); return true;
    },
    undo() { const p = past.pop(); if (!p) return null; future.push({ label: p.label, doc: s.doc }); s = fix({ ...s, doc: p.doc }); tell('doc'); return p.label; },
    redo() { const p = future.pop(); if (!p) return null; past.push({ label: p.label, doc: s.doc }); s = fix({ ...s, doc: p.doc }); tell('doc'); return p.label; },
    canUndo: () => past.length ? past.at(-1).label : null, canRedo: () => future.length ? future.at(-1).label : null,
    history: () => ({ past: [...past], future: [...future] }),
    replace(next, h) { s = next; past = [...(h?.past || [])]; future = [...(h?.future || [])]; tell('replace'); },
  };
  function fix(n) { return { ...n, selected: n.doc.items.some(i => i.id === n.selected) ? n.selected : null, shot: n.doc.shots.some(x => x.id === n.shot) ? n.shot : n.doc.shots[0]?.id || null }; }
}
export const freshId = (list, p) => { let n = 0; for (const i of list) { const m = /^[a-z](\d+)$/.exec(i.id); if (m && i.id[0] === p) n = Math.max(n, +m[1] + 1); } return p + n; };

// The outer contour of a set of screen segments: the convex hull of their ends, as segments.
export function contour(segs) {
  const pts = segs.flat().slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (pts.length < 3) return segs;
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = L => { const r = []; for (const p of L) { while (r.length > 1 && turn(r[r.length - 2], r[r.length - 1], p) <= 1e-6) r.pop(); r.push(p); } r.pop(); return r; };
  const c = [...half(pts), ...half([...pts].reverse())]; return c.map((p, i) => [p, c[(i + 1) % c.length]]);
}
