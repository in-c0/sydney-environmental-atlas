// SHOWHAUS asset storage (/v1/assets). Every input and output is an immutable asset with provenance.
//   POST /v1/assets {mime, bytes, sha256, role, kind, parent_ids?, source?}  → 201 {asset_id, upload_url, expires}
//   PUT  /v1/assets/{id}/content?t=<upload token>   body = the bytes; checked against bytes + sha256 → {asset_id, state:'ready'}
//   GET  /v1/assets/{id}                            → Asset (owner only, or public)
//   GET  /v1/assets/{id}/content                    → bytes (owner only, or public)
//   POST /v1/assets/{id}/versions {…same as create} → a new asset whose parent is {id}, version = parent's + 1, same lineage
// Bytes live in R2 (binding ASSET_BUCKET) when it exists; otherwise in D1 chunks (sh_asset_chunks) up to FALLBACK_MAX, so
// development works before the bucket exists. Outputs never overwrite: a change is a new version.
import { sha256 } from '../ops/store.js';
import { vdb, principalOf, j, err, UPLOAD_LIMITS } from './principal.js';

export const FALLBACK_MAX = 25e6, CHUNK = 1_000_000, MAX_BYTES = 2e9, UPLOAD_TTL_MS = 3600e3;
export const KINDS = ['image', 'video', 'audio', 'plan', 'scene', 'object', 'mask', 'reel', 'frames', 'json', 'model'];
export const ROLES = ['original', 'generated', 'intermediate'];
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sh_assets (id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL,
     sha256 TEXT NOT NULL, role TEXT NOT NULL, lineage TEXT NOT NULL, version INTEGER NOT NULL, parent_ids TEXT NOT NULL, job_id TEXT,
     source TEXT, state TEXT NOT NULL, store TEXT, upload_h TEXT, upload_exp INTEGER, public INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sh_assets_owner ON sh_assets (owner, created)`,
  `CREATE TABLE IF NOT EXISTS sh_asset_chunks (id TEXT NOT NULL, seq INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (id, seq))`,
];
let ready = null;
const schema = async d => { if (!ready) ready = d.batch(SCHEMA.map(s => d.prepare(s))).catch(e => { ready = null; throw e; }); await ready; };
export const adb = env => vdb(env, [schema]);
export function resetAssetsForTests() { ready = null; }

const rid = (p, n = 20) => { const a = 'abcdefghijkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(n)); return p + Array.from(b, x => a[x % a.length]).join(''); };
const hexOf = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

export function publicAsset(a) {
  return { id: a.id, kind: a.kind, mime: a.mime, bytes: a.bytes, sha256: a.sha256, role: a.role, lineage: a.lineage, version: a.version,
    parent_ids: JSON.parse(a.parent_ids || '[]'), job_id: a.job_id || null, source: a.source ? JSON.parse(a.source) : null,
    state: a.state, created: a.created };
}

export function validateMeta(b) {
  const bytes = Number(b.bytes), hash = String(b.sha256 || '').toLowerCase();
  if (!(bytes > 0 && bytes <= MAX_BYTES)) return 'bytes must be 1..' + MAX_BYTES;
  if (!/^[0-9a-f]{64}$/.test(hash)) return 'sha256 must be 64 hex characters';
  if (!/^[a-z]+\/[a-z0-9.+-]+$/i.test(String(b.mime || ''))) return 'mime is required';
  if (!KINDS.includes(b.kind)) return 'kind must be one of ' + KINDS.join(', ');
  if (!ROLES.includes(b.role || 'original')) return 'role must be one of ' + ROLES.join(', ');
  if (b.source && (typeof b.source !== 'object' || (b.source.url && !/^https?:\/\//.test(b.source.url)))) return 'source must be {url, licence, fetched}';
  return null;
}

// Used by the job engine too: register an asset row (state 'pending' until bytes arrive, or 'ready' when written here).
export async function createAsset(d, owner, b, { lineage, version = 1, parent_ids = [], job_id = null } = {}) {
  const id = rid('a_'), up = rid('', 32), now = new Date().toISOString();
  await d.prepare(`INSERT INTO sh_assets (id, owner, kind, mime, bytes, sha256, role, lineage, version, parent_ids, job_id, source, state, upload_h, upload_exp, created)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, owner, b.kind, b.mime, Number(b.bytes), String(b.sha256).toLowerCase(), b.role || 'original',
    lineage || id, version, JSON.stringify(parent_ids), job_id, b.source ? JSON.stringify(b.source) : null, 'pending', await sha256(up), Date.now() + UPLOAD_TTL_MS, now).run();
  return { id, upload: up };
}

