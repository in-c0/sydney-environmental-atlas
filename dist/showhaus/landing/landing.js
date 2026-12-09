// Landing renderer. Reads panels.json, builds the five panels, runs the loops, opens the expanded sheet.
// Layout (wide/narrow) is CSS; this file only decides which A/B panel is active on narrow screens and drives the timeline.
// Footage drops in by setting loop.src / expanded.src in panels.json; with no footage the storyboard runs on the same clock.
import { validateConfig, beatAt, sequenceAt, layoutFor, panelFromHash, mediaSrc } from './landing-core.mjs';

const $ = (s, el = document) => el.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
};
const track = (name, props) => { try { window.SH?.track(name, props); } catch { /* analytics never breaks the page */ } };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const STATUS_TEXT = { live: 'Works now', partial: 'Partly available', not_ready: 'Not available yet' };

function panelEl(p) {
  const board = h('div', { class: 'board', 'aria-hidden': 'true' },
    p.beats.map((b, i) => h('div', { class: 'beat', 'data-kind': b.kind, 'data-i': i },
      h('span', { class: 'beat-tag' }, `${String(b.at).padStart(2, '0')}–${String((p.beats[i + 1]?.at ?? p.loop.seconds)).padStart(2, '0')}s · ${b.kind}`),
      h('span', { class: 'beat-cap' }, b.caption))));
  const el = h('div', { class: 'panel', 'data-id': p.id, role: 'button', tabindex: '0', 'aria-haspopup': 'dialog',
    'aria-label': `${p.title}. ${STATUS_TEXT[p.app.status]}. Open the full demo.` },
    h('div', { class: 'media' }, board),
    h('div', { class: 'progress', 'aria-hidden': 'true' }, h('i')),
    h('div', { class: 'overlay' },
      h('div', {}, h('div', { class: 'p-kicker' }, p.kicker), h('h2', { class: 'p-title' }, p.title)),
      h('span', { class: 'chip', 'data-status': p.app.status }, STATUS_TEXT[p.app.status])));
  el._p = p;
  return el;
}

// Swap the storyboard for footage when the panel has a source for this layout. The video owns timing then.
function mountMedia(el, layout) {
  const p = el._p, src = mediaSrc(p, layout), box = $('.media', el);
  const cur = $('video', box);
  if (!src) { cur?.remove(); return null; }
  if (cur && cur.dataset.src === src) return cur;
  cur?.remove();
  const v = h('video', { muted: true, playsinline: true, loop: true, preload: 'metadata', poster: p.loop.poster, 'data-src': src, 'aria-hidden': 'true' });
  v.muted = true; v.src = src;
  box.prepend(v);
  $('.board', el).hidden = true;
  return v;
}

function showBeat(el, i, progress) {
  el.querySelectorAll('.beat').forEach(b => b.classList.toggle('is-on', Number(b.dataset.i) === i));
  const bar = $('.progress > i', el); if (bar) bar.style.width = (progress * 100).toFixed(2) + '%';
}

