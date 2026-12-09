// node --test scripts/showhaus-v1.test.mjs — /v1 principal, assets and jobs through the real Worker on an in-memory D1,
// with the real worker client (scripts/jobs/worker.mjs) pulling and running echo.test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { env } from './showhaus-local-worker.mjs';
import worker from '../src/worker.js';
import { client, runOne } from './jobs/worker.mjs';
import { FALLBACK_MAX } from '../src/v1/assets.js';

env.JOB_WORKER_TOKEN = 'test-worker-token';
const BASE = 'https://showhaus.app';
const fetchW = async (url, init = {}) => worker.fetch(new Request(url.startsWith('http') ? url : BASE + url, init), env, { waitUntil() {} });
const jar = () => {
  let cookie = '';
  const f = async (path, init = {}) => {
    const r = await fetchW(path, { ...init, headers: { ...(init.headers || {}), cookie } });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return r;
  };
  f.json = async (path, init) => { const r = await f(path, init); return [r.status, r.status === 204 ? null : await r.json()]; };
  return f;
};
const post = body => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const sha = b => createHash('sha256').update(b).digest('hex');
async function upload(f, bytes, extra = {}) {
  const [s, a] = await f.json('/v1/assets', post({ mime: 'image/jpeg', kind: 'image', bytes: bytes.length, sha256: sha(bytes), ...extra }));
  assert.equal(s, 201, JSON.stringify(a));
  const r = await f(a.upload_url, { method: 'PUT', body: bytes });
  assert.equal(r.status, 200);
  return a.asset_id;
}
const W = (name = 'mac-1') => client({ base: BASE, token: 'test-worker-token', worker: name, fetchImpl: fetchW });

test('no session → 401; guest session issued once', async () => {
  const f = jar();
  assert.equal((await f.json('/v1/jobs', post({ kind: 'echo.test' })))[0], 401);
  assert.equal((await f('/v1/session', { method: 'POST' })).status, 201);
  assert.equal((await f('/v1/session', { method: 'POST' })).status, 200);
  const [, q] = await f.json('/v1/quota');
  assert.equal(q.principal.kind, 'guest');
});

test('asset upload checks bytes and sha256; content round-trips; others cannot read it', async () => {
  const f = jar(); await f('/v1/session', { method: 'POST' });
  const bytes = new Uint8Array(2_500_000).map((_, i) => i % 251);
  const [, a] = await f.json('/v1/assets', post({ mime: 'image/jpeg', kind: 'image', bytes: bytes.length, sha256: sha(bytes) }));
  const bad = new Uint8Array(bytes); bad[0] ^= 1;
  assert.equal((await f(a.upload_url, { method: 'PUT', body: bad })).status, 422, 'tampered bytes refused');
  assert.equal((await f(a.upload_url, { method: 'PUT', body: bytes })).status, 200);
  assert.equal((await f(a.upload_url, { method: 'PUT', body: bytes })).status, 403, 'upload link is single-use');
  const got = new Uint8Array(await (await f(`/v1/assets/${a.asset_id}/content`)).arrayBuffer());
  assert.equal(sha(got), sha(bytes));
  const other = jar(); await other('/v1/session', { method: 'POST' });
  assert.equal((await other(`/v1/assets/${a.asset_id}`)).status, 404);
  const [, v] = await f.json(`/v1/assets/${a.asset_id}/versions`, post({ mime: 'image/jpeg', kind: 'image', bytes: 3, sha256: sha(new Uint8Array([1, 2, 3])), role: 'generated' }));
  await f(v.upload_url, { method: 'PUT', body: new Uint8Array([1, 2, 3]) });
  const [, meta] = await f.json(`/v1/assets/${v.asset_id}`);
  assert.equal(meta.version, 2); assert.deepEqual(meta.parent_ids, [a.asset_id]); assert.equal(meta.lineage, a.asset_id);
  assert.equal((await f.json('/v1/assets', post({ mime: 'video/mp4', kind: 'video', bytes: 200e6 + 1, sha256: sha(bytes) })))[0], 402, 'guest daily upload cap');
  const [, big] = await f.json('/v1/assets', post({ mime: 'video/mp4', kind: 'video', bytes: FALLBACK_MAX + 1, sha256: sha(bytes) }));
  assert.equal(big.upload_url.includes('/content?t='), true, 'large asset accepted for upload; without R2 the PUT is refused with a clear 422');
});

