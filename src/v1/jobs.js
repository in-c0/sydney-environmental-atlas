// SHOWHAUS job engine (/v1/jobs): every heavy capability is an asynchronous job of a registered kind.
// Client side (guest or account):
//   POST   /v1/jobs {kind, inputs:[asset_id], params}   (Idempotency-Key header) → 202 {job_id}; same key → same job
//   GET    /v1/jobs/{id}                                → Job
//   GET    /v1/jobs/{id}/events                         → text/event-stream of Job until it ends (or ~25 s; reconnect)
//   DELETE /v1/jobs/{id}                                → cancels (queued: at once; running: the worker sees it on heartbeat)
//   GET    /v1/jobs?limit=                              → the caller's recent jobs
// Worker side (bearer JOB_WORKER_TOKEN; a Mac, a RunPod pod or any host pulls work, so compute can move without a contract change):
//   POST /v1/worker/lease {worker, kinds:[], lease_s}   → 200 {job} | 204. Takes the oldest due job; an expired lease is retaken.
//   POST /v1/worker/jobs/{id}/heartbeat {progress, stage}  → {cancel: bool}; extends the lease
//   POST /v1/worker/jobs/{id}/assets {mime, bytes, sha256, kind}  → {asset_id, upload_url}: an output owned by the job's caller
//   POST /v1/worker/jobs/{id}/complete {outputs:[asset_id]}
//   POST /v1/worker/jobs/{id}/fail {code, message, retryable}  → retried with backoff while attempts < max_attempts
import { sha256 } from '../ops/store.js';
import { vdb, principalOf, j, err, spend, quotaError } from './principal.js';
import { adb, createAsset, getAsset, canRead } from './assets.js';

