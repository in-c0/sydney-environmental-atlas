// SHOWHAUS find + local voices: the backend behind landing panels D (natural-language home search) and E (what locals say).
//   GET /api/find?q=sunny apartments under $800/week with room for a home studio[&limit=12]
//       → { query: {rent_max, beds_min, pets, furnished, words, suburb}, results: [{ id, url, address, rent_week, beds, baths, cars,
//           type, photos, lat, lng, why: [{ want, evidence }] }] }   — every "why" line quotes the listing's own text.
//   GET /api/local?suburb=surry-hills-nsw-2010[&topic=noise|safety|transport|parking|families|food|parks|value]
//       → { suburb, rating, review_count, rank, great_for, not_great_for, who_lives_here, topics: {topic: n},
//           reviews: [{ user, stars, title, text, quote, great_for, not_great_for, helpful, replies }], source }
//   Reviews are verbatim from the source page (Homely), never generated; `quote` is the sentence that matched the topic.
// Data: tables sh_listing (+ FTS5 sh_listing_fts) and sh_suburb in OPS_DB, filled by scripts/collect/au_load.py from the
// overnight crawl (scripts/collect/au_crawl.py). Empty tables → 503 with a plain message, never invented rows.
import { db } from './ops/store.js';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sh_listing (id TEXT PRIMARY KEY, source TEXT NOT NULL, url TEXT NOT NULL, address TEXT, suburb TEXT,
     postcode TEXT, state TEXT, lat REAL, lng REAL, rent_week INTEGER, beds INTEGER, baths INTEGER, cars INTEGER, type TEXT,
     pets INTEGER, furnished INTEGER, available TEXT, byline TEXT, description TEXT, features TEXT, photos TEXT,
     walk INTEGER, transit INTEGER, company TEXT, suburb_median INTEGER, fetched TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sh_listing_rent ON sh_listing (state, rent_week)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS sh_listing_fts USING fts5(id UNINDEXED, byline, description, features, suburb, tokenize='porter')`,
  `CREATE TABLE IF NOT EXISTS sh_suburb (slug TEXT PRIMARY KEY, name TEXT, state TEXT, postcode TEXT, rating REAL, review_count INTEGER,
     rank INTEGER, great_for TEXT, not_great_for TEXT, who_lives_here TEXT, reviews TEXT, source_url TEXT NOT NULL, fetched TEXT NOT NULL)`,
];
export const SCHEMA_SQL = SCHEMA;
let ready = null;
async function fdb(env) {
  const d = await db(env);
  if (!d) return null;
  if (!ready) ready = d.batch(SCHEMA.map(s => d.prepare(s))).catch(e => { ready = null; throw e; });
  await ready;
  return d;
}
export function resetFindForTests() { ready = null; }

const j = (data, status = 200, maxAge = 0) => new Response(JSON.stringify(data), { status,
  headers: { 'content-type': 'application/json', 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store', 'access-control-allow-origin': '*' } });

// ---- query understanding (rule-based, 0 tokens; every rule is visible in the response's `query`) ----
// A "want" is a life requirement in plain words; terms are what listings actually write when they have it.
export const WANTS = {
  'morning sun':   ['north facing', 'north-facing', 'east facing', 'morning sun', 'sun drenched', 'sun-drenched', 'sunlit', 'sunny', 'natural light', 'light filled', 'light-filled', 'abundant light', 'bright'],
  'studio space':  ['studio', 'study', 'home office', 'work from home', 'wfh', 'workspace', 'loft', 'third bedroom', 'spare room'],
  'garden':        ['garden', 'courtyard', 'backyard', 'back yard', 'yard', 'lawn', 'landscaped', 'veggie patch', 'outdoor space'],
  'balcony':       ['balcony', 'terrace', 'deck', 'alfresco', 'rooftop'],
  'quiet':         ['quiet', 'peaceful', 'tranquil', 'leafy', 'cul-de-sac', 'tucked away', 'secluded', 'private'],
  'views':         ['view', 'views', 'outlook', 'harbour', 'water views', 'city views', 'district views'],
  'parking':       ['garage', 'car space', 'parking', 'carport', 'lock-up', 'lockup'],
  'pets':          ['pet friendly', 'pets allowed', 'pets considered', 'pet-friendly'],
  'storage':       ['storage', 'built-in', 'built in', 'walk-in', 'walk in robe', 'cellar'],
  'near transport':['station', 'train', 'light rail', 'bus stop', 'metro', 'ferry', 'transport'],
  'renovated':     ['renovated', 'brand new', 'new kitchen', 'modern', 'updated', 'designer'],
  'air con':       ['air conditioning', 'air-conditioning', 'air con', 'aircon', 'ducted', 'split system'],
};
const TRIGGERS = [
  [/\b(sun|sunny|sunlight|light|bright|north)/i, 'morning sun'], [/\b(studio|office|study|wfh|work from home|desk)/i, 'studio space'],
  [/\b(garden|yard|courtyard|lawn|green)/i, 'garden'], [/\b(balcony|terrace|deck|outdoor)/i, 'balcony'],
  [/\b(quiet|peaceful|calm)/i, 'quiet'], [/\b(view|views|harbour|water)/i, 'views'], [/\b(park(ing)?|garage|car space)/i, 'parking'],
  [/\b(pet|pets|dog|cat)s?\b/i, 'pets'], [/\b(storage)/i, 'storage'], [/\b(train|station|transport|commute|metro)/i, 'near transport'],
  [/\b(renovated|modern|new)/i, 'renovated'], [/\b(air ?con|aircon|cooling)/i, 'air con'],
];
const TYPES = { apartment: ['Apartment', 'Unit', 'Flat', 'Studio'], unit: ['Unit', 'Apartment', 'Flat'], house: ['House', 'Semi-Detached', 'Terrace', 'Duplex'], terrace: ['Terrace', 'House'], townhouse: ['Townhouse', 'Villa'] };

export function parseQuery(q) {
  const s = String(q || '').slice(0, 300);
  const out = { text: s, rent_max: null, beds_min: null, pets: null, furnished: null, types: null, wants: [] };
  const money = s.match(/(?:under|below|less than|max|up to|<)\s*\$?\s*([\d,.]+)\s*(k)?\s*(?:\/|per|a|p)?\s*(w|wk|week|pw|m|month|pcm)?/i)
    || s.match(/\$\s*([\d,.]+)\s*(k)?\s*(?:\/|per|a|p)?\s*(w|wk|week|pw|m|month|pcm)?/i);
  if (money) {
    let n = parseFloat(money[1].replace(/,/g, '')) * (money[2] ? 1000 : 1);
    if (/^(m|month|pcm)$/i.test(money[3] || '')) n = Math.round(n * 12 / 52);
    if (n >= 100 && n <= 20000) out.rent_max = Math.round(n);
  }
  const beds = s.match(/(\d+)\s*(?:\+\s*)?(?:bed|br|bedroom)/i) || (/\bstudio apartment\b/i.test(s) ? ['', '0'] : null);
  if (beds) out.beds_min = Number(beds[1]);
  if (/\b(pet|pets|dog|cat)\b/i.test(s)) out.pets = 1;
  if (/\bunfurnished\b/i.test(s)) out.furnished = 0; else if (/\bfurnished\b/i.test(s)) out.furnished = 1;
  for (const [k, v] of Object.entries(TYPES)) if (new RegExp(`\\b${k}s?\\b`, 'i').test(s)) { out.types = v; break; }
  for (const [re, want] of TRIGGERS) if (re.test(s) && !out.wants.includes(want)) out.wants.push(want);
  if (out.pets) out.wants = out.wants.filter(w => w !== 'pets');
  return out;
}

const BOILERPLATE = /privacy policy|our office|inspection|attendance|register|contact (us|the agent)|disclaimer|terms and conditions|we cannot guarantee|independent(ly)? (enquir|search)/i;
const sentences = t => String(t || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+|\s*[•·\n]\s*/).filter(x => x.length > 3);
export function evidence(row, want) {
  const terms = WANTS[want] || [];
  const hay = [row.byline, ...sentences(row.description), ...(JSON.parse(row.features || '[]'))];
  for (const line of hay) {
    const l = String(line || '');
    if (BOILERPLATE.test(l)) continue;
    if (want === 'studio space' && /studio (apartment|unit)|partly-furnished studio|furnished studio/i.test(l)) continue;
    // In a listing whose dwelling type is Studio, the word 'studio' names the home itself, not a workspace.
    const terms2 = want === 'studio space' && /studio/i.test(row.type || '') ? terms.filter(t => t !== 'studio') : terms;
    const hit = terms2.find(t => new RegExp(`\\b${t.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'i').test(l));
    if (hit) return { want, term: hit, evidence: l.length > 180 ? clip(l, hit) : l };
  }
  return null;
}
function clip(l, term) {
  const i = l.toLowerCase().indexOf(term.toLowerCase()), a = Math.max(0, i - 80);
  return (a ? '…' : '') + l.slice(a, a + 180).trim() + (a + 180 < l.length ? '…' : '');
}

