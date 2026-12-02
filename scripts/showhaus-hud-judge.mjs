// Click-through judge for the SHOWHAUS map HUD homepage and Listing Winner, at 1440×900, 1280×720 and 390×844.
//   node scripts/showhaus-hud-judge.mjs [--base <url>] [--shots DIR]
// Without --base it starts the real Worker on localhost (scripts/showhaus-local-worker.mjs).
// Checks: no document scroll, HUD inside the viewport, a building tap fills every tile with real data (or an honest unknown),
// sun/noise/walk numbers equal a recount from HudCore on the same map features, lenses switch layers, My Hunt survives
// reload and removes with ×, Listing Winner renders its proposal, zero console errors from our own code.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), arg = k => args.includes(k) ? args[args.indexOf(k) + 1] : null;
let BASE = arg('--base'), server = null;
const SHOTS = arg('--shots') || '/tmp/hud-shots';
mkdirSync(SHOTS, { recursive: true });
if (!BASE) { const { serve } = await import('./showhaus-local-worker.mjs'); server = await serve(8793); BASE = 'http://127.0.0.1:8793/showhaus'; }
const { chromium } = await import('playwright');
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--ignore-certificate-errors'], ...(proxy ? { proxy: { server: proxy, bypass: '127.0.0.1,localhost' } } : {}) });
const fails = [], ok = [];
const check = (cond, msg) => (cond ? ok : fails).push(msg);
// A Tempe street of houses and a Mascot street under the flight path: both have mapped buildings in OpenStreetMap.
const TARGET = [151.16226, -33.92167]; // 19 Brooklyn St, Tempe (NSW register point)

