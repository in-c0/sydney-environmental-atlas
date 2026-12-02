// SHOWHAUS map HUD (the homepage): one point on the map → everything the server can answer about it, in one call.
//   GET /api/hud/point?ll=<lng>,<lat>
//     → { lngLat, address|null, suburb, postcode, checks (zoning, bush fire, flood, aircraft noise, canopy — src/hunt.js),
//         rent (postcode medians by bedrooms, data/place-lookup.json), schools (DoE intake zones the point is in,
//         data/schools-syd.json), crime (BOCSAR suburb counts, data/crime-suburb.json), sources, checked }
// Aircraft noise is answered per point only: the ANEF contour geometry itself is never sent to the browser.
// Unknown stays unknown (null), never "none". The browser adds what it can compute itself from the map tiles
// (sun hours, road-noise estimate, walking reach), so this call stays one round trip and cacheable for a day.
import { db, pseudo } from './ops/store.js';
import { track, environmentOf } from './ops/events.js';
import { hit } from './claim.js';
import { inNSW, prettyAddress, GURAS } from './suggest.js';
import { checkPoint, summarise, SVC, inPoly } from './hunt.js';
import { postcodeOf } from './place.js';

const ORIGIN = 'https://showhaus.app';
export const POINTS_PER_HOUR = 240;
const j = (data, status = 200, cache = 'no-store') => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

let ready = null;
async function hdb(env) {
  const d = await db(env);
  if (!d) return null;
  if (!ready) ready = d.prepare('CREATE TABLE IF NOT EXISTS sh_claim_rate (k TEXT PRIMARY KEY, n INTEGER NOT NULL, window_start INTEGER NOT NULL)').run().catch(e => { ready = null; throw e; });
  await ready;
  return d;
}
const files = {};
async function asset(env, name) {
  if (files[name]) return files[name];
  const r = await env.ASSETS.fetch(new Request(`${ORIGIN}/showhaus/data/${name}`));
  if (!r.ok) throw new Error(name + ' ' + r.status);
  return (files[name] = await r.json());
}
export function resetHudForTests() { ready = null; for (const k of Object.keys(files)) delete files[k]; }


// Every DoE intake zone the point falls in (a home can be in one primary and one secondary zone, sometimes more).
export function schoolsAt(doc, [lng, lat]) {
  const out = [];
  for (const z of doc.zones || []) {
    const [a, b, c, d] = z.bb;
    if (lng < a || lng > c || lat < b || lat > d) continue;
    if (z.p.some(poly => inPoly(lng, lat, poly))) out.push({ name: z.name, type: z.type, years: z.years });
  }
  return out.sort((x, y) => (x.type === 'PRIMARY' ? 0 : 1) - (y.type === 'PRIMARY' ? 0 : 1));
}

export function crimeFor(doc, suburb) {
  if (!suburb) return null;
  const row = doc.suburbs[String(suburb).trim().replace(/\b\w/g, c => c.toUpperCase()).replace(/\B\w/g, c => c.toLowerCase())] || doc.suburbs[String(suburb).toUpperCase()] || null;
  if (!row) return null;
  const [n, p, top] = row;
  return { suburb, last12: n, prior: p, change: p ? Math.round((n - p) / p * 100) : null, top: top.map(([c, k]) => ({ category: c, n: k })), window: doc.window, compare: doc.compare };
}

