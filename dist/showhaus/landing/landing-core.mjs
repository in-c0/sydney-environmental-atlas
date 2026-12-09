// Pure landing logic (no DOM): config validation and the loop timeline. Shared by landing.js and the node tests.
export const IDS = ['a', 'b', 'c', 'd', 'e'];
export const STATUSES = ['live', 'partial', 'not_ready'];
export const WIDE_MIN = 900;

export function validateConfig(cfg) {
  const errs = [], ps = cfg?.panels || [];
  const ids = ps.map(p => p.id);
  if (JSON.stringify(ids) !== JSON.stringify(IDS)) errs.push(`panels must be ${IDS.join(',')} in order, got ${ids.join(',')}`);
  for (const p of ps) {
    const at = `panel ${p.id}`;
    if (!p.title) errs.push(`${at}: title`);
    if (!(p.loop && p.loop.seconds > 0)) errs.push(`${at}: loop.seconds`);
    const beats = p.beats || [];
    if (beats.length < 1) errs.push(`${at}: beats`);
    beats.forEach((b, i) => {
      if (!(b.at >= 0 && b.at < (p.loop?.seconds || 0))) errs.push(`${at}: beat ${i} at=${b.at} outside the loop`);
      if (i && b.at <= beats[i - 1].at) errs.push(`${at}: beats out of order`);
      if (!['input', 'output'].includes(b.kind)) errs.push(`${at}: beat ${i} kind`);
    });
    if (!STATUSES.includes(p.app?.status)) errs.push(`${at}: app.status`);
    if (!p.cta?.href || !p.cta?.label) errs.push(`${at}: cta`);
    if (p.app?.status !== 'live' && !p.app?.note) errs.push(`${at}: a ${p.app?.status} app needs app.note saying what works`);
    for (const k of ['src', 'src_mobile', 'poster']) if (p.loop?.[k] != null && typeof p.loop[k] !== 'string') errs.push(`${at}: loop.${k}`);
  }
  for (const id of cfg?.mobile_sequence || []) if (!IDS.includes(id)) errs.push(`mobile_sequence: unknown ${id}`);
  return errs;
}

// Which beat is showing t seconds into a panel's loop.
export function beatAt(panel, t) {
  const s = panel.loop.seconds, x = ((t % s) + s) % s;
  let idx = 0;
  panel.beats.forEach((b, i) => { if (b.at <= x) idx = i; });
  return { index: idx, local: x, progress: x / s };
}

// Narrow screens: one slot plays the sequence (A then B) back to back. Returns the panel showing at time t.
export function sequenceAt(panels, seq, t) {
  const list = seq.map(id => panels.find(p => p.id === id));
  const total = list.reduce((n, p) => n + p.loop.seconds, 0);
  let x = ((t % total) + total) % total;
  for (const p of list) {
    if (x < p.loop.seconds) return { id: p.id, ...beatAt(p, x), total };
    x -= p.loop.seconds;
  }
  return { id: list[0].id, ...beatAt(list[0], 0), total };
}

export const layoutFor = w => (w >= WIDE_MIN ? 'wide' : 'narrow');
export function panelFromHash(hash) { const m = /^#(?:p=)?([a-e])$/.exec(hash || ''); return m ? m[1] : null; }
export const mediaSrc = (p, layout) => (layout === 'narrow' && p.loop.src_mobile) || p.loop.src || null;