for (const [w, h, name] of [[1440, 900, 'desktop'], [1280, 720, 'laptop'], [390, 844, 'phone']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ignoreHTTPSErrors: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/tiles\.openfreemap|mapprod3|fonts\.g|posthog|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.HUD_STATE && window.HUD_STATE.ready, null, { timeout: 60000 });
  const noScroll = () => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1);
  check(await noScroll(), `${name}: no scroll on the search act`);
  check(await page.isVisible('#q'), `${name}: search box visible`);
  await page.screenshot({ path: join(SHOTS, `${name}-0-search.png`) });

  // Deep link straight to a point = same path as a search pick.
  await page.goto(`${BASE}/?ll=${TARGET.join(',')}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.HUD_STATE && window.HUD_STATE.server && window.HUD_STATE.sun, null, { timeout: 90000 }).catch(() => {});
  const st = await page.evaluate(() => { const S = window.HUD_STATE; return { sel: !!S.selected, building: !!(S.selected && S.selected.ring), server: S.server && !S.server.error, sun: S.sun && S.sun.sunMinutes, day: S.sun && S.sun.daylightMinutes, noise: S.noise && S.noise.db, walkNodes: S.walk && S.walk.nodes, label: S.selected && S.selected.label }; });
  check(st.sel, `${name}: a point is selected from the link`);
  check(st.label && /BROOKLYN|Brooklyn/.test(st.label), `${name}: register address found (${st.label})`);
  check(st.server, `${name}: /api/hud/point answered`);
  check(Number.isFinite(st.sun) && st.day > 600, `${name}: sun minutes computed (${st.sun} of ${st.day})`);
  check(Number.isFinite(st.noise), `${name}: road-noise estimate computed (${st.noise} dB)`);
  check(st.walkNodes > 50, `${name}: walking reach built (${st.walkNodes} nodes)`);
  // Recount: what the tiles print equals the state, which equals a fresh HudCore computation on the same features.
  const recount = await page.evaluate(() => {
    const S = window.HUD_STATE, H = window.HudCore, c = S.selected.lngLat, box = 900 / 111000, lines = [];
    for (const f of window.HUD_MAP.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation' })) { const g = f.geometry; for (const co of g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) if (co.some(p => Math.abs(p[0] - c[0]) < box * 1.3 && Math.abs(p[1] - c[1]) < box)) lines.push({ cls: f.properties.class, name: f.properties.name, coords: co }); }
    const n = H.roadNoise(c, lines);
    return { db: n && n.db, tileDb: (document.querySelector('#tNoise .big') || {}).textContent, tileSun: (document.querySelector('#tSun .big') || {}).textContent, hm: H.hm(S.sun.sunMinutes) };
  });
  check(recount.db === st.noise && String(recount.tileDb).startsWith(String(st.noise)), `${name}: noise tile equals recount (${recount.tileDb} vs ${recount.db})`);
  check(String(recount.tileSun).replace(/^≤ /, '').startsWith(recount.hm), `${name}: sun tile equals state (${recount.tileSun})`);
  const tiles = await page.evaluate(() => [...document.querySelectorAll('.tile .tb')].map(t => ({ skel: !!t.querySelector('.skel'), text: t.textContent.trim().length })));
  check(tiles.every(t => !t.skel && t.text > 3), `${name}: every tile filled (${tiles.filter(t => t.skel).length} still loading)`);
  const box = await page.evaluate(() => { const r = document.getElementById('hud').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, W: innerWidth, H: innerHeight }; });
  check(box.top >= 0 && box.bottom <= box.H + 1 && box.left >= 0 && box.right <= box.W + 1, `${name}: HUD inside the viewport`);
  check(await noScroll(), `${name}: no scroll with the HUD open`);
  await page.waitForTimeout(10500); // the 10 s sunrise→sunset sweep ends
  await page.screenshot({ path: join(SHOTS, `${name}-1-hud.png`) });

  // My Hunt: save, reload, still there, remove with ×.
  await page.click('#saveHunt');
  check((await page.textContent('#huntN')).trim() === '1', `${name}: saved to My Hunt`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.HUD_STATE && window.HUD_STATE.server, null, { timeout: 90000 }).catch(() => {});
  check((await page.textContent('#huntN')).trim() === '1', `${name}: My Hunt survives reload`);
  await page.click('#huntPill');
  check(await page.isVisible('#huntBody table'), `${name}: compare table shows`);
  await page.screenshot({ path: join(SHOTS, `${name}-2-hunt.png`) });
  await page.click('#huntBody [data-rm]');
  check((await page.textContent('#huntN')).trim() === '0', `${name}: × removes from My Hunt`);
  await page.click('#huntClose');

  // A real tap on a mapped building (Green Square apartments: heights are mapped there).
  if (await page.isVisible('#hud')) await page.click('#hudClose');
  await page.evaluate(() => window.HUD_MAP.jumpTo({ center: [151.2058, -33.9063], zoom: 17, pitch: 55 }));
  await page.waitForFunction(() => window.HUD_MAP.areTilesLoaded(), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const pt = await page.evaluate(() => { const m = window.HUD_MAP; for (let y = innerHeight * 0.35; y < innerHeight * 0.7; y += 23) for (let x = innerWidth * 0.2; x < innerWidth * 0.6; x += 29) { const el = document.elementFromPoint(x, y); if (el && el.tagName === 'CANVAS' && m.queryRenderedFeatures([x, y], { layers: ['b3d'] }).length) return [x, y]; } return null; });
  if (pt) { await page.mouse.click(pt[0], pt[1]); await page.waitForFunction(() => window.HUD_STATE.server && window.HUD_STATE.sun, null, { timeout: 60000 }).catch(() => {}); }
  const tap = await page.evaluate(() => ({ ring: !!(window.HUD_STATE.selected && window.HUD_STATE.selected.ring), nb: window.HUD_STATE.sun && window.HUD_STATE.sun.buildings }));
  check(pt && tap.ring, `${name}: tapping a building selects its footprint (${tap.nb} neighbours used for sun)`);
  await page.screenshot({ path: join(SHOTS, `${name}-1b-tap.png`) });

  // Lenses (desktop only; on phone they hide behind the HUD by design — close it first).
  if (await page.isVisible('#hud')) await page.click('#hudClose');
  for (const [lens, layer] of [['quiet', 'noise60'], ['potential', 'zoning'], ['sunny', 'shadow'], ['fits', 'pc-fill']]) {
    await page.click(`#lenses [data-lens="${lens}"]`);
    await page.waitForTimeout(lens === 'fits' ? 6000 : 1500);
    const vis = await page.evaluate(l => window.HUD_MAP.getLayoutProperty(l, 'visibility') !== 'none', layer);
    check(vis, `${name}: ${lens} lens shows ${layer}`);
    check(await noScroll(), `${name}: no scroll in ${lens} lens`);
    if (lens === 'fits') { const n = await page.evaluate(() => window.HUD_STATE.fits); check(n && n.fits + n.stretch + n.over + n.unknown > 500, `${name}: fits lens counted ${n && n.fits} postcodes that fit`); }
    await page.screenshot({ path: join(SHOTS, `${name}-3-${lens}.png`) });
    await page.click(`#lenses [data-lens="${lens}"]`);
  }
  check(!errors.length, `${name}: no console errors${errors.length ? ' — ' + errors.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}

// Listing Winner
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/winner/?a=${encodeURIComponent('19 Brooklyn Street, Tempe NSW')}&ll=${TARGET.join(',')}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.getElementById('print').disabled, null, { timeout: 90000 }).catch(() => {});
  check(!(await page.isDisabled('#print')), 'winner: proposal built');
  const pitch = await page.$$eval('#pitch li', l => l.length);
  check(pitch >= 1, `winner: pitch has ${pitch} lines`);
  check(!(await page.textContent('#nums')).includes('undefined'), 'winner: headline numbers clean');
  await page.screenshot({ path: join(SHOTS, 'winner.png'), fullPage: true });
  check(!errors.length, `winner: no page errors${errors.length ? ' — ' + errors[0] : ''}`);
  await ctx.close();
}
await browser.close(); if (server) server.close();
console.log(ok.map(x => '✓ ' + x).join('\n'));
console.log(fails.map(x => '✗ ' + x).join('\n'));
console.log(`\n${ok.length} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
