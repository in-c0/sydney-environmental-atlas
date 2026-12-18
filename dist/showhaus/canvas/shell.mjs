// The shell: mode switch, two rails, inspector, gizmo, project actions, take controls. It knows nothing about rooms or maps;
// it draws what MODES and the state say and reports what the person did. Every mode uses this one instance.
import { MODES, MODE_IDS, toolDef, sceneStatus, heading, facing } from './core.mjs';
import { icon, badge } from './icons.mjs';

const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else if (k === 'value') { e.value = v; if (tag === 'input') e.setAttribute('value', v); } else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter(k => k != null && k !== false)); return e;
}
export const tag = (id, words) => h('span', { class: `tag s-${id}`, html: badge(id) + `<span>${esc(words || { measured: 'Measured', reconstructed: 'Reconstructed', imagined: 'Imagined' }[id])}</span>` });

// Left/Right/Up/Down inside a group, one Tab stop for the group.
export function rove(el, sel = 'button') {
  el.addEventListener('keydown', e => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Home: -99, End: 99 }[e.key]; if (!d || e.metaKey || e.ctrlKey || e.altKey) return;
    const b = [...el.querySelectorAll(sel)], i = b.indexOf(document.activeElement); if (i < 0) return; e.preventDefault(); e.stopPropagation();
    const n = d === -99 ? 0 : d === 99 ? b.length - 1 : (i + d + b.length) % b.length; b.forEach((x, k) => { x.tabIndex = k === n ? 0 : -1; }); b[n].focus();
  });
}

