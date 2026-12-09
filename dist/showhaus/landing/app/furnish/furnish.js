// B: bring your own furniture into a listed room. Working now: pick a real listing photo (from /api/find), import a photo
// from your phone (stored as an asset). Placing it needs the object/scene jobs; the button stays off until panels.json says live.
import { find, upload, track } from '../../lib/v1.js';
import { $, h, frame, setStatus } from '../page.mjs';

const p = await frame('b');
let room = null;
const mine = [];
const ready = () => { $('#place').disabled = !(p.app.status === 'live' && room && mine.length); };

$('#q-form').addEventListener('submit', async e => {
  e.preventDefault();
  const status = $('#status');
  setStatus(status, 'Finding listings…');
  try {
    const r = await find($('#q').value || 'apartment', 8);
    const photos = r.results.flatMap(x => x.photos.filter(ph => ph.kind === 'photo').slice(0, 3).map(ph => ({ ...ph, listing: x })));
    setStatus(status, photos.length ? 'Tap the room you want to furnish.' : 'No listing photos found; try another search.');
    $('#photos').replaceChildren(...photos.map(ph => h('button', { type: 'button', 'aria-pressed': 'false', 'aria-label': `Room photo from ${ph.listing.address}`,
      onclick: ev => {
        $('#photos').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false'));
        ev.currentTarget.setAttribute('aria-pressed', 'true');
        room = { url: ph.url, listing: ph.listing.url };
        $('#room').src = ph.url; $('#stage').hidden = false; ready();
        track('landing_cta', { kind: 'b', cta: 'pick_room' });
      } }, h('img', { src: ph.url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }))));
  } catch (err) { setStatus(status, err.message, 'error'); }
});

$('#mine').addEventListener('change', async e => {
  for (const f of e.target.files) {
    const bar = h('progress', { max: 1, value: 0 }), li = h('li', {}, h('span', {}, f.name), bar);
    $('#list').append(li);
    try {
      const a = await upload(f, { kind: 'image', onProgress: v => { bar.value = v; } });
      mine.push(a);
      li.replaceChildren(h('span', {}, f.name), h('span', { class: 'src' }, 'imported'));
      track('landing_cta', { kind: 'b', cta: 'import' });
    } catch (err) { li.replaceChildren(h('span', {}, f.name), h('span', { class: 'src' }, err.message)); }
    ready();
  }
});
ready();