export async function find(d, q, limit = 12) {
  const p = parseQuery(q);
  const where = ['1=1'], args = [];
  if (p.rent_max) { where.push('rent_week IS NOT NULL AND rent_week <= ?'); args.push(p.rent_max); }
  if (p.beds_min != null) { where.push('beds >= ?'); args.push(p.beds_min); }
  if (p.pets) where.push('pets = 1');
  if (p.furnished != null) { where.push('furnished = ?'); args.push(p.furnished); }
  if (p.types) { where.push(`type IN (${p.types.map(() => '?').join(',')})`); args.push(...p.types); }
  let ids = null;
  if (p.wants.length) {
    const match = p.wants.map(w => '(' + WANTS[w].map(t => `"${t.replace(/"/g, '')}"`).join(' OR ') + ')').join(' OR ');
    const r = await d.prepare(`SELECT id, bm25(sh_listing_fts) AS score FROM sh_listing_fts WHERE sh_listing_fts MATCH ? ORDER BY score LIMIT 600`).bind(match).all();
    ids = r.results.map(x => x.id);
    if (!ids.length) return { query: p, results: [] };
    where.push(`id IN (${ids.map(() => '?').join(',')})`); args.push(...ids);
  }
  const rows = (await d.prepare(`SELECT * FROM sh_listing WHERE ${where.join(' AND ')} ORDER BY fetched DESC LIMIT 600`).bind(...args).all()).results;
  const scored = rows.map(r => {
    const why = p.wants.map(w => evidence(r, w)).filter(Boolean);
    if (p.rent_max && r.rent_week) why.push({ want: `under $${p.rent_max}/week`, evidence: `$${r.rent_week} per week` });
    if (p.pets) why.push({ want: 'pets', evidence: 'Pets allowed (listing flag)' });
    return { r, why, hits: why.length - (p.rent_max ? 1 : 0) - (p.pets ? 1 : 0) };
  }).filter(x => !p.wants.length || x.hits > 0)
    .sort((a, b) => b.hits - a.hits || (a.r.rent_week || 1e9) - (b.r.rent_week || 1e9));
  return {
    query: p,
    results: scored.slice(0, limit).map(({ r, why }) => ({
      id: r.id, url: r.url, source: r.source, address: r.address, suburb: r.suburb, rent_week: r.rent_week, beds: r.beds, baths: r.baths,
      cars: r.cars, type: r.type, lat: r.lat, lng: r.lng, byline: r.byline, photos: JSON.parse(r.photos || '[]').slice(0, 6),
      walk: r.walk, transit: r.transit, agency: r.company, why,
    })),
  };
}