export function createShell({ on, panelFor }) {
  const app = $('app'), panel = $('panel'); let lastMode = null, railKey = {}, opener = null, shown = null, closeT = 0, toastT = 0, quietT = 0, about = '';

  // ---- mode switch
  const seg = h('div', { class: 'seg glass', role: 'radiogroup', 'aria-label': 'Mode' }, MODE_IDS.map(m => h('button', { type: 'button', role: 'radio', 'data-mode': m, onclick: () => on.mode(m) }, MODES[m].label)));
  const pick = h('button', { class: 'pick glass', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => menu(!open) });
  const list = h('div', { class: 'menu glass', role: 'menu', 'aria-label': 'Mode', hidden: true }, MODE_IDS.map(m => h('button', { type: 'button', role: 'menuitemradio', 'data-mode': m, onclick: () => { menu(false); on.mode(m); pick.focus(); } }, MODES[m].label)));
  let open = false;
  function menu(v) { open = v; list.hidden = !v; pick.setAttribute('aria-expanded', String(v)); if (v) (list.querySelector('[aria-checked=true]') || list.firstChild).focus(); }
  list.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); menu(false); pick.focus(); } if (e.key === 'Tab') menu(false); });
  addEventListener('pointerdown', e => { if (open && !e.target.closest('#modes')) menu(false); }, true);
  addEventListener('resize', () => { if (!open || pick.offsetParent || getComputedStyle(pick).display !== 'none') return; const had = list.contains(document.activeElement); menu(false); if (had) seg.querySelector('[aria-checked=true]')?.focus(); }); // turned to a layout that shows the five names
  $('modes').append(seg, pick, list); rove(seg); rove(list);

  // ---- rails
  for (const side of ['left', 'right']) { const r = $(side); r.setAttribute('role', 'toolbar'); r.setAttribute('aria-orientation', 'vertical'); r.setAttribute('aria-label', side === 'left' ? 'Tools' : 'Adjust'); rove(r); }
  const itemsFor = (s, side) => { const base = MODES[s.mode][side]; return side === 'right' && s.selected && MODES[s.mode].world === 'home' && s.mode !== 'furnish' ? [...base, ['properties', 'Selected piece', 'panel']] : base; };
  function rail(side, s, ui) {
    const el = $(side), items = itemsFor(s, side), key = s.mode + items.map(i => i[0]).join();
    if (railKey[side] !== key) {
      const was = [...el.querySelectorAll(':scope > button')].map(b => ({ id: b.dataset.id, y: b.offsetTop, svg: b.querySelector('svg')?.outerHTML || '' }));
      const had = el.contains(document.activeElement) ? document.activeElement.dataset.id : null;
      el.replaceChildren(...items.map(([id, label, kind, off], i) => h('button', { type: 'button', 'data-id': id, tabindex: i ? -1 : 0, class: off ? 'offb' : null, 'aria-label': off ? `${label}, not available yet` : label, onclick: e => { opener = e.currentTarget; on.tool(id, kind, side, e.detail === 0); } })));
      el.classList.remove('swap'); if (lastMode && lastMode !== s.mode) { void el.offsetWidth; el.classList.add('swap'); // tools both modes have stay still; the others cross over
        for (const b of el.children) b.classList.toggle('new', !was.some(w => w.id === b.dataset.id && w.y === b.offsetTop));
        const g = h('div', { class: 'ghost', 'aria-hidden': 'true' }, was.filter(w => ![...el.children].some(b => b.dataset.id === w.id && b.offsetTop === w.y)).map(w => h('span', { style: `top:${w.y}px`, html: w.svg }))); el.append(g); setTimeout(() => g.remove(), 100);
        const y1 = el.offsetHeight, y0 = y1 + (was.length - items.length) * 46; if (y0 !== y1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ height: y0 + 'px' }, { height: y1 + 'px' }], { duration: 90, easing: 'cubic-bezier(.3, 0, .2, 1)' }); } railKey[side] = key;
      if (had) (el.querySelector(`[data-id=${had}]`) || el.firstChild)?.focus();
    }
    for (const b of el.querySelectorAll(':scope > button')) {
      const [id, label, kind, off] = items.find(i => i[0] === b.dataset.id), isPanel = ui.panel === id, isTool = kind !== 'panel' && s.tools[s.mode] === id, lit = isPanel || isTool;
      b.classList.toggle('on', lit); b.classList.toggle('pan', isPanel && !isTool && side === 'left'); if (kind === 'panel') { b.setAttribute('aria-expanded', String(isPanel)); b.setAttribute('aria-controls', 'panel'); } else b.setAttribute('aria-pressed', String(isTool));
      const html = icon(id, lit) + (off ? '<i></i>' : '') + `<span class="nm" aria-hidden="true">${esc(label)}</span>`; if (b._h !== html) { b.innerHTML = html; b._h = html; }
    }
  }

  // ---- inspector. Stays in the page while it is out of the way, so scroll, focus and typed text survive a drag.
  let pictured = '', sliding = false; // a slider in the hand must not be replaced by a redraw
  panel.addEventListener('pointerdown', e => { sliding = e.target.type === 'range'; }, true); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (sliding) { sliding = false; on.panelFree(); } }, true);
  function drawPanel(s, ui, force) {
    const id = ui.panel; clearTimeout(closeT);
    const visible = !!id && !ui.manip && !ui.playing, now = `${ui.still} ${ui.hasStills}`; if (now !== pictured && !sliding) { pictured = now; if (id === 'evidence' || id === 'atmosphere') force = true; } // these two say whether a picture shows
    if (id) {
      const p = panelFor(id), side = ui.side; panel.hidden = false;
      if (shown !== id || force) {
        const act = document.activeElement, had = shown === id && panel.contains(act), key = had ? act.dataset.k : null, caret = key && 'selectionStart' in act ? [act.selectionStart, act.selectionEnd] : null, top = shown === id ? panel.querySelector('#body')?.scrollTop || 0 : 0, subject = `${id} ${s.sceneId} ${id === 'dimensions' ? s.selected : id === 'edit' ? s.shot : ''}`;
        // what the person has typed but not sent survives a redraw of the same panel
        const typed = subject === about ? [...panel.querySelectorAll('form input')].filter(i => i.value !== (i.getAttribute('value') || '')).map(i => [i.dataset.k, i.value]) : []; about = subject;
        if (shown !== id && panel.dataset.side !== side) { panel.style.transition = 'none'; panel.classList.remove('open'); panel.dataset.side = side; void panel.offsetWidth; panel.style.transition = ''; }
        const body = h('div', { id: 'body' }, p.body);
        panel.replaceChildren(h('header', null, h('h2', { id: 'panelTitle', 'data-k': 'title', tabindex: -1 }, p.title), h('button', { type: 'button', class: 'ib', 'data-k': 'close', 'aria-label': 'Close panel', html: icon('close'), onclick: () => closePanel() })), body);
        for (const [k, v] of typed) { const i = panel.querySelector(`form [data-k="${CSS.escape(k)}"]`); if (i) i.value = v; }
        body.scrollTop = top; if (had) { const n = key && panel.querySelector(`[data-k="${CSS.escape(key)}"]`) || $('panelTitle'); n.focus({ preventScroll: true }); if (caret && /^(text|search)$/.test(n.type)) try { n.setSelectionRange(...caret); } catch { /* not a text field */ } }
        if (shown !== id) void panel.offsetWidth; shown = id;
      }
    }
    panel.classList.toggle('open', visible); panel.inert = !visible; app.toggleAttribute('data-panel', false); if (visible) app.setAttribute('data-panel', ui.side);
    if (!id && shown) { shown = null; closeT = setTimeout(() => { if (!shown) { panel.replaceChildren(); panel.hidden = true; } }, 180); }
  }
  function closePanel() { const back = opener?.isConnected ? opener : document.querySelector(`.rail [data-id="${shown}"]`), inside = panel.contains(document.activeElement); app.setAttribute('data-quiet', ''); clearTimeout(quietT); quietT = setTimeout(() => app.removeAttribute('data-quiet'), 460); on.close(); if (inside) (back || $('home')).focus(); }
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closePanel(); } });

  // ---- project actions
  const act = (id, name, wide) => h('button', { type: 'button', 'data-i': id, class: wide ? 'w' : null, 'aria-label': name, onclick: e => { if (e.currentTarget.getAttribute('aria-disabled') === 'true') return on.why(id); opener = e.currentTarget; on.action(id, e.detail === 0); } }, h('span', { class: 'ic', html: icon(id), style: 'display:grid' }), wide && h('span', { class: 'lb' }, name), h('span', { class: 'nm', 'aria-hidden': 'true' }, name));
  const A = { undo: act('undo', 'Undo'), save: act('save', 'Save view', 1), share: act('share', 'Share', 1), more: act('more', 'More') }; A.undo.tabIndex = 0; for (const k of ['save', 'share', 'more']) A[k].tabIndex = -1;
  $('actions').append(...Object.values(A)); rove($('actions'));

  // ---- gizmo
  const giz = h('button', { id: 'giz', type: 'button', class: 'glass', role: 'slider', 'aria-valuemin': 0, 'aria-valuemax': 359 }), vt = h('button', { id: 'vt', type: 'button', class: 'glass', onclick: () => on.view() });
  $('orient').append(vt, giz); let g = null;
  giz.addEventListener('pointerdown', e => { g = { x: e.clientX, y: e.clientY, m: 0 }; giz.setPointerCapture(e.pointerId); on.orient('start'); });
  giz.addEventListener('pointermove', e => { if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; g.m += Math.abs(dx) + Math.abs(dy); g.x = e.clientX; g.y = e.clientY; if (g.m > 5) on.orient('drag', dx, dy); });
  const up = e => { if (!g) return; const tap = g.m <= 5 && e.type === 'pointerup'; g = null; on.orient(tap ? 'tap' : 'end'); }; giz.addEventListener('pointerup', up); giz.addEventListener('pointercancel', up);
  giz.addEventListener('keydown', e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (e.key === 'Home') { e.preventDefault(); on.orient('tap'); } else if (k) { e.preventDefault(); on.orient('key', ...k); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); on.orient('tap'); } });
  function gizmo(s, sel) {
    const map = MODES[s.mode].world === 'map', obj = sel && s.mode === 'furnish' && !sel.fixed, yaw = s.cam[s.cam.kind].yaw, deg = map ? (s.map.bearing + 360) % 360 : heading(yaw), small = giz.offsetWidth < 60;
    const dir = [['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([t, a]) => { const r = (a - deg - 90) * Math.PI / 180, R = small ? 29 : 33; return small && t !== 'N' ? `<line x1="${44 + Math.cos(r) * 30}" y1="${44 + Math.sin(r) * 30}" x2="${44 + Math.cos(r) * 37}" y2="${44 + Math.sin(r) * 37}" stroke="#c3cdc6" stroke-width="3"/>` : `<text x="${44 + Math.cos(r) * R}" y="${44 + Math.sin(r) * R}" class="${t === 'N' ? 'n' : ''}" ${small ? 'style="font-size:22px"' : ''}>${t}</text>`; }).join('');
    let mid, pitch = map ? s.map.pitch : -s.cam[s.cam.kind].pitch * 180 / Math.PI;
    if (obj) { const k = 30 / Math.max(sel.w, sel.d), w = sel.w * k, d = sel.d * k; mid = `<g transform="rotate(${-deg - sel.r} 44 44)"><rect x="${44 - w / 2}" y="${44 - d / 2}" width="${w}" height="${d}" fill="#a9d5ba" fill-opacity=".28" stroke="#a9d5ba" stroke-width="2"/><path d="M${44 - 4} ${44 - d / 2 - 2}h8l-4-5z" fill="#a9d5ba"/></g>`; }
    else { const ry = Math.max(2.5, Math.min(17, 17 * Math.abs(Math.sin(pitch * Math.PI / 180)))); mid = `<ellipse cx="44" cy="44" rx="17" ry="${ry}" fill="none" stroke="#c3cdc6" stroke-width="1.5"/><path d="M44 ${44 - ry - 1} l-5 8h10z" fill="#f5f7f4"/><circle cx="44" cy="44" r="2" fill="#f5f7f4"/>`; }
    giz.innerHTML = `<svg viewBox="0 0 88 88" aria-hidden="true">${dir}${mid}</svg>`;
    giz.setAttribute('aria-label', obj ? `Turn ${sel.label}` : map ? 'Map direction' : 'View direction, plan north assumed'); giz.setAttribute('aria-valuenow', Math.round(obj ? sel.r : deg) % 360); giz.setAttribute('aria-valuetext', obj ? `Turned ${sel.r} degrees` : `Facing ${facing(deg)}, ${Math.round(deg) % 360} degrees, ${map ? `tilted ${Math.round(pitch)} degrees` : Math.abs(pitch) < 1 ? 'level' : `looking ${Math.round(Math.abs(pitch))} degrees ${pitch > 0 ? 'down' : 'up'}`}`);
    const v = map ? (s.map.pitch > 10 ? ['flat', 'See the map flat'] : ['tilt', 'See the map in 3D']) : s.cam.kind === 'walk' ? ['above', 'See from above'] : ['walk', 'Stand in the room']; if (vt.dataset.v !== v[0]) { vt.dataset.v = v[0]; vt.innerHTML = icon(v[0]); vt.setAttribute('aria-label', v[1]); vt.title = v[1]; }
  }

  // ---- take controls
  const play = h('button', { type: 'button', class: 'bt glass', onclick: () => play.getAttribute('aria-disabled') === 'true' ? on.why('play') : on.play() }), fill = h('b'), clock = h('span'), bar = h('div', { class: 'pr glass', hidden: true }, h('i', null, fill), clock); $('take').append(play, bar);
  const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  const status = $('status'); status.addEventListener('click', e => { opener = status; on.action('evidence', e.detail === 0); });
  return {
    render(s, ui, force) {
      app.toggleAttribute('data-manip', !!ui.manip); app.toggleAttribute('data-play', !!ui.playing); app.toggleAttribute('data-names', !!(ui.names || ui.hint)); app.dataset.mode = s.mode;
      for (const b of [...seg.children, ...list.children]) { const v = b.dataset.mode === s.mode; b.setAttribute('aria-checked', String(v)); b.tabIndex = v ? 0 : -1; }
      pick.innerHTML = `<span>${MODES[s.mode].label}</span>${icon('chevron')}`; pick.setAttribute('aria-label', `Mode: ${MODES[s.mode].label}`);
      rail('left', s, ui); rail('right', s, ui); drawPanel(s, ui, force);
      const st = ui.still ? { id: 'imagined' } : sceneStatus(s), words = ui.still ? 'AI picture' : { measured: 'Measured', reconstructed: 'Reconstructed', imagined: 'Imagined' }[st.id], html = `<span class="glass s-${st.id}">${badge(st.id)}${words}</span>`; if (status._h !== html) { status.innerHTML = html; status._h = html; } status.setAttribute('aria-label', `${words}${ui.still ? ', imagined' : ''}. What this view is based on`);
      A.undo.setAttribute('aria-disabled', String(!ui.canUndo)); A.undo.setAttribute('aria-label', ui.canUndo ? `Undo ${ui.canUndo}` : 'Undo'); A.save.querySelector('.dot')?.remove(); if (ui.dirty) A.save.querySelector('.ic').append(h('span', { class: 'dot' })); A.save.setAttribute('aria-label', ui.dirty ? 'Save view, changes not saved' : 'Save view');
      const cine = s.mode === 'cinema'; play.hidden = !cine; play.innerHTML = ui.playing ? icon('stop') + 'Stop' : icon('play') + 'Play'; play.setAttribute('aria-disabled', String(!s.doc.shots.length)); bar.hidden = !ui.playing;
      lastMode = s.mode;
    },
    gizmo, closePanel, focusMode() { (seg.offsetWidth ? seg.querySelector('[aria-checked=true]') : pick).focus(); }, get opener() { return opener; },
    time(t, total) { fill.style.transform = `scaleX(${t / total})`; clock.textContent = `${mmss(t)} / ${mmss(total)}`; }, focusPlay: () => play.focus(),
    focusPanel() { $('panelTitle')?.focus({ preventScroll: true }); },
    toast(t, ms = 3200) { const e = $('toast'); if (!t) return e.classList.remove('on'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); },
    cover(c) { const e = $('cover'); e.classList.toggle('on', !!c); app.toggleAttribute('data-cover', !!c); e.replaceChildren(...(c ? [h('div', null, h('h2', null, c.title), c.text && h('p', { class: 'note' }, c.text), c.progress != null && h('div', { class: 'bar' }, h('i', { style: `transform:scaleX(${Math.max(0.04, c.progress)})` })), c.actions && h('div', { class: 'btns' }, c.actions))] : [])); },
  };
}
