// node --test scripts/showhaus-find.test.mjs — /api/find and /api/local on an in-memory D1 with hand-made rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { env } from './showhaus-local-worker.mjs';
import worker from '../src/worker.js';
import { parseQuery, SCHEMA_SQL } from '../src/find.js';

const go = async p => { const r = await worker.fetch(new Request('https://showhaus.app' + p), env, { waitUntil() {} }); return [r.status, await r.json()]; };
const db = env.OPS_DB._db;

test('query parsing', () => {
  const q = parseQuery('Sunny apartments under $800/week with room for a home studio');
  assert.equal(q.rent_max, 800); assert.deepEqual(q.wants, ['morning sun', 'studio space']); assert.ok(q.types.includes('Apartment'));
  assert.equal(parseQuery('2 bed under $3,000 per month, pets').rent_max, 692);
  assert.equal(parseQuery('2 bed').beds_min, 2);
});

test('empty store says so, never invents rows', async () => {
  const [s, b] = await go('/api/find?q=garden');
  assert.equal(s, 503); assert.match(b.error, /No listings/);
});

test('find quotes the listing text as evidence; local filters reviews by topic', async () => {
  for (const s of SCHEMA_SQL) db.exec(s);
  const L = (id, rent, type, byline, desc) => {
    db.prepare(`INSERT INTO sh_listing (id, source, url, address, suburb, state, rent_week, type, byline, description, features, photos, fetched)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, 'rent.com.au', 'https://x/' + id, id, 'Annandale', 'NSW', rent, type, byline, desc, '[]', '[]', 'now');
    db.prepare('INSERT INTO sh_listing_fts (id, byline, description, features, suburb) VALUES (?,?,?,?,?)').run(id, byline, desc, '', 'Annandale');
  };
  L('a', 740, 'House', 'Home with dedicated study', 'North facing courtyard garden. Contact our office for inspection.');
  L('b', 900, 'House', 'Big house', 'Sunny garden and study.');
  L('c', 500, 'Apartment', 'Unit', 'Contact our office.');
  const [s, b] = await go('/api/find?q=' + encodeURIComponent('house under $800/week with a garden, morning sun and a studio'));
  assert.equal(s, 200); assert.deepEqual(b.results.map(r => r.id), ['a']);
  const wants = b.results[0].why.map(w => w.want);
  assert.ok(wants.includes('garden') && wants.includes('morning sun') && wants.includes('studio space'));
  assert.ok(b.results[0].why.every(w => !/our office/i.test(w.evidence)), 'boilerplate is never evidence');

  db.prepare(`INSERT INTO sh_suburb (slug, name, state, postcode, rating, review_count, rank, great_for, not_great_for, who_lives_here, reviews, source_url, fetched)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('annandale-nsw-2038', 'Annandale', 'NSW', '2038', 4.2, 2, 10, '[]', '[]', '[]',
    JSON.stringify([{ user: 'u1', stars: 4, text: 'Lovely cafes. The planes are loud in the morning.', replies: [] }, { user: 'u2', stars: 5, text: 'Great parks.', replies: [] }]),
    'https://www.homely.com.au/suburb-profile/annandale-nsw-2038', 'now');
  const [s2, b2] = await go('/api/local?suburb=annandale-nsw-2038&topic=noise');
  assert.equal(s2, 200); assert.equal(b2.reviews.length, 1); assert.equal(b2.reviews[0].quote, 'The planes are loud in the morning.');
  assert.equal(b2.topics.parks, 1); assert.equal(b2.source.name, 'Homely');
  assert.equal((await go('/api/local?suburb=nowhere-nsw-9999'))[0], 404);
});

test('a want matching hundreds of listings stays within D1\'s 100 bound parameters', async () => {
  const ins = db.prepare(`INSERT INTO sh_listing (id, source, url, address, suburb, state, rent_week, type, byline, description, features, photos, fetched)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`), fts = db.prepare('INSERT INTO sh_listing_fts (id, byline, description, features, suburb) VALUES (?,?,?,?,?)');
  for (let i = 0; i < 250; i++) { ins.run('g' + i, 'rent.com.au', 'https://x/g' + i, 'g' + i, 'Glebe', 'NSW', 600, 'House', 'Home', 'Leafy garden out back.', '[]', '[]', 'now'); fts.run('g' + i, 'Home', 'Leafy garden out back.', '', 'Glebe'); }
  const prep = env.OPS_DB.prepare.bind(env.OPS_DB); let maxBinds = 0;
  env.OPS_DB.prepare = sql => { const st = prep(sql), bind = st.bind.bind(st); st.bind = (...a) => { maxBinds = Math.max(maxBinds, a.length); return bind(...a); }; return st; };
  try {
    const [s, b] = await go('/api/find?q=garden&limit=5');
    assert.equal(s, 200); assert.equal(b.results.length, 5);
    assert.ok(maxBinds <= 100, `bound ${maxBinds} parameters`);
  } finally { env.OPS_DB.prepare = prep; }
});
