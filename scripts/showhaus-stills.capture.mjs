// Step 1 of the still pictures: the stored picture of every room view, 16:9 and tall, 4 % wider than the app's camera so that step 2 can trim its edges.
// PLAYWRIGHT=<playwright-core dir> node scripts/showhaus-stills.capture.mjs <base> <out>
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core'); const [base, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] });
for (const slug of ['buildtec-erina', 'buildtec-avalon']) for (const [tag, w, h] of [['wide', 1536, 864], ['tall', 576, 1024]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: tag === 'tall' ? 1.5 : 1, reducedMotion: 'reduce' })).newPage();
  await p.addInitScript(() => localStorage.setItem('showhaus.canvas.stills', '0')); await p.goto(`${base}/showhaus/canvas/?debug&home=${slug}`); await p.waitForFunction(() => window.__canvas?.home?.bakedReady, null, { timeout: 120000 });
  await p.addStyleTag({ content: '#top,#left,#right,#orient,#actions,#panel,#toast,#marks,#cover{visibility:hidden!important}' });
  const n = await p.evaluate(() => __canvas.state.plan.views.length);
  for (let i = 0; i < n; i++) { await p.evaluate(i => __canvas.act.room(__canvas.state.plan.views[i]), i); await p.evaluate(f => __canvas.act.fov(f), tag === 'tall' ? 84.15 / 1.28 : 66.03); await p.waitForTimeout(700); const fov = await p.evaluate(() => __canvas.home.pose.fov); await p.screenshot({ path: `${out}/${slug}-${i}-${tag}.png` }); console.log(slug, i, tag, fov); } }
await b.close();