// Registered kinds: what inputs and params each accepts. A kind not listed is refused (no silent catch-all).
export const KINDS = {
  'echo.test':          { inputs: [0, 4],  params: ['text', 'sleep_ms', 'fail_times'] },
  'media.ingest':       { inputs: [1, 64], params: [] },
  'media.encode':       { inputs: [1, 1],  params: ['format', 'size'] },
  'reel.compose':       { inputs: [1, 64], params: ['style', 'seconds', 'variations', 'music'] },
  'object.segment':     { inputs: [1, 1],  params: ['points', 'box'] },
  'object.reconstruct': { inputs: [2, 2],  params: [] },
  'object.relations':   { inputs: [1, 1],  params: [] },
  'object.replace':     { inputs: [1, 1],  params: ['object_id', 'catalog_item'] },
  'scene.reconstruct':  { inputs: [1, 400], params: ['hint_plan'] },
  'scene.relight':      { inputs: [1, 1],  params: ['time', 'date', 'lights'] },
  'scene.anchor':       { inputs: [2, 2],  params: ['pose'] },
  'scene.render':       { inputs: [1, 1],  params: ['camera_path', 'fps', 'size'] },
};
export const MAX_ATTEMPTS = 3, LEASE_DEFAULT_S = 60, LEASE_MAX_S = 600, BACKOFF_S = [5, 30, 120];
const END = ['succeeded', 'failed', 'cancelled'];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sh_jobs (id TEXT PRIMARY KEY, principal TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, progress REAL NOT NULL DEFAULT 0,
     stage TEXT, inputs TEXT NOT NULL, params TEXT NOT NULL, outputs TEXT NOT NULL DEFAULT '[]', error TEXT, idem TEXT, attempts INTEGER NOT NULL DEFAULT 0,
     max_attempts INTEGER NOT NULL, worker TEXT, lease_until INTEGER, run_after INTEGER NOT NULL, cancel_requested INTEGER NOT NULL DEFAULT 0,
     created TEXT NOT NULL, updated TEXT NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS sh_jobs_idem ON sh_jobs (principal, idem) WHERE idem IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS sh_jobs_due ON sh_jobs (state, kind, run_after)`,
  `CREATE INDEX IF NOT EXISTS sh_jobs_owner ON sh_jobs (principal, created)`,
];
let ready = null;
const schema = async d => { if (!ready) ready = d.batch(SCHEMA.map(s => d.prepare(s))).catch(e => { ready = null; throw e; }); await ready; };
const jdb = async env => { const d = await adb(env); if (d) await schema(d); return d; };
export function resetJobsForTests() { ready = null; }

const rid = () => { const a = 'abcdefghijkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(20)); return 'j_' + Array.from(b, x => a[x % a.length]).join(''); };
const iso = () => new Date().toISOString();

export function publicJob(r) {
  return { id: r.id, kind: r.kind, state: r.state, progress: r.progress, stage: r.stage || null, inputs: JSON.parse(r.inputs),
    params: JSON.parse(r.params), outputs: JSON.parse(r.outputs), error: r.error ? JSON.parse(r.error) : null,
    attempts: r.attempts, created: r.created, updated: r.updated };
}

export function validateJob(b) {
  const spec = KINDS[b.kind];
  if (!spec) return 'kind must be one of ' + Object.keys(KINDS).join(', ');
  const inputs = Array.isArray(b.inputs) ? b.inputs.map(String) : [];
  if (inputs.length < spec.inputs[0] || inputs.length > spec.inputs[1]) return `${b.kind} takes ${spec.inputs[0]}..${spec.inputs[1]} inputs`;
  const params = b.params && typeof b.params === 'object' ? b.params : {};
  const extra = Object.keys(params).filter(k => !spec.params.includes(k));
  if (extra.length) return `${b.kind} does not take params: ${extra.join(', ')}`;
  if (JSON.stringify(params).length > 20000) return 'params too large';
  return null;
}

async function workerOk(request, env) {
  const h = request.headers.get('authorization') || '';
  if (!env.JOB_WORKER_TOKEN || !h.startsWith('Bearer ')) return false;
  return (await sha256(h.slice(7))) === (await sha256(env.JOB_WORKER_TOKEN));
}

// Atomically hands the oldest due job of the given kinds to a worker. Queued jobs whose run_after has passed and running
// jobs whose lease expired are both due; a retaken expired lease counts as an attempt.
export async function lease(d, worker, kinds, leaseS) {
  const now = Date.now(), ks = kinds.filter(k => KINDS[k]);
  if (!ks.length) return null;
  const q = ks.map(() => '?').join(',');
  for (let tries = 0; tries < 3; tries++) {
    const cand = await d.prepare(`SELECT id, state, attempts, max_attempts FROM sh_jobs WHERE kind IN (${q}) AND cancel_requested = 0 AND
      ((state = 'queued' AND run_after <= ?) OR (state = 'running' AND lease_until < ?)) ORDER BY run_after, created LIMIT 1`).bind(...ks, now, now).first();
    if (!cand) return null;
    if (cand.state === 'running' && cand.attempts >= cand.max_attempts) {
      await d.prepare("UPDATE sh_jobs SET state = 'failed', error = ?, updated = ?, worker = NULL WHERE id = ? AND state = 'running'")
        .bind(JSON.stringify({ code: 'lease_lost', message: 'The worker stopped responding too many times.', retryable: false }), iso(), cand.id).run();
      continue;
    }
    const r = await d.prepare(`UPDATE sh_jobs SET state = 'running', worker = ?, lease_until = ?, attempts = attempts + 1, updated = ?
      WHERE id = ? AND ((state = 'queued' AND run_after <= ?) OR (state = 'running' AND lease_until < ?))`)
      .bind(worker, now + leaseS * 1000, iso(), cand.id, now, now).run();
    if (r.meta.changes === 1) return d.prepare('SELECT * FROM sh_jobs WHERE id = ?').bind(cand.id).first();
  }
  return null;
}

async function ownedRunning(d, id, worker) {
  const r = await d.prepare('SELECT * FROM sh_jobs WHERE id = ?').bind(id).first();
  return r && r.state === 'running' && r.worker === worker ? r : null;
}

async function handleWorker(request, env, d, path) {
  if (!(await workerOk(request, env))) return err(401, 'worker_auth', 'Worker token required.');
  const ia = path.match(/^\/v1\/worker\/assets\/(a_[a-z0-9]{20})$/);
  if (ia && request.method === 'GET') {
    // A worker may read an asset only while it holds a running job that takes it as input.
    const worker = String(request.headers.get('x-worker') || '');
    const held = await d.prepare("SELECT 1 FROM sh_jobs, json_each(sh_jobs.inputs) WHERE state = 'running' AND worker = ? AND json_each.value = ? LIMIT 1").bind(worker, ia[1]).first();
    const a = held ? await getAsset(d, ia[1]) : null;
    if (!a || a.state !== 'ready') return err(404, 'not_found', 'Not an input of a job this worker holds.');
    const { readContent } = await import('./assets.js');
    const body = await readContent(env, d, a);
    return body ? new Response(body, { headers: { 'content-type': a.mime } }) : err(500, 'missing_bytes', 'Stored bytes are missing.', true);
  }
  if (request.method !== 'POST') return err(405, 'method', 'POST only.');
  const b = await request.json().catch(() => ({}));
  const worker = String(b.worker || request.headers.get('x-worker') || '').slice(0, 80);
  if (!worker) return err(400, 'invalid', 'worker id is required.');
  if (path === '/v1/worker/lease') {
    const leaseS = Math.min(LEASE_MAX_S, Math.max(10, Number(b.lease_s) || LEASE_DEFAULT_S));
    const r = await lease(d, worker, Array.isArray(b.kinds) ? b.kinds.map(String) : [], leaseS);
    return r ? j({ job: { ...publicJob(r), principal: r.principal, lease_until: r.lease_until } }) : new Response(null, { status: 204 });
  }
  const m = path.match(/^\/v1\/worker\/jobs\/(j_[a-z0-9]{20})\/(heartbeat|assets|complete|fail)$/);
  if (!m) return err(404, 'not_found', 'Unknown worker route.');
  const [, id, act] = m, r = await ownedRunning(d, id, worker);
  if (!r) return err(409, 'not_leased', 'This worker does not hold the job (lease lost, cancelled or finished).');
  if (act === 'heartbeat') {
    const progress = Math.min(1, Math.max(0, Number(b.progress) || 0)), leaseS = Math.min(LEASE_MAX_S, Math.max(10, Number(b.lease_s) || LEASE_DEFAULT_S));
    await d.prepare('UPDATE sh_jobs SET progress = MAX(progress, ?), stage = ?, lease_until = ?, updated = ? WHERE id = ?')
      .bind(progress, b.stage ? String(b.stage).slice(0, 80) : r.stage, Date.now() + leaseS * 1000, iso(), id).run();
    if (r.cancel_requested) await d.prepare("UPDATE sh_jobs SET state = 'cancelled', worker = NULL, updated = ? WHERE id = ?").bind(iso(), id).run();
    return j({ cancel: !!r.cancel_requested });
  }
  if (act === 'assets') {
    const { validateMeta } = await import('./assets.js');
    const meta = { ...b, role: 'generated' }, bad = validateMeta(meta);
    if (bad) return err(400, 'invalid', bad);
    const { id: aid, upload } = await createAsset(d, r.principal, meta, { parent_ids: JSON.parse(r.inputs), job_id: id });
    return j({ asset_id: aid, upload_url: `/v1/assets/${aid}/content?t=${upload}` }, 201);
  }
  if (act === 'complete') {
    const outs = Array.isArray(b.outputs) ? b.outputs.map(String) : [];
    for (const o of outs) {
      const a = await getAsset(d, o);
      if (!a || a.job_id !== id || a.state !== 'ready') return err(400, 'invalid_output', `Output ${o} is not a finished asset of this job.`);
    }
    await d.prepare("UPDATE sh_jobs SET state = 'succeeded', progress = 1, outputs = ?, worker = NULL, lease_until = NULL, updated = ? WHERE id = ?")
      .bind(JSON.stringify(outs), iso(), id).run();
    return j({ ok: true });
  }
  // fail
  const e = { code: String(b.code || 'failed').slice(0, 40), message: String(b.message || 'The job failed.').slice(0, 400), retryable: !!b.retryable };
  if (e.retryable && r.attempts < r.max_attempts) {
    const wait = BACKOFF_S[Math.min(r.attempts - 1, BACKOFF_S.length - 1)];
    await d.prepare("UPDATE sh_jobs SET state = 'queued', worker = NULL, lease_until = NULL, run_after = ?, error = ?, updated = ? WHERE id = ?")
      .bind(Date.now() + wait * 1000, JSON.stringify(e), iso(), id).run();
    return j({ retry_in_s: wait });
  }
  await d.prepare("UPDATE sh_jobs SET state = 'failed', error = ?, worker = NULL, lease_until = NULL, updated = ? WHERE id = ?").bind(JSON.stringify(e), iso(), id).run();
  return j({ ok: true });
}

function events(d, id, owner) {
  const enc = new TextEncoder();
  let last = '';
  return new ReadableStream({
    async start(ctrl) {
      const until = Date.now() + 25e3;
      while (Date.now() < until) {
        const r = await d.prepare('SELECT * FROM sh_jobs WHERE id = ? AND principal = ?').bind(id, owner).first();
        if (!r) break;
        const s = JSON.stringify(publicJob(r));
        if (s !== last) { ctrl.enqueue(enc.encode(`event: job\ndata: ${s}\n\n`)); last = s; }
        if (END.includes(r.state)) break;
        await new Promise(res => setTimeout(res, 1000));
      }
      ctrl.close();
    },
  });
}

export async function handleJobs(request, env) {
  const url = new URL(request.url), path = url.pathname;
  if (!path.startsWith('/v1/jobs') && !path.startsWith('/v1/worker/')) return null;
  const d = await jdb(env);
  if (!d) return err(503, 'unavailable', 'Jobs are not available here yet.', true);
  if (path.startsWith('/v1/worker/')) return handleWorker(request, env, d, path);

  const p = await principalOf(request, env, d);
  if (!p) return err(401, 'no_session', 'Start a session first (POST /v1/session).');
  if (path === '/v1/jobs' && request.method === 'GET') {
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 20));
    const rows = (await d.prepare('SELECT * FROM sh_jobs WHERE principal = ? ORDER BY created DESC LIMIT ?').bind(p.id, limit).all()).results;
    return j({ jobs: rows.map(publicJob) });
  }
  if (path === '/v1/jobs' && request.method === 'POST') {
    const b = await request.json().catch(() => ({}));
    const bad = validateJob(b);
    if (bad) return err(400, 'invalid', bad);
    const idem = (request.headers.get('idempotency-key') || '').slice(0, 100) || null;
    if (idem) {
      const prev = await d.prepare('SELECT * FROM sh_jobs WHERE principal = ? AND idem = ?').bind(p.id, idem).first();
      if (prev) return j({ job_id: prev.id, job: publicJob(prev), replayed: true }, 200);
    }
    for (const a of b.inputs || []) {
      const row = await getAsset(d, String(a));
      if (!canRead(p, row)) return err(400, 'invalid_input', `Unknown input asset ${a}.`);
      if (row.state !== 'ready') return err(409, 'input_not_ready', `Input ${a} has not finished uploading.`, true);
    }
    if (!(await spend(d, p, b.kind))) return quotaError(p);
    const id = rid(), now = iso();
    await d.prepare(`INSERT INTO sh_jobs (id, principal, kind, state, inputs, params, idem, max_attempts, run_after, created, updated)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(id, p.id, b.kind, 'queued', JSON.stringify((b.inputs || []).map(String)), JSON.stringify(b.params || {}),
      idem, MAX_ATTEMPTS, Date.now(), now, now).run();
    return j({ job_id: id }, 202);
  }
  const m = path.match(/^\/v1\/jobs\/(j_[a-z0-9]{20})(\/events)?$/);
  if (!m) return err(404, 'not_found', 'Unknown job route.');
  const r = await d.prepare('SELECT * FROM sh_jobs WHERE id = ? AND principal = ?').bind(m[1], p.id).first();
  if (!r) return err(404, 'not_found', 'Unknown job.');
  if (m[2]) return new Response(events(d, r.id, p.id), { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
  if (request.method === 'DELETE') {
    if (END.includes(r.state)) return j(publicJob(r));
    if (r.state === 'queued') await d.prepare("UPDATE sh_jobs SET state = 'cancelled', cancel_requested = 1, updated = ? WHERE id = ?").bind(iso(), r.id).run();
    else await d.prepare('UPDATE sh_jobs SET cancel_requested = 1, updated = ? WHERE id = ?').bind(iso(), r.id).run();
    return j(publicJob(await d.prepare('SELECT * FROM sh_jobs WHERE id = ?').bind(r.id).first()));
  }
  if (request.method !== 'GET') return err(405, 'method', 'Not allowed.');
  return j(publicJob(r));
}