export async function boot(root = document) {
  const cfg = await fetch(new URL('panels.json', import.meta.url)).then(r => r.json());
  const errs = validateConfig(cfg);
  if (errs.length) { console.error('panels.json:', errs); $('#fold', root).textContent = 'Configuration error.'; return; }
  const byId = Object.fromEntries(cfg.panels.map(p => [p.id, p]));
  const els = Object.fromEntries(cfg.panels.map(p => [p.id, panelEl(p)]));
  $('.slot-ab', root).append(els.a, els.b);
  $('.slot-c', root).append(els.c);
  $('#band-d', root).append(els.d);
  $('#band-e', root).append(els.e);

  // nav
  $('.nav', root).append(...cfg.nav.map(n => n.href ? h('a', { href: n.href }, n.label)
    : h('button', { type: 'button', onclick: () => window.SH?.canSignIn ? window.SH.openSignIn() : location.assign('../pro/') }, n.label)));

  // visibility: only panels on screen run (D and E start when scrolled into view)
  const visible = new Set();
  const io = new IntersectionObserver(es => es.forEach(e => {
    const id = e.target.dataset.id;
    if (e.isIntersecting) visible.add(id); else visible.delete(id);
    const v = $('video', e.target); if (v) e.isIntersecting && !reduced.matches ? v.play().catch(() => {}) : v.pause();
  }), { threshold: 0.35 });
  Object.values(els).forEach(el => io.observe(el));

  // clock: one per panel, started when it first becomes visible, so D/E begin at 0 when reached
  const started = {}, t0 = performance.now();
  let layout = layoutFor(innerWidth);
  const remount = () => { layout = layoutFor(innerWidth); Object.values(els).forEach(el => mountMedia(el, layout)); };
  remount();
  addEventListener('resize', () => { if (layoutFor(innerWidth) !== layout) remount(); });

  if (layout === 'narrow') { els[cfg.mobile_sequence[0]].classList.add('is-active'); showBeat(els[cfg.mobile_sequence[0]], 0, 0); }
  for (const p of cfg.panels) showBeat(els[p.id], 0, 0);
  function frame(now) {
    const secs = id => (now - (started[id] ??= now)) / 1000;
    if (layout === 'narrow') {
      const s = sequenceAt(cfg.panels, cfg.mobile_sequence, (now - t0) / 1000);
      for (const id of cfg.mobile_sequence) {
        const on = id === s.id;
        if (els[id].classList.contains('is-active') !== on) {
          els[id].classList.toggle('is-active', on);
          els[id].setAttribute('aria-hidden', on ? 'false' : 'true');
          els[id].tabIndex = on ? 0 : -1;
          const v = $('video', els[id]); if (v) { if (on) { v.currentTime = 0; v.play().catch(() => {}); } else v.pause(); }
        }
      }
      if (!$('video', els[s.id])) showBeat(els[s.id], s.index, s.progress);
    } else {
      for (const id of cfg.mobile_sequence) { els[id].classList.add('is-active'); els[id].removeAttribute('aria-hidden'); els[id].tabIndex = 0; }
    }
    for (const id of visible) {
      if (layout === 'narrow' && cfg.mobile_sequence.includes(id)) continue;
      const el = els[id]; if ($('video', el)) continue;
      const b = beatAt(byId[id], secs(id)); showBeat(el, b.index, b.progress);
    }
    if (!reduced.matches) requestAnimationFrame(frame);
  }
  if (reduced.matches) Object.values(els).forEach(el => el.querySelectorAll('.beat').forEach(b => b.classList.add('is-on')));
  else requestAnimationFrame(frame);

  // open the sheet: click, Enter/Space, or #a..#e in the address
  const sheet = buildSheet(root);
  const open = (id, via) => { sheet.show(byId[id]); track('landing_panel', { kind: id, cta: via }); };
  for (const el of Object.values(els)) {
    el.addEventListener('click', () => { history.pushState(null, '', '#' + el.dataset.id); open(el.dataset.id, 'click'); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
  }
  const fromHash = () => { const id = panelFromHash(location.hash); id ? open(id, 'link') : sheet.close(); };
  addEventListener('popstate', fromHash);
  fromHash();
  document.documentElement.dataset.ready = '1';
  return { cfg, els, sheet };
}

function buildSheet(root) {
  const d = $('#sheet', root), media = $('.sheet-media', d);
  let current = null;
  d.addEventListener('close', () => { $('video', media)?.pause(); if (panelFromHash(location.hash)) history.pushState(null, '', location.pathname + location.search); current = null; });
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  $('.close', d).addEventListener('click', () => d.close());
  return {
    show(p) {
      if (current === p.id && d.open) return;
      current = p.id;
      media.replaceChildren(p.expanded.src
        ? h('video', { src: p.expanded.src, poster: p.expanded.poster, controls: true, autoplay: true, muted: !p.loop.sound, playsinline: true })
        : h('div', { class: 'board' }, h('div', { class: 'beat is-on', 'data-kind': 'input' },
            h('span', { class: 'beat-tag' }, `${p.expanded.seconds}s demo · footage pending`),
            h('span', { class: 'beat-cap' }, p.title))));
      $('.sheet-title', d).textContent = p.title;
      $('.sheet-note', d).textContent = p.app.note || '';
      $('.outline', d).replaceChildren(...p.expanded.outline.map(s => h('li', {}, s)));
      const chip = $('.chip', d); chip.dataset.status = p.app.status; chip.textContent = STATUS_TEXT[p.app.status];
      const acts = $('.actions', d);
      acts.replaceChildren(...[
        h('a', { class: p.app.status === 'not_ready' ? 'btn' : 'btn btn-primary', href: p.cta.href, onclick: () => track('landing_cta', { kind: p.id, cta: 'app' }) },
          p.app.status === 'not_ready' ? p.cta.label + ' (not available yet)' : p.cta.label),
        p.app.existing ? h('a', { class: 'btn', href: p.app.existing, onclick: () => track('landing_cta', { kind: p.id, cta: 'existing' }) }, 'Open what works today') : null].filter(Boolean));
      if (!d.open) d.showModal();
    },
    close() { if (d.open) d.close(); },
    get open() { return d.open; },
  };
}

boot();
