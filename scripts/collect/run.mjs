#!/usr/bin/env node
// SHOWHAUS data collectors. Run on Ji's PC first (Sydney connection: some sources answer Australian addresses only),
// one source at a time, politely: one request in flight per host, a pause between requests, robots.txt obeyed, no bot-wall
// workarounds — a source behind a challenge page is reported as blocked and skipped, never forced.
// Progress goes to the CVF Bus (the agent-observation screen, Console 교신 lens) when CVF_DIR points at a CVF clone,
// and always to .cache/collect/status.json + stdout.
//
//   node scripts/collect/run.mjs [source …] [--raw DIR] [--dry]
//   sources: schools crime rents gtfs psi listings anef      (no source = all)
//
//   schools   NSW DoE intake zones (data.nsw.gov.au, CC BY)            → dist/showhaus/data/schools-syd.json
//   crime     BOCSAR crime by suburb (bocsarblob, CC BY)                → dist/showhaus/data/crime-suburb.json
//   rents     NSW Fair Trading rental bonds, latest 12 months (CC BY)   → dist/showhaus/data/{rents,places,place-lookup}.json
//   gtfs      TfNSW complete GTFS (needs TFNSW_API_KEY; AU network)     → dist/showhaus/data/stops-syd.json (+ raw zip for isochrones)
//   psi       NSW Valuer General bulk sales. The portal sits behind a Cloudflare challenge: this collector does NOT fetch it.
//             It ingests ZIPs a person downloaded in a normal browser into --raw/psi/ (scripts/psi-parse.mjs). Commercial
//             display needs the Valuer General PSI licence (docs/showhaus-data-sources.md) — output stays in .cache until then.
//   anef      Sydney Airport ANEF 2039 contours from Randwick Council's GIS (answers Australian connections only), one
//             request per band. Kept private: written to D1 table sh_anef (OPS_DB) with wrangler, never to dist/.
//             Through the gate: node <cvf>/jiline/gate/secret.mjs run CLOUDFLARE_API_TOKEN,CLOUDFLARE_ACCOUNT_ID -- node scripts/collect/run.mjs anef
//   listings  Domain Developer API when DOMAIN_CLIENT_ID/SECRET exist; otherwise schema.org JSON-LD from the sitemaps of
//             the builder/agency sites in scripts/collect/listing-seeds.json, robots.txt honoured, ≥3 s between requests.
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, readFileSync, createWriteStream, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const RAW = args.includes('--raw') ? args[args.indexOf('--raw') + 1] : join(ROOT, '.cache', 'collect');
const DRY = args.includes('--dry');
const ALL = ['schools', 'crime', 'rents', 'gtfs', 'psi', 'listings', 'anef'];
const want = args.filter(a => ALL.includes(a));
const UA = 'showhaus.app data collector (+https://showhaus.app; github.com/in-c0)';
mkdirSync(RAW, { recursive: true });

// ---------- progress: status file + CVF Bus ----------
const status = { started: new Date().toISOString(), host: process.env.COMPUTERNAME || process.env.HOSTNAME || 'unknown', sources: {} };
const save = () => writeFileSync(join(RAW, 'status.json'), JSON.stringify(status, null, 2));
const CVF = process.env.CVF_DIR && existsSync(join(process.env.CVF_DIR, 'jiline/bus/agent.mjs')) ? process.env.CVF_DIR : null;
function bus(...a) { if (!CVF) return; try { execFileSync('node', [join(CVF, 'jiline/bus/agent.mjs'), ...a], { stdio: 'ignore', timeout: 20000 }); } catch { /* the bus is a mirror, never a blocker */ } }
function report(src, state, note = '') {
  status.sources[src] = { state, note, at: new Date().toISOString() }; save();
  console.log(`[${src}] ${state}${note ? ' — ' + note : ''}`);
  if (state !== 'running') bus('work', `SHOWHAUS collect ${src}: ${state}${note ? ' — ' + note : ''}`);
}

// ---------- polite fetch ----------
const lastHit = new Map();
async function politeFetch(url, { gap = 1500, ...init } = {}) {
  const host = new URL(url).host, wait = (lastHit.get(host) || 0) + gap - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastHit.set(host, Date.now());
  const r = await fetch(url, { ...init, headers: { 'user-agent': UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(120000) });
  return r;
}
const challenged = async r => r.status === 403 && /Just a moment|cf-chl|challenge-platform/i.test(await r.clone().text().catch(() => ''));
async function download(url, file, init) {
  const out = join(RAW, file);
  if (existsSync(out) && !args.includes('--fresh')) return out;
  const r = await politeFetch(url, init);
  if (await challenged(r)) throw Object.assign(new Error('bot challenge — not bypassed'), { blocked: true });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(out));
  return out;
}
const py = (...a) => { const r = spawnSync('python3', a, { cwd: ROOT, stdio: 'inherit' }); if (r.status) throw new Error('python exit ' + r.status); };

