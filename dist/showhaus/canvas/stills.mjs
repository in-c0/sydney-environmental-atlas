// Still pictures: what a room view looks like as a photograph, made ahead of time from the stored picture at one exact camera.
// A still is true for that camera only, so it shows only at rest there and never over a home that was changed. Everything else is the 3D home.
import { homeCamera, lighting } from './core.mjs';

const near = (a, b) => ['x', 'y', 'yaw', 'pitch', 'fov'].every(k => Math.abs(a[k] - b[k]) < 1e-4), tan = deg => Math.tan(deg * Math.PI / 360);

// The picture that fits this state and window, with its size on screen, or null. fov: the camera's upright angle in this window.
export function stillFor(s, list, { w, h, fov }) {
  if (!list?.length || s.mode !== 'explore' || s.cam.kind !== 'walk' || s.tools.explore === 'measure' || lighting(s) !== 'baked') return null;
  const i = s.plan.views.findIndex(v => near(s.cam.walk, homeCamera(v))); if (i < 0) return null;
  for (const p of list) { if (p.view !== s.plan.views[i].name) continue; const high = h * tan(p.fov) / tan(fov), across = high * p.aspect; if (high >= h - 0.5 && across >= w - 0.5) return { src: p.src, w: across, h: high }; }
  return null; // the window sees more than any picture holds
}

export function createStills({ after, base, reduced, onChange }) {
  const el = Object.assign(new Image(), { id: 'still', alt: '', draggable: false }); el.setAttribute('aria-hidden', 'true'); el.style.opacity = 0; after.after(el);
  let list = null, how = '', slug = null, src = null, on = false, bad = new Set(), timer = 0, anim = null;
  const fade = (to, ms) => { const from = +getComputedStyle(el).opacity; anim?.cancel(); anim = null; el.style.opacity = to; if (ms && !reduced()) anim = el.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'cubic-bezier(.22,.8,.36,1)' }); };
  const hide = () => { clearTimeout(timer); timer = 0; if (on) { on = false; fade(0, 160); onChange(false); } };
  return {
    el, get on() { return on; }, get how() { return how; }, get any() { return !!list?.length; },
    async load(id) { hide(); slug = id; list = null; src = null; try { const j = await fetch(`${base}${id}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }); if (slug === id) { list = j.pictures; how = j.how; } } catch { /* no pictures: the 3D home is enough */ } },
    sync(s, { w, h, fov, still }) { // still: nothing is moving and the person wants pictures
      const p = still && slug === s.sceneId ? stillFor(s, list, { w, h, fov }) : null; if (!p || bad.has(p.src)) return hide();
      Object.assign(el.style, { width: p.w + 'px', height: p.h + 'px' });
      if (p.src === src && (on || timer)) return;
      hide(); src = p.src; const mine = p.src; timer = setTimeout(async () => { // a short rest first, so passing through a view does not flash a picture
        const url = base + mine; if (el.getAttribute('src') !== url) { el.style.opacity = 0; el.src = url; } try { await el.decode(); } catch { if (src === mine) { bad.add(mine); timer = 0; } return; }
        if (src !== mine || !timer) return; timer = 0; on = true; fade(1, 420); onChange(true); }, 180);
    },
  };
}
