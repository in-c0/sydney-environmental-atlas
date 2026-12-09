// A: virtual living. The controls (furniture tray, time of day, lights) are laid out and stay off until a neural-rendered
// scene engine exists (scene.reconstruct / scene.relight / scene.anchor jobs). The notice says what works today.
import { $, h, frame } from '../page.mjs';
const p = await frame('a');
$('#stage').append(h('div', { class: 'notice', style: 'margin:16px' }, p.app.status === 'live' ? '' : 'The interactive room appears here when it is available.'));
