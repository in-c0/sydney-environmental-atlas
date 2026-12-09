// D: natural-language property search. Real listings from /api/find; every reason quotes the listing; every card links out.
import { find, track } from '../../lib/v1.js';
import { $, h, frame, setStatus } from '../page.mjs';

const EXAMPLES = ['Sunny apartments under $800/week with room for a home studio', 'Pet friendly house with a garden under $900 per week',
  '2 bed with a balcony near the train', 'Quiet terrace with a courtyard and a study'];

function card(r) {
  const photo = r.photos.find(p => p.kind === 'photo') || r.photos[0];
  return h('article', { class: 'card' },
    h('div', { class: 'card-media' }, photo ? h('img', { src: photo.url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null),
    h('div', { class: 'card-body' },
      h('h2', { class: 'card-title' }, r.address),
      h('div', { class: 'meta' }, [r.rent_week ? `$${r.rent_week}/week` : null, r.beds != null ? `${r.beds} bed` : null, r.baths != null ? `${r.baths} bath` : null, r.type].filter(Boolean).join(' · ')),
      h('ul', { class: 'why' }, r.why.map(w => h('li', {}, h('b', {}, w.want), h('q', {}, w.evidence)))),
      h('a', { class: 'btn', href: r.url, target: '_blank', rel: 'noopener', onclick: () => track('landing_find', { kind: 'open_original' }) }, 'Open original listing'),
      h('div', { class: 'src' }, `Source: ${r.source}${r.agency ? ' · ' + r.agency : ''}`)));
}

async function run(q) {
  const status = $('#status'), out = $('#results');
  if (!q.trim()) return;
  history.replaceState(null, '', '?q=' + encodeURIComponent(q));
  setStatus(status, 'Searching…'); out.replaceChildren();
  try {
    const r = await find(q, 24);
    const understood = [r.query.rent_max && `under $${r.query.rent_max}/week`, r.query.beds_min != null && `${r.query.beds_min}+ bed`, r.query.pets && 'pets',
      r.query.types && r.query.types[0].toLowerCase(), ...r.query.wants].filter(Boolean);
    setStatus(status, r.results.length
      ? `${r.results.length} matches from ${r.searched.toLocaleString()} current listings. Looking for: ${understood.join(', ') || 'anything'}.`
      : `No listing among ${r.searched.toLocaleString()} matches all of: ${understood.join(', ')}. Try fewer requirements.`);
    out.replaceChildren(...r.results.map(card));
    track('landing_find', { kind: 'search', step: r.results.length });
  } catch (e) {
    setStatus(status, e.status === 503 ? 'Listings are being loaded. Try again shortly.' : e.message, 'error');
  }
}

await frame('d');
$('#examples').append(...EXAMPLES.map(x => h('button', { class: 'pill', type: 'button', onclick: () => { $('#q').value = x; run(x); } }, x)));
$('#q-form').addEventListener('submit', e => { e.preventDefault(); run($('#q').value); });
const q0 = new URLSearchParams(location.search).get('q');
if (q0) { $('#q').value = q0; run(q0); }
