// C: Reel Studio. Uploads are real (assets with sha256, kept with provenance). Generation runs as a reel.compose job when
// panels.json marks C live; until then the button stays off and says why. The job path (create → watch → outputs) is wired.
import { upload, jobs, assetUrl, track } from '../../lib/v1.js';
import { $, h, frame, setStatus } from '../page.mjs';

const p = await frame('c');
const uploaded = [];
const status = $('#status');
const canGenerate = p.app.status === 'live';
$('#generate').title = canGenerate ? '' : 'Reel generation is not available yet';

function refresh() { $('#generate').disabled = !canGenerate || !uploaded.length; }

async function add(files) {
  for (const f of files) {
    const bar = h('progress', { max: 1, value: 0 }), li = h('li', {}, h('span', {}, `${f.name} · ${(f.size / 1e6).toFixed(1)} MB`), bar);
    $('#list').append(li);
    try {
      const a = await upload(f, { onProgress: v => { bar.value = v; } });
      uploaded.push(a);
      li.replaceChildren(h('span', {}, `${f.name} · ${a.kind}`), h('span', { class: 'src' }, 'stored · ' + a.sha256.slice(0, 8)));
      track('landing_cta', { kind: 'c', cta: 'upload' });
    } catch (e) {
      li.replaceChildren(h('span', {}, f.name), h('span', { class: 'src' }, e.hint === 'sign_in' ? 'Sign in to upload more today' : e.message));
    }
    refresh();
  }
}

const drop = $('#drop'), input = $('#files');
drop.addEventListener('click', () => input.click());
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
input.addEventListener('change', () => add([...input.files]));
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('is-over'); });
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('is-over'); });
drop.addEventListener('drop', e => add([...e.dataTransfer.files]));

$('#generate').addEventListener('click', async () => {
  try {
    const { job_id } = await jobs.create('reel.compose', uploaded.map(a => a.id), { style: $('#style').value, variations: 3, seconds: 20 });
    setStatus(status, 'Queued…');
    jobs.watch(job_id, j => {
      if (j.state === 'running') setStatus(status, `${Math.round(j.progress * 100)}% · ${j.stage || 'working'}`);
      if (j.state === 'failed') setStatus(status, j.error?.message || 'Generation failed.', 'error');
      if (j.state === 'succeeded') {
        setStatus(status, 'Done.');
        $('#reels').replaceChildren(...j.outputs.map(id => h('div', { class: 'card' }, h('video', { src: assetUrl(id), controls: true, playsinline: true }),
          h('div', { class: 'card-body' }, h('a', { class: 'btn', href: assetUrl(id), download: 'showhaus-reel.mp4' }, 'Export')))));
      }
    });
  } catch (e) { setStatus(status, e.hint === 'sign_in' ? 'Sign in to generate more today. Your uploads stay.' : e.message, 'error'); }
});
refresh();
if (!canGenerate) setStatus(status, 'Uploads work now. Reel generation is not available yet.');