// ---- local voices ----
export const TOPICS = {
  noise: /\b(nois[ey]|loud|quiet|traffic|planes?|aircraft|flight ?path|sirens?|party|parties|peaceful)\b/i,
  safety: /\b(safe|safety|unsafe|crime|crimes|dodgy|sketchy|police|break[- ]?ins?|theft|drugs?|violence|at night)\b/i,
  transport: /\b(trains?|station|bus(es)?|light rail|metro|ferr(y|ies)|transport|commute|cbd|walk(ing)? distance|bike)\b/i,
  parking: /\b(parking|park my car|car spaces?|permits?|street parking)\b/i,
  families: /\b(famil(y|ies)|kids|children|schools?|playgrounds?|childcare|daycare)\b/i,
  food: /\b(cafes?|restaurants?|food|coffee|bars?|pubs?|eat(ing)? out|dining)\b/i,
  parks: /\b(parks?|green|trees|leafy|reserve|beach|dog park|walks?)\b/i,
  value: /\b(price[sd]?|expensive|afford(able)?|rent|value|investment|cheap)\b/i,
};
export function topicQuote(text, topic) {
  const re = TOPICS[topic];
  return re ? (sentences(text).find(s => re.test(s)) || null) : null;
}
export async function local(d, slug, topic) {
  const row = await d.prepare('SELECT * FROM sh_suburb WHERE slug = ?').bind(slug).first();
  if (!row) return null;
  const all = JSON.parse(row.reviews || '[]');
  const topics = Object.fromEntries(Object.keys(TOPICS).map(t => [t, all.filter(r => TOPICS[t].test(r.text + ' ' + (r.replies || []).map(x => x.text).join(' '))).length]));
  let reviews = all;
  if (topic && TOPICS[topic]) reviews = all.map(r => ({ ...r, quote: topicQuote(r.text, topic) })).filter(r => r.quote);
  return {
    suburb: row.slug, name: row.name, state: row.state, postcode: row.postcode, rating: row.rating, review_count: row.review_count, rank: row.rank,
    great_for: JSON.parse(row.great_for || '[]'), not_great_for: JSON.parse(row.not_great_for || '[]'),
    who_lives_here: JSON.parse(row.who_lives_here || '[]'), topics, topic: topic || null, reviews,
    source: { name: 'Homely', url: row.source_url, fetched: row.fetched },
  };
}

