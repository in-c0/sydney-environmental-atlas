// SHOWHAUS job worker: pulls jobs from /v1/worker/lease and runs the handler for their kind. Runs anywhere with network
// access (this Mac, a RunPod pod); compute moves without changing the job contract.
//   SHOWHAUS_BASE=https://showhaus.app JOB_WORKER_TOKEN=… node scripts/jobs/worker.mjs [--kinds echo.test,media.encode] [--once]
// Handlers live in scripts/jobs/handlers/<kind>.mjs and export `async run(job, ctx)` returning output asset ids. ctx gives
//   ctx.input(assetId) → Uint8Array, ctx.output({mime, kind, bytes: Uint8Array}) → asset id, ctx.progress(p, stage),
//   ctx.cancelled() → bool (checked on every heartbeat). Throw {retryable:true} to retry with backoff.
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';

const args = process.argv.slice(2), arg = k => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const BASE = (process.env.SHOWHAUS_BASE || 'http://127.0.0.1:8787').replace(/\/$/, '');
const TOKEN = process.env.JOB_WORKER_TOKEN;
const WORKER = process.env.JOB_WORKER_ID || `${hostname()}-${process.pid}`;
const HANDLERS = join(dirname(fileURLToPath(import.meta.url)), 'handlers');
const KINDS = (arg('--kinds') || 'echo.test').split(',').filter(k => existsSync(join(HANDLERS, k + '.mjs')));
const ONCE = args.includes('--once'), LEASE_S = 60, HEARTBEAT_MS = 15e3, IDLE_MS = 3000;

export function client({ base = BASE, token = TOKEN, worker = WORKER, fetchImpl = fetch } = {}) {
  const call = async (path, body, method = 'POST') => {
    const r = await fetchImpl(base + path, { method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', 'x-worker': worker },
      body: body === undefined ? undefined : JSON.stringify({ worker, ...body }) });
    if (r.status === 204) return null;
    const t = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(t.error?.message || 'HTTP ' + r.status), { status: r.status, code: t.error?.code });
    return t;
  };
  return {
    lease: kinds => call('/v1/worker/lease', { kinds, lease_s: LEASE_S }),
    heartbeat: (id, progress, stage) => call(`/v1/worker/jobs/${id}/heartbeat`, { progress, stage, lease_s: LEASE_S }),
    complete: (id, outputs) => call(`/v1/worker/jobs/${id}/complete`, { outputs }),
    fail: (id, e) => call(`/v1/worker/jobs/${id}/fail`, { code: e.code || 'handler_error', message: String(e.message || e).slice(0, 400), retryable: !!e.retryable }),
    async output(id, { mime, kind, bytes }) {
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const a = await call(`/v1/worker/jobs/${id}/assets`, { mime, kind, bytes: bytes.length, sha256 });
      const r = await fetchImpl(base + a.upload_url, { method: 'PUT', body: bytes });
      if (!r.ok) throw new Error('upload failed: HTTP ' + r.status);
      return a.asset_id;
    },
    // Inputs are read with the worker token through the job's own lease (owner check happens on the asset route via the job).
    async input(assetId) {
      const r = await fetchImpl(`${base}/v1/worker/assets/${assetId}`, { headers: { authorization: 'Bearer ' + token, 'x-worker': worker } });
      if (!r.ok) throw new Error('input read failed: HTTP ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    },
  };
}

export async function runOne(c, kinds, load = k => import(pathToFileURL(join(HANDLERS, k + '.mjs')).href)) {
  const leased = await c.lease(kinds);
  if (!leased) return null;
  const job = leased.job;
  let cancelled = false, progress = 0, stage = 'started';
  const beat = async () => { try { cancelled = (await c.heartbeat(job.id, progress, stage)).cancel || cancelled; } catch (e) { if (e.status === 409) cancelled = true; } };
  const timer = setInterval(beat, HEARTBEAT_MS);
  try {
    const h = await load(job.kind);
    const outputs = await h.run(job, {
      input: id => c.input(id),
      output: o => c.output(job.id, o),
      progress: async (p, s) => { progress = p; stage = s || stage; await beat(); },
      cancelled: () => cancelled,
    });
    if (cancelled) return { id: job.id, state: 'cancelled' };
    await c.complete(job.id, outputs || []);
    return { id: job.id, state: 'succeeded' };
  } catch (e) {
    if (cancelled) return { id: job.id, state: 'cancelled' };
    await c.fail(job.id, e).catch(() => {});
    return { id: job.id, state: 'failed', error: String(e.message || e) };
  } finally { clearInterval(timer); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!TOKEN) { console.error('JOB_WORKER_TOKEN is not set'); process.exit(2); }
  if (!KINDS.length) { console.error('no handler for the requested kinds in scripts/jobs/handlers/'); process.exit(2); }
  const c = client();
  console.log(`worker ${WORKER} → ${BASE} kinds=${KINDS.join(',')}`);
  for (;;) {
    const r = await runOne(c, KINDS).catch(e => ({ state: 'error', error: e.message }));
    if (r) console.log(new Date().toISOString(), JSON.stringify(r));
    if (ONCE) break;
    if (!r || r.state === 'error') await new Promise(res => setTimeout(res, IDLE_MS));
  }
}
