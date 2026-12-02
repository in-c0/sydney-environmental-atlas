// Unit tests for the map HUD: pure functions (dist/showhaus/lib/hud-core.js) and the Worker route (src/hud.js).
//   node --test scripts/showhaus-hud.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { schoolsAt, crimeFor, handleHud } from '../src/hud.js';
const require = createRequire(import.meta.url);
const H = require('../dist/showhaus/lib/hud-core.js');

test('road noise: line-source attenuation and energy sum', () => {
  const p = [151.2, -33.9];
  const east = m => [151.2 + m / (111320 * Math.cos(33.9 * Math.PI / 180)), -33.9];
  const one = H.roadNoise(p, [{ cls: 'primary', coords: [[east(20)[0], -33.89], [east(20)[0], -33.91]] }]);
  assert.equal(one.loudest.d, 20);
  assert.equal(one.db, Math.round(69 - 10 * Math.log10(2))); // 66 dB at 20 m
  const two = H.roadNoise(p, [{ cls: 'primary', name: 'A Rd', coords: [[east(20)[0], -33.89], [east(20)[0], -33.91]] }, { cls: 'primary', name: 'B Rd', coords: [[east(-20)[0], -33.89], [east(-20)[0], -33.91]] }]);
  assert.equal(two.db, Math.round(69 - 10 * Math.log10(2) + 10 * Math.log10(2))); // two equal sources = +3 dB
  assert.equal(H.roadNoise(p, [{ cls: 'minor', coords: [east(900), east(950)] }]), null); // nothing within 600 m → unknown, not quiet
  assert.equal(H.noiseWord(null), 'unknown');
});

test('walking reach: Dijkstra on a grid, nearest target on foot', () => {
  const lines = [], step = 0.001; // ~100 m grid
  for (let i = 0; i <= 10; i++) {
    lines.push({ cls: 'minor', coords: Array.from({ length: 11 }, (_, k) => [151 + k * step, -33.9 + i * step]) });
    lines.push({ cls: 'minor', coords: Array.from({ length: 11 }, (_, k) => [151 + i * step, -33.9 + k * step]) });
  }
  const g = H.buildGraph(lines), r = H.walkReach(g, [151, -33.9], 1200);
  assert.ok(r && r.dist.size > 50);
  const fc = H.reachSegments(g, r);
  assert.ok(fc.features.some(f => f.properties.min === 5) && fc.features.some(f => f.properties.min === 15));
  const t = H.nearestOnFoot(g, r, [{ name: 'Station', c: [151 + 3 * step, -33.9 + 4 * step] }]);
  assert.equal(t.name, 'Station');
  assert.ok(t.min >= 6 && t.min <= 10, `Manhattan ~650 m ≈ 8 min, got ${t.min}`);
  assert.equal(H.walkReach(g, [151.5, -33.5]), null); // tap far from any street
});

test('rent fit: suppression under 10 bonds, budget bands', () => {
  const row = { b2: [40, 800, 700, 900], b3: [5, 1000, 900, 1100] };
  assert.equal(H.rentFit(row, 2, 850).fit, 'fits');
  assert.equal(H.rentFit(row, 2, 750).fit, 'stretch');
  assert.equal(H.rentFit(row, 2, 600).fit, 'over');
  assert.equal(H.rentFit(row, 3, 2000).fit, 'unknown');
  assert.equal(H.rentFit(null, 2, 900).fit, 'unknown');
});

test('search box classifies input', () => {
  assert.equal(H.classifyQuery('ab').kind, 'short');
  assert.equal(H.classifyQuery('https://www.domain.com.au/9-edgar-street-tempe-nsw-2044-123').kind, 'link');
  assert.equal(H.classifyQuery('19 Brooklyn St Tempe').kind, 'address');
  assert.equal(H.classifyQuery('Brooklyn St').kind, 'street');
});

test('school zones and crime from the built files', () => {
  const S = JSON.parse(readFileSync(new URL('../dist/showhaus/data/schools-syd.json', import.meta.url)));
  const z = schoolsAt(S, [151.16226, -33.92167]).map(x => x.name);
  assert.ok(z.includes('Tempe PS') && z.includes('Tempe HS'), z.join(', '));
  assert.deepEqual(schoolsAt(S, [150.0, -35.5]), []);
  const Cr = JSON.parse(readFileSync(new URL('../dist/showhaus/data/crime-suburb.json', import.meta.url)));
  const c = crimeFor(Cr, 'Tempe');
  assert.ok(c.last12 > 0 && c.top.length);
  assert.equal(crimeFor(Cr, 'Nowhere Town'), null);
});

test('route: bad point is a 400, other paths pass through', async () => {
  assert.equal(await handleHud(new Request('https://showhaus.app/api/hunt/check'), {}), null);
  assert.equal((await handleHud(new Request('https://showhaus.app/api/hud/point?ll=0,0'), {})).status, 400);
  assert.equal((await handleHud(new Request('https://showhaus.app/api/hud/point?ll=151.2,-33.9', { method: 'POST' }), {})).status, 405);
});
