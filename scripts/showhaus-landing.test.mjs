// Landing skeleton: config contract + timeline. node --test scripts/showhaus-landing.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { validateConfig, beatAt, sequenceAt, layoutFor, panelFromHash, mediaSrc } from '../dist/showhaus/landing/landing-core.mjs';
const cfg = JSON.parse(readFileSync(new URL('../dist/showhaus/landing/panels.json', import.meta.url)));
test('panels.json passes its own contract', () => assert.deepEqual(validateConfig(cfg), []));
test('no app is marked live unless it is D (the only end-to-end workflow today)', () =>
  assert.deepEqual(cfg.panels.filter(p => p.app.status === 'live').map(p => p.id), ['d']));
test('validator catches a broken config', () => {
  const bad = structuredClone(cfg); bad.panels[0].beats[1].at = 9; bad.panels[2].app = { status: 'partial' };
  assert.equal(validateConfig(bad).length, 2);
});
test('beats switch at 3 s and loop at 6 s', () => {
  const a = cfg.panels[0];
  assert.equal(beatAt(a, 0).index, 0); assert.equal(beatAt(a, 2.99).index, 0); assert.equal(beatAt(a, 3).index, 1); assert.equal(beatAt(a, 6.5).index, 0);
});
test('narrow A/B sequence is a 12 s cycle', () => {
  assert.equal(sequenceAt(cfg.panels, ['a', 'b'], 1).id, 'a'); assert.equal(sequenceAt(cfg.panels, ['a', 'b'], 7).id, 'b');
  assert.equal(sequenceAt(cfg.panels, ['a', 'b'], 12.1).id, 'a'); assert.equal(sequenceAt(cfg.panels, ['a', 'b'], 0).total, 12);
});
test('layout, deep links, media fallback', () => {
  assert.equal(layoutFor(899), 'narrow'); assert.equal(layoutFor(900), 'wide');
  assert.equal(panelFromHash('#c'), 'c'); assert.equal(panelFromHash('#p=e'), 'e'); assert.equal(panelFromHash('#z'), null);
  const p = { loop: { src: 'w.mp4', src_mobile: 'm.mp4' } };
  assert.equal(mediaSrc(p, 'narrow'), 'm.mp4'); assert.equal(mediaSrc(p, 'wide'), 'w.mp4'); assert.equal(mediaSrc({ loop: {} }, 'wide'), null);
});
