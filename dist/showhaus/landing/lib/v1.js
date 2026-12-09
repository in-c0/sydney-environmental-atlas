// SHOWHAUS client SDK: the only way landing and app pages talk to the backend. Mirrors showhaus/contracts/engines.contract.yaml.
// UI code never builds /v1 URLs itself, so a redesign never touches the wire format.
export class ApiError extends Error {
  constructor(status, body) {
    const e = body?.error;
    super(typeof e === 'string' ? e : e?.message || 'HTTP ' + status);
    this.status = status; this.code = typeof e === 'object' ? e.code : null; this.retryable = !!e?.retryable; this.hint = e?.hint || null;
  }
}
async function call(path, { method = 'GET', body, headers = {} } = {}) {
  const r = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json', ...headers } : headers, body: body ? JSON.stringify(body) : undefined });
  const data = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, data);
  return data;
}

let sessionP = null;
export const session = () => (sessionP ??= call('/v1/session', { method: 'POST' }).catch(e => { sessionP = null; throw e; }));
export const quota = async () => { await session(); return call('/v1/quota'); };

export async function sha256Hex(blob) {
  const buf = await blob.arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function kindOf(file) {
  const t = file.type || '';
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('audio/')) return 'audio';
  if (/plan|floor/i.test(file.name || '')) return 'plan';
  if (t.startsWith('image/')) return 'image';
  if (t === 'application/json') return 'json';
  return 'image';
}

// Upload one File/Blob as an original asset. onProgress(0..1). Resolves to the asset record.
export async function upload(file, { kind = kindOf(file), source = null, onProgress = () => {} } = {}) {
  await session();
  onProgress(0);
  const meta = { mime: file.type || 'application/octet-stream', kind, bytes: file.size, sha256: await sha256Hex(file), role: 'original', ...(source ? { source } : {}) };
  const a = await call('/v1/assets', { method: 'POST', body: meta });
  await new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open('PUT', a.upload_url);
    x.upload.onprogress = e => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? ok() : fail(new ApiError(x.status, JSON.parse(x.responseText || 'null'))));
    x.onerror = () => fail(new ApiError(0, { error: { message: 'Network error during upload', retryable: true } }));
    x.send(file);
  });
  onProgress(1);
  return asset(a.asset_id);
}
export const asset = id => call(`/v1/assets/${id}`);
export const assetUrl = id => `/v1/assets/${id}/content`;

export const jobs = {
  async create(kind, inputs = [], params = {}, idempotencyKey = crypto.randomUUID()) {
    await session();
    return call('/v1/jobs', { method: 'POST', body: { kind, inputs, params }, headers: { 'idempotency-key': idempotencyKey } });
  },
  get: id => call(`/v1/jobs/${id}`),
  list: (limit = 20) => call(`/v1/jobs?limit=${limit}`),
  cancel: id => call(`/v1/jobs/${id}`, { method: 'DELETE' }),
  // Calls onUpdate(job) on every change until the job ends. Uses SSE, reconnects, falls back to polling. Returns stop().
  watch(id, onUpdate) {
    let stopped = false, es = null, timer = null, last = '';
    const END = ['succeeded', 'failed', 'cancelled'];
    const emit = j => { const s = JSON.stringify(j); if (s !== last) { last = s; onUpdate(j); } if (END.includes(j.state)) stop(); };
    const poll = async () => { if (stopped) return; try { emit(await jobs.get(id)); } catch { /* keep trying */ } if (!stopped) timer = setTimeout(poll, 2000); };
    const open = () => {
      if (stopped) return;
      if (!('EventSource' in window)) return poll();
      es = new EventSource(`/v1/jobs/${id}/events`);
      es.addEventListener('job', e => emit(JSON.parse(e.data)));
      es.onerror = () => { es.close(); if (!stopped) timer = setTimeout(open, 1000); }; // server closes every ~25 s; reopen
    };
    function stop() { stopped = true; es?.close(); clearTimeout(timer); }
    open();
    return stop;
  },
};

export const find = (q, limit = 12) => call(`/api/find?q=${encodeURIComponent(q)}&limit=${limit}`);
export const local = (suburb, topic) => call(`/api/local?suburb=${encodeURIComponent(suburb)}${topic ? '&topic=' + encodeURIComponent(topic) : ''}`);
export const panels = () => fetch(new URL('../panels.json', import.meta.url)).then(r => r.json());
export const track = (name, props) => { try { window.SH?.track(name, props); } catch { /* never breaks the page */ } };