export async function handleFind(request, env) {
  const url = new URL(request.url), path = url.pathname;
  if (path !== '/api/find' && path !== '/api/local') return null;
  if (request.method !== 'GET') return j({ error: 'method' }, 405);
  const d = await fdb(env).catch(() => null);
  if (!d) return j({ error: 'Search is not available here yet.' }, 503);
  if (path === '/api/find') {
    const q = url.searchParams.get('q') || '';
    if (!q.trim()) return j({ error: 'Describe the home you want, e.g. "sunny 2 bed under $800/week with a garden".' }, 400);
    const n = (await d.prepare('SELECT COUNT(*) AS n FROM sh_listing').first())?.n || 0;
    if (!n) return j({ error: 'No listings loaded yet.' }, 503);
    const limit = Math.min(48, Math.max(1, Number(url.searchParams.get('limit')) || 12));
    return j({ ...(await find(d, q, limit)), searched: n }, 200, 300);
  }
  const slug = String(url.searchParams.get('suburb') || '').toLowerCase();
  if (!/^[a-z0-9-]+-(nsw|vic|qld|wa|sa|tas|act|nt)-\d{4}$/.test(slug)) return j({ error: 'Use a suburb like surry-hills-nsw-2010.' }, 400);
  const res = await local(d, slug, url.searchParams.get('topic'));
  return res ? j(res, 200, 3600) : j({ error: 'No local reviews collected for this suburb yet.' }, 404);
}