// ---------- sources ----------
const SOURCES = {
  async schools() {
    await download('https://data.nsw.gov.au/data/dataset/8b1e8161-7252-43d9-81ed-6311569cb1d7/resource/32d6f502-ddb1-45d9-b114-5e34ddfd33ac/download/catchments.zip', 'catchments.zip');
    if (!DRY) py('scripts/showhaus_build_hud_data.py', 'schools', '--raw', RAW);
    return 'schools-syd.json rebuilt';
  },
  async crime() {
    await download('https://bocsarblob.blob.core.windows.net/bocsar-open-data/SuburbData.zip', 'SuburbData.zip');
    if (!DRY) py('scripts/showhaus_build_hud_data.py', 'crime', '--raw', RAW);
    return 'crime-suburb.json rebuilt';
  },
  async rents() {
    // The existing builder finds the newest monthly file itself (2–3 requests to nsw.gov.au, then 12 downloads, cached).
    if (!DRY) py('scripts/showhaus_build_data.py', '--cache', join(RAW, 'bonds'));
    if (!DRY) py('scripts/showhaus_place_data.py');
    return 'rents.json, places.json and place-lookup.json rebuilt';
  },
  async gtfs() {
    const key = process.env.TFNSW_API_KEY;
    if (!key) return { skip: 'no TFNSW_API_KEY in the environment (free key from opendata.transport.nsw.gov.au; check INFRA.md first)' };
    const zip = await download('https://api.transport.nsw.gov.au/v1/publictransport/timetables/complete/gtfs', 'gtfs-complete.zip', { headers: { authorization: 'apikey ' + key }, gap: 0 });
    // stops.txt → stations for the HUD; the zip stays in RAW for the isochrone build (RAPTOR, next step).
    const txt = execFileSync('unzip', ['-p', zip, 'stops.txt'], { maxBuffer: 1 << 28 }).toString();
    const [head, ...rows] = txt.trim().split(/\r?\n/); const h = head.split(',').map(s => s.replace(/"/g, ''));
    const ix = k => h.indexOf(k), out = [];
    for (const line of rows) {
      const c = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(s => s.replace(/,$/, '').replace(/^"|"$/g, ''));
      const lat = +c[ix('stop_lat')], lng = +c[ix('stop_lon')];
      if (lng < 150.45 || lng > 151.4 || lat < -34.25 || lat > -33.4) continue;
      if (c[ix('location_type')] !== '1') continue; // parent stations only
      out.push([c[ix('stop_name')], Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]);
    }
    if (!DRY) writeFileSync(join(ROOT, 'dist/showhaus/data/stops-syd.json'), JSON.stringify({ generatedAt: new Date().toISOString(), source: { name: 'Transport for NSW — Timetables Complete GTFS', licence: 'CC BY 4.0' }, stations: out }));
    return `${out.length} stations`;
  },
  async psi() {
    const dir = join(RAW, 'psi');
    mkdirSync(dir, { recursive: true });
    const files = readdirSync(dir).filter(f => /\.(zip|dat)$/i.test(f));
    if (!files.length) return { skip: `no files in ${dir}. The Valuer General portal is behind a Cloudflare challenge, so it is not fetched by script. A person can download weekly ZIPs at https://valuation.property.nsw.gov.au/embed/propertySalesInformation into that folder.` };
    if (!DRY) execFileSync('node', ['scripts/psi-parse.mjs', dir, '--geocode', '--cache', join(RAW, 'gat-cache.json'), '--out', join(RAW, 'sales-sydney.json')], { cwd: ROOT, stdio: 'inherit' });
    return `${files.length} files parsed → .cache only (commercial display needs the PSI licence)`;
  },
  async anef() {
    const BASE = 'https://mapservices.randwick.nsw.gov.au/arcgis/rest/services/intPlanning/ANEF2039/MapServer';
    const features = [];
    for (const [layer, band] of [[0, '35+'], [1, '30–35'], [2, '25–30'], [3, '20–25']]) {
      const q = new URLSearchParams({ where: '1=1', outFields: 'anef', outSR: '4326', returnGeometry: 'true', geometryPrecision: '6', f: 'geojson' });
      const r = await politeFetch(`${BASE}/${layer}/query?${q}`, { gap: 2000 });
      if (!r.ok) throw new Error(`layer ${layer}: HTTP ${r.status} (Randwick answers Australian connections only)`);
      for (const f of (await r.json()).features || []) features.push({ type: 'Feature', properties: { band }, geometry: f.geometry });
    }
    if (!features.length) throw new Error('no contour features returned');
    const fc = { type: 'FeatureCollection', source: { name: 'Sydney Airport ANEF 2039 — Randwick City Council GIS', fetched: new Date().toISOString() }, features };
    writeFileSync(join(RAW, 'anef2039-sydney.json'), JSON.stringify(fc));
    if (DRY) return `${features.length} contour polygons (dry run: not uploaded)`;
    const sql = join(RAW, 'anef2039.sql');
    writeFileSync(sql, `CREATE TABLE IF NOT EXISTS sh_anef (id INTEGER PRIMARY KEY, data TEXT NOT NULL, fetched TEXT NOT NULL);\nINSERT OR REPLACE INTO sh_anef (id, data, fetched) VALUES (1, '${JSON.stringify(fc).replace(/'/g, "''")}', '${fc.source.fetched}');\n`);
    execFileSync('npx', ['wrangler', 'd1', 'execute', 'cvf-feedback-pilot', '--remote', '--file', sql], { cwd: ROOT, stdio: 'inherit' });
    return `${features.length} contour polygons → D1 sh_anef (private)`;
  },
  async listings() {
    const id = process.env.DOMAIN_CLIENT_ID, secret = process.env.DOMAIN_CLIENT_SECRET;
    if (id && secret) return { skip: 'Domain API credentials found — client not written yet (listings search + Stats callback + "powered by Domain" terms)' };
    const seedsFile = join(ROOT, 'scripts/collect/listing-seeds.json');
    const seeds = existsSync(seedsFile) ? JSON.parse(readFileSync(seedsFile, 'utf8')).sites || [] : [];
    if (!seeds.length) return { skip: 'no seeds in scripts/collect/listing-seeds.json' };
    const found = [];
    for (const site of seeds) {
      const robots = await politeFetch(new URL('/robots.txt', site).href, { gap: 3000 }).then(r => r.ok ? r.text() : '').catch(() => '');
      const disallow = robotsRules(robots);
      const smUrls = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map(m => m[1]);
      if (!smUrls.length) smUrls.push(new URL('/sitemap.xml', site).href);
      let pages = [];
      for (const sm of smUrls.slice(0, 3)) {
        const r = await politeFetch(sm, { gap: 3000 }).catch(() => null);
        if (!r || !r.ok || await challenged(r)) continue;
        pages.push(...[...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(u => /listing|property|home-design|for-sale|house-and-land|floor-?plan/i.test(u)));
      }
      pages = [...new Set(pages)].filter(u => !disallow.some(d => new URL(u).pathname.startsWith(d))).slice(0, 60);
      report('listings', 'running', `${site}: ${pages.length} pages`);
      for (const u of pages) {
        const r = await politeFetch(u, { gap: 3000 }).catch(() => null);
        if (!r || !r.ok || await challenged(r)) continue;
        for (const m of (await r.text()).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
          try { const j = JSON.parse(m[1]); for (const x of [].concat(j['@graph'] || j)) if (/Residence|House|Apartment|RealEstateListing|SingleFamilyResidence|Product|Offer/.test([].concat(x['@type']).join(' '))) found.push({ site, url: u, type: x['@type'], name: x.name || null, address: x.address || null, image: [].concat(x.image || []).slice(0, 6), floorSize: x.floorSize || null, rooms: x.numberOfRooms || x.numberOfBedrooms || null, price: x.offers && (x.offers.price || x.offers.lowPrice) || null }); } catch { /* not JSON */ }
        }
      }
    }
    writeFileSync(join(RAW, 'listings.json'), JSON.stringify({ generatedAt: new Date().toISOString(), n: found.length, items: found }, null, 1));
    return `${found.length} structured listings from ${seeds.length} sites → .cache/collect/listings.json`;
  },
};
function robotsRules(txt) {
  const out = []; let applies = false;
  for (const line of txt.split(/\r?\n/)) {
    const [k, ...v] = line.split(':'); const key = (k || '').trim().toLowerCase(), val = v.join(':').trim();
    if (key === 'user-agent') applies = val === '*' || /showhaus/i.test(val);
    else if (applies && key === 'disallow' && val) out.push(val);
  }
  return out;
}

bus('join', 'SHOWHAUS data collectors: ' + (want.length ? want : ALL).join(', '));
for (const s of want.length ? want : ALL) {
  report(s, 'running');
  try {
    const r = await SOURCES[s]();
    if (r && r.skip) report(s, 'skipped', r.skip); else report(s, 'done', r || '');
  } catch (e) { report(s, e.blocked ? 'blocked' : 'failed', String(e.message || e).slice(0, 300)); }
}
status.finished = new Date().toISOString(); save();
bus('leave');