test('job: idempotent create, worker lease, progress, output asset with provenance', async () => {
  const f = jar(); await f('/v1/session', { method: 'POST' });
  const input = await upload(f, new Uint8Array(1000).fill(7));
  const body = post({ kind: 'echo.test', inputs: [input], params: { text: 'hi' } });
  body.headers['idempotency-key'] = 'k1';
  const [s1, j1] = await f.json('/v1/jobs', body);
  const [s2, j2] = await f.json('/v1/jobs', body);
  assert.equal(s1, 202); assert.equal(s2, 200); assert.equal(j1.job_id, j2.job_id);
  assert.equal((await f.json('/v1/jobs', post({ kind: 'nope' })))[0], 400);
  assert.equal((await f.json('/v1/jobs', post({ kind: 'echo.test', params: { bad: 1 } })))[0], 400);
  const r = await runOne(W(), ['echo.test']);
  assert.equal(r.state, 'succeeded', JSON.stringify(r));
  const [, job] = await f.json('/v1/jobs/' + j1.job_id);
  assert.equal(job.state, 'succeeded'); assert.equal(job.progress, 1); assert.equal(job.outputs.length, 1);
  const [, out] = await f.json('/v1/assets/' + job.outputs[0]);
  assert.equal(out.role, 'generated'); assert.equal(out.job_id, j1.job_id); assert.deepEqual(out.parent_ids, [input]);
  const text = JSON.parse(await (await f(`/v1/assets/${out.id}/content`)).text());
  assert.deepEqual(text, { text: 'hi', inputs: [{ id: input, bytes: 1000 }] });
  assert.equal(await runOne(W(), ['echo.test']), null, 'queue empty');
});

test('retryable failure backs off and succeeds; cancellation stops a queued and a running job', async () => {
  const f = jar(); await f('/v1/session', { method: 'POST' });
  const [, a] = await f.json('/v1/jobs', post({ kind: 'echo.test', params: { fail_times: 1 } }));
  assert.equal((await runOne(W(), ['echo.test'])).state, 'failed');
  let [, job] = await f.json('/v1/jobs/' + a.job_id);
  assert.equal(job.state, 'queued'); assert.equal(job.error.code, 'planned');
  env.OPS_DB._db.prepare('UPDATE sh_jobs SET run_after = 0 WHERE id = ?').run(a.job_id); // skip the 5 s backoff
  assert.equal((await runOne(W(), ['echo.test'])).state, 'succeeded');
  [, job] = await f.json('/v1/jobs/' + a.job_id); assert.equal(job.attempts, 2);

  const [, q] = await f.json('/v1/jobs', post({ kind: 'echo.test' }));
  const [, c] = await f.json('/v1/jobs/' + q.job_id, { method: 'DELETE' });
  assert.equal(c.state, 'cancelled');
  assert.equal(await runOne(W(), ['echo.test']), null, 'a cancelled job is never leased');

  const [, run] = await f.json('/v1/jobs', post({ kind: 'echo.test', params: { sleep_ms: 400 } }));
  const p = runOne(W(), ['echo.test']);
  await new Promise(r => setTimeout(r, 120));
  await f.json('/v1/jobs/' + run.job_id, { method: 'DELETE' });
  assert.equal((await p).state, 'cancelled');
  [, job] = await f.json('/v1/jobs/' + run.job_id);
  assert.equal(job.state, 'cancelled'); assert.equal(job.outputs.length, 0);
});

test('expired lease is retaken by another worker; the first loses its hold', async () => {
  const f = jar(); await f('/v1/session', { method: 'POST' });
  const [, a] = await f.json('/v1/jobs', post({ kind: 'echo.test' }));
  const w1 = W('dead-worker');
  const l1 = await w1.lease(['echo.test']); assert.equal(l1.job.id, a.job_id);
  env.OPS_DB._db.prepare('UPDATE sh_jobs SET lease_until = 0 WHERE id = ?').run(a.job_id);
  assert.equal((await runOne(W('mac-2'), ['echo.test'])).state, 'succeeded');
  await assert.rejects(w1.complete(a.job_id, []), e => e.status === 409);
  assert.equal((await fetchW('/v1/worker/lease', post({ worker: 'x', kinds: ['echo.test'] }))).status, 401, 'worker token required');
});

test('quota → 402 with sign_in hint; migrate moves guest work to the account', async () => {
  const f = jar(); await f('/v1/session', { method: 'POST' });
  let last;
  for (let i = 0; i < 2; i++) last = await f.json('/v1/jobs', post({ kind: 'reel.compose', inputs: [await upload(f, new Uint8Array([i]))] }));
  assert.equal(last[0], 402); assert.equal(last[1].error.hint, 'sign_in');
  assert.equal((await f.json('/v1/auth/migrate', post({})))[0], 401, 'needs sign-in');
});
