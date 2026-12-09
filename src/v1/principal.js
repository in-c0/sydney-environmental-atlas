// Who is calling /v1: a signed-in account (existing sh_s session, src/ops/auth.js) or a guest.
//   POST /v1/session          → issues a guest cookie sh_g (random token, stored hashed); idempotent if one is valid
//   GET  /v1/quota            → { principal: {kind}, limits, used } for today (UTC)
//   POST /v1/auth/migrate     → moves the guest's assets and jobs to the signed-in account (needs both cookies)
// Guests exist so visitors can start without signing in; signing in never restarts their work.
import { db, sha256 } from '../ops/store.js';
import { currentUser, cookieOf } from '../ops/auth.js';

export const GUEST_COOKIE = 'sh_g', GUEST_DAYS = 30;
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sh_guests (token_h TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, created TEXT NOT NULL, exp INTEGER NOT NULL, migrated_to TEXT)`,
  `CREATE TABLE IF NOT EXISTS sh_quota (principal TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (principal, kind, day))`,
];
// Daily limits per job kind. `*` = any kind not listed. Reads are not metered.
export const LIMITS = {
  guest:   { '*': 5, 'echo.test': 50, 'object.segment': 20, 'object.reconstruct': 5, 'scene.relight': 30, 'reel.compose': 1, 'media.ingest': 5 },
  account: { '*': 50, 'echo.test': 500, 'object.segment': 200, 'object.reconstruct': 50, 'scene.relight': 300, 'reel.compose': 10, 'media.ingest': 50 },
};
export const UPLOAD_LIMITS = { guest: { bytes_per_day: 200e6 }, account: { bytes_per_day: 2e9 } };

let ready = null;
export async function vdb(env, extra = []) {
  const d = await db(env);
  if (!d) return null;
  if (!ready) ready = d.batch(SCHEMA.map(s => d.prepare(s))).catch(e => { ready = null; throw e; });
  await ready;
  for (const s of extra) await s(d);
  return d;
}
export function resetPrincipalForTests() { ready = null; }

const token = n => { const a = 'abcdefghijkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(n)); return Array.from(b, x => a[x % a.length]).join(''); };
export const j = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
export const err = (status, code, message, retryable = false, extra = {}) => j({ error: { code, message, retryable, ...extra } }, status);

async function guestOf(request, d) {
  const tok = cookieOf(request, GUEST_COOKIE);
  if (!tok) return null;
  const row = await d.prepare('SELECT id, migrated_to FROM sh_guests WHERE token_h = ? AND exp > ?').bind(await sha256(tok), Date.now()).first();
  return row || null;
}

// → { kind: 'account'|'guest', id: 'u:<id>'|'g:<id>' } or null (no cookie yet)
export async function principalOf(request, env, d) {
  const user = await currentUser(request, env).catch(() => null);
  if (user) return { kind: 'account', id: 'u:' + user.id };
  const g = await guestOf(request, d);
  if (g) return g.migrated_to ? { kind: 'account', id: g.migrated_to, via_guest: 'g:' + g.id } : { kind: 'guest', id: 'g:' + g.id };
  return null;
}

const today = () => new Date().toISOString().slice(0, 10);
export function limitFor(p, kind) { const L = LIMITS[p.kind]; return L[kind] ?? L['*']; }
// Counts one use of `kind`; false when today's limit is reached.
export async function spend(d, p, kind, n = 1) {
  const lim = limitFor(p, kind), day = today();
  const row = await d.prepare('SELECT n FROM sh_quota WHERE principal = ? AND kind = ? AND day = ?').bind(p.id, kind, day).first();
  if ((row?.n || 0) + n > lim) return false;
  await d.prepare('INSERT INTO sh_quota (principal, kind, day, n) VALUES (?,?,?,?) ON CONFLICT(principal, kind, day) DO UPDATE SET n = n + excluded.n')
    .bind(p.id, kind, day, n).run();
  return true;
}
export const quotaError = p => err(402, 'quota', p.kind === 'guest' ? 'Today\'s free limit is used up. Sign in to keep going; your work stays.' : 'Today\'s limit is used up.', false, { hint: p.kind === 'guest' ? 'sign_in' : null });

export async function handlePrincipal(request, env) {
  const path = new URL(request.url).pathname;
  if (!['/v1/session', '/v1/quota', '/v1/auth/migrate'].includes(path)) return null;
  const d = await vdb(env);
  if (!d) return err(503, 'unavailable', 'Not available here yet.', true);
  if (path === '/v1/session') {
    if (request.method !== 'POST') return err(405, 'method', 'POST only.');
    const p = await principalOf(request, env, d);
    if (p) return j({ principal: { kind: p.kind } });
    const tok = token(32), id = token(12);
    await d.prepare('INSERT INTO sh_guests (token_h, id, created, exp) VALUES (?,?,?,?)').bind(await sha256(tok), id, new Date().toISOString(), Date.now() + GUEST_DAYS * 864e5).run();
    return j({ principal: { kind: 'guest' } }, 201, { 'set-cookie': `${GUEST_COOKIE}=${tok}; Path=/; Max-Age=${GUEST_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` });
  }
  const p = await principalOf(request, env, d);
  if (!p) return err(401, 'no_session', 'Start a session first (POST /v1/session).');
  if (path === '/v1/quota') {
    const rows = (await d.prepare('SELECT kind, n FROM sh_quota WHERE principal = ? AND day = ?').bind(p.id, today()).all()).results;
    return j({ principal: { kind: p.kind }, limits: LIMITS[p.kind], used: Object.fromEntries(rows.map(r => [r.kind, r.n])) });
  }
  // migrate: needs a signed-in account and the guest cookie
  if (request.method !== 'POST') return err(405, 'method', 'POST only.');
  const user = await currentUser(request, env).catch(() => null);
  const g = await guestOf(request, d);
  if (!user) return err(401, 'sign_in', 'Sign in first.');
  if (!g) return j({ moved: { assets: 0, jobs: 0 } });
  const to = 'u:' + user.id, from = 'g:' + g.id;
  if (g.migrated_to && g.migrated_to !== to) return err(409, 'already_migrated', 'This guest session already belongs to another account.');
  const a = await d.prepare('UPDATE sh_assets SET owner = ? WHERE owner = ?').bind(to, from).run().catch(() => ({ meta: { changes: 0 } }));
  const b = await d.prepare('UPDATE sh_jobs SET principal = ? WHERE principal = ?').bind(to, from).run().catch(() => ({ meta: { changes: 0 } }));
  await d.prepare('UPDATE sh_guests SET migrated_to = ? WHERE id = ?').bind(to, g.id).run();
  return j({ moved: { assets: a.meta.changes, jobs: b.meta.changes } });
}