export async function writeContent(env, d, a, buf) {
  if (buf.byteLength !== a.bytes) return 'bytes do not match: got ' + buf.byteLength + ', expected ' + a.bytes;
  const got = hexOf(await crypto.subtle.digest('SHA-256', buf));
  if (got !== a.sha256) return 'sha256 does not match';
  if (env.ASSET_BUCKET) {
    await env.ASSET_BUCKET.put('assets/' + a.id, buf, { httpMetadata: { contentType: a.mime }, sha256: a.sha256 });
    await d.prepare("UPDATE sh_assets SET state = 'ready', store = 'r2', upload_h = NULL WHERE id = ?").bind(a.id).run();
  } else {
    if (a.bytes > FALLBACK_MAX) return 'storage bucket not configured; the fallback holds at most ' + FALLBACK_MAX + ' bytes';
    const u8 = new Uint8Array(buf);
    for (let i = 0, seq = 0; i < u8.length; i += CHUNK, seq++)
      await d.prepare('INSERT OR REPLACE INTO sh_asset_chunks (id, seq, data) VALUES (?,?,?)').bind(a.id, seq, u8.slice(i, i + CHUNK)).run();
    await d.prepare("UPDATE sh_assets SET state = 'ready', store = 'd1', upload_h = NULL WHERE id = ?").bind(a.id).run();
  }
  return null;
}

export async function readContent(env, d, a) {
  if (a.store === 'r2') { const o = await env.ASSET_BUCKET?.get('assets/' + a.id); return o ? o.body : null; }
  const rows = (await d.prepare('SELECT data FROM sh_asset_chunks WHERE id = ? ORDER BY seq').bind(a.id).all()).results;
  if (!rows.length) return null;
  const parts = rows.map(r => r.data instanceof Uint8Array ? r.data : new Uint8Array(r.data));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export const getAsset = (d, id) => d.prepare('SELECT * FROM sh_assets WHERE id = ?').bind(id).first();
export const canRead = (p, a) => a && (a.public || (p && a.owner === p.id));

async function uploadedToday(d, owner) {
  const since = new Date(Date.now() - 864e5).toISOString();
  return (await d.prepare("SELECT COALESCE(SUM(bytes),0) AS n FROM sh_assets WHERE owner = ? AND created > ? AND role = 'original'").bind(owner, since).first()).n;
}

export async function handleAssets(request, env) {
  const url = new URL(request.url), m = url.pathname.match(/^\/v1\/assets(?:\/(a_[a-z0-9]{20}))?(?:\/(content|versions))?$/);
  if (!m) return null;
  const d = await adb(env);
  if (!d) return err(503, 'unavailable', 'Storage is not available here yet.', true);
  const [, id, sub] = m, p = await principalOf(request, env, d);

  if (!id && request.method === 'POST' || sub === 'versions' && request.method === 'POST') {
    if (!p) return err(401, 'no_session', 'Start a session first (POST /v1/session).');
    const b = await request.json().catch(() => ({}));
    const bad = validateMeta(b);
    if (bad) return err(400, 'invalid', bad);
    if ((b.role || 'original') === 'original' && (await uploadedToday(d, p.id)) + Number(b.bytes) > UPLOAD_LIMITS[p.kind].bytes_per_day)
      return err(402, 'quota', 'Upload limit for today reached.', false, { hint: p.kind === 'guest' ? 'sign_in' : null });
    let opts = {};
    if (sub === 'versions') {
      const parent = await getAsset(d, id);
      if (!parent || parent.owner !== p.id) return err(404, 'not_found', 'Unknown asset.');
      const top = await d.prepare('SELECT MAX(version) AS v FROM sh_assets WHERE lineage = ?').bind(parent.lineage).first();
      opts = { lineage: parent.lineage, version: (top?.v || parent.version) + 1, parent_ids: [parent.id] };
    } else if (Array.isArray(b.parent_ids)) {
      for (const pid of b.parent_ids) { const pa = await getAsset(d, String(pid)); if (!canRead(p, pa)) return err(400, 'invalid', 'Unknown parent ' + pid); }
      opts = { parent_ids: b.parent_ids.map(String) };
    }
    const { id: aid, upload } = await createAsset(d, p.id, b, opts);
    return j({ asset_id: aid, upload_url: `/v1/assets/${aid}/content?t=${upload}`, expires: new Date(Date.now() + UPLOAD_TTL_MS).toISOString() }, 201);
  }
  if (!id) return err(405, 'method', 'POST to create an asset.');
  const a = await getAsset(d, id);

  if (sub === 'content' && request.method === 'PUT') {
    const t = url.searchParams.get('t') || '';
    if (!a || a.state !== 'pending' || !a.upload_h || a.upload_h !== await sha256(t)) return err(403, 'upload_denied', 'Upload link is not valid.');
    if (a.upload_exp < Date.now()) return err(410, 'upload_expired', 'Upload link expired; create the asset again.', true);
    const bad = await writeContent(env, d, a, await request.arrayBuffer());
    if (bad) return err(422, 'integrity', bad);
    return j({ asset_id: a.id, state: 'ready' });
  }
  if (request.method !== 'GET') return err(405, 'method', 'Not allowed.');
  if (!canRead(p, a)) return err(404, 'not_found', 'Unknown asset.');
  if (sub === 'content') {
    if (a.state !== 'ready') return err(409, 'not_ready', 'Upload has not finished.', true);
    const body = await readContent(env, d, a);
    if (!body) return err(500, 'missing_bytes', 'Stored bytes are missing.', true);
    return new Response(body, { headers: { 'content-type': a.mime, 'content-length': String(a.bytes), etag: '"' + a.sha256 + '"', 'cache-control': 'private, max-age=31536000, immutable' } });
  }
  return j(publicAsset(a));
}