// Nearest NSW register address within 45 m of the point (the building that was tapped). None → null, never a guess.
export async function nearestAddress(fetchImpl, [lng, lat]) {
  const q = new URLSearchParams({ where: '1=1', geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', distance: '45', units: 'esriSRUnit_Meter', spatialRel: 'esriSpatialRelIntersects', outFields: 'address', outSR: '4326', returnGeometry: 'true', resultRecordCount: '30', f: 'json' });
  try {
    const r = await fetchImpl(GURAS + '?' + q, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(4500), cf: { cacheTtl: 86400, cacheEverything: true } });
    if (!r.ok) return null;
    const d = await r.json();
    let best = null, bd = Infinity;
    for (const f of d.features || []) {
      const g = f.geometry || {}, a = f.attributes && f.attributes.address;
      if (!a || !Number.isFinite(g.x)) continue;
      const dd = (g.x - lng) ** 2 + (g.y - lat) ** 2;
      if (dd < bd) { bd = dd; best = { address: a, label: prettyAddress(a), lngLat: [Math.round(g.x * 1e6) / 1e6, Math.round(g.y * 1e6) / 1e6] }; }
    }
    return best;
  } catch { return null; }
}

// Suburb name for a point with no address: nearest suburb centroid (labelled as "near" in the page).
function nearestSuburb(L, [lng, lat]) {
  let best = null, bd = Infinity;
  for (const s of L.suburbs) { const d = (s[2] - lat) ** 2 + (s[3] - lng) ** 2; if (d < bd) { bd = d; best = s; } }
  return best && bd < 0.0004 ? { suburb: best[0], postcode: String(best[1]), near: true } : { suburb: null, postcode: null };
}

export async function handleHud(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/hud/point') return null;
  if (request.method !== 'GET') return j({ error: 'method' }, 405);
  const ll = String(url.searchParams.get('ll') || '').split(',').map(Number);
  if (ll.length !== 2 || !inNSW(ll[0], ll[1])) return j({ error: 'll=lng,lat inside NSW' }, 400);
  const lngLat = ll.map(n => Math.round(n * 1e5) / 1e5);
  const fetchImpl = env.__fetch || fetch;
  try {
    const d = await hdb(env);
    if (d) {
      const ip = await pseudo(d, 'ip', request.headers.get('cf-connecting-ip') || 'local');
      if (!(await hit(d, 'hud:' + ip, POINTS_PER_HOUR, 3600e3))) return j({ error: 'Too many map taps this hour. Try again later.' }, 429);
    }
    const [where, raw, L, S, C] = await Promise.all([
      nearestAddress(fetchImpl, lngLat), checkPoint(fetchImpl, lngLat, env),
      asset(env, 'place-lookup.json'), asset(env, 'schools-syd.json').catch(() => null), asset(env, 'crime-suburb.json').catch(() => null),
    ]);
    const area = where ? postcodeOf(L, where.label, where.lngLat) : nearestSuburb(L, lngLat);
    const rent = area.postcode && L.rent[area.postcode] ? { postcode: area.postcode, months: L.months, by: L.rent[area.postcode], fields: ['n', 'median', 'q1', 'q3'] } : null;
    const body = {
      lngLat, address: where ? where.address : null, label: where ? where.label : null, addressPoint: where ? where.lngLat : null,
      suburb: area.suburb || null, postcode: area.postcode || null, near: !!area.near,
      checks: summarise(raw), rent,
      schools: S ? { enrolmentYear: S.enrolmentYear, zones: schoolsAt(S, lngLat), note: S.note } : null,
      crime: C ? crimeFor(C, area.suburb) : null,
      sources: {
        ...Object.fromEntries(Object.entries(SVC).map(([k, [n]]) => [k, n])),
        address: 'NSW Spatial Services — Geocoded Addressing Theme (address register)',
        rent: L.source && L.source.name, schools: S && S.source.name, crime: C && C.source.name,
      },
      checked: new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' }),
    };
    ctx && ctx.waitUntil && ctx.waitUntil(track(env, { name: 'hud_point', env: environmentOf(request), source: 'server', path: url.pathname, props: { kind: where ? 'address' : 'point' } }).catch(() => {}));
    // A partial answer (a service timed out) is not cached for a day: the next tap asks again.
    const complete = Object.values(body.checks).every(v => v != null) && !(body.checks.aircraft && body.checks.aircraft.partial);
    return j(body, 200, complete ? 'public, max-age=86400' : 'no-store');
  } catch (e) {
    console.error('hud', e && e.message);
    return j({ error: 'Could not read that point just now. Try again.' }, 502);
  }
}
