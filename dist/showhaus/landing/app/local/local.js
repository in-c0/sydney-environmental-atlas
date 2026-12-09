// E: resident perspectives. Verbatim reviews with their source; topic filter quotes the matching sentence. Never generated.
import { local, track } from '../../lib/v1.js';
import { $, h, frame, setStatus } from '../page.mjs';

const TOPICS = ['noise', 'safety', 'transport', 'parking', 'families', 'food', 'parks', 'value'];
let suburb = null, topic = null;
const slugify = s => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function review(r) {
  return h('article', { class: 'card' }, h('div', { class: 'card-body' },
    h('h2', { class: 'card-title' }, r.title || 'Review'),
    h('div', { class: 'meta' }, [r.stars ? `${r.stars}★` : null, r.user ? `by ${r.user}` : null, 'resident statement'].filter(Boolean).join(' · ')),
    r.quote ? h('blockquote', { class: 'quote' }, r.quote) : null,
    h('p', { class: 'quote' }, r.text),
    r.great_for?.length ? h('div', { class: 'meta' }, 'Great for: ' + r.great_for.join(', ')) : null,
    r.not_great_for?.length ? h('div', { class: 'meta' }, 'Not great for: ' + r.not_great_for.join(', ')) : null));
}

async function run() {
  const status = $('#status');
  if (!suburb) return;
  history.replaceState(null, '', `?suburb=${suburb}${topic ? '&topic=' + topic : ''}`);
  setStatus(status, 'Loading…'); $('#reviews').replaceChildren(); $('#summary').replaceChildren();
  try {
    const r = await local(suburb, topic);
    $('#summary').append(h('p', { class: 'meta' }, `${r.name} ${r.state} ${r.postcode}: ${r.rating ?? '–'}★ from ${r.review_count ?? 0} reviews.`),
      h('p', { class: 'src' }, 'Source: ', h('a', { href: r.source.url, target: '_blank', rel: 'noopener' }, r.source.name), ` · collected ${r.source.fetched.slice(0, 10)}`));
    $('#topics').querySelectorAll('.pill').forEach(b => { const t = b.dataset.topic; b.textContent = `${t} (${r.topics[t] ?? 0})`; b.setAttribute('aria-pressed', String(t === topic)); });
    setStatus(status, r.reviews.length ? '' : topic ? `No review mentions ${topic}.` : 'No reviews yet.');
    $('#reviews').replaceChildren(...r.reviews.map(review));
    track('landing_local', { kind: topic || 'all', step: r.reviews.length });
  } catch (e) {
    setStatus(status, e.status === 404 ? 'No resident reviews can be shown for this suburb yet.' : e.message, 'error');
  }
}

await frame('e');
$('#topics').append(...TOPICS.map(t => h('button', { class: 'pill', type: 'button', 'data-topic': t, 'aria-pressed': 'false',
  onclick: () => { topic = topic === t ? null : t; run(); } }, t)));
$('#l-form').addEventListener('submit', e => { e.preventDefault(); suburb = slugify($('#suburb').value); topic = null; run(); });
const qs = new URLSearchParams(location.search);
if (qs.get('suburb')) { suburb = slugify(qs.get('suburb')); topic = qs.get('topic'); $('#suburb').value = suburb; run(); }
