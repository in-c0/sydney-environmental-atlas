// Shared app-page frame: status notice from panels.json (one truth for live / partial / not ready) and small DOM helpers.
import { panels } from '../lib/v1.js';
export const LANDING = new URL('../', import.meta.url); // panels.json paths are relative to the landing folder
export const $ = (s, el = document) => el.querySelector(s);
export const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
};
export function setStatus(el, text, kind = 'info') { el.textContent = text || ''; el.dataset.kind = kind; }

// Puts the panel's honest status at the top of the page and returns the panel config.
export async function frame(id) {
  const cfg = await panels(), p = cfg.panels.find(x => x.id === id);
  document.title = `${p.title} · SHOWHAUS`;
  $('.title').textContent = p.title;
  if (p.app.status !== 'live') {
    $('.wrap').insertBefore(h('div', { class: 'notice', 'data-status': p.app.status, role: 'note' },
      h('strong', {}, p.app.status === 'partial' ? 'Partly available. ' : 'Not available yet. '), p.app.note,
      p.app.existing ? [' ', h('a', { href: new URL(p.app.existing, LANDING).href }, 'Open what works today')] : null), $('.title').nextSibling);
  }
  return p;
}
