// Still pictures: what a room view looks like as a photograph, made ahead of time from the stored picture at one exact camera.
// A still is true for that camera only, so it shows only at rest there and never over a home that was changed. Everything else is the 3D home.
import { homeCamera, lighting, uprightFov } from './core.mjs';

const near = (a, b) => ['x', 'y', 'yaw', 'pitch', 'fov'].every(k => Math.abs(a[k] - b[k]) < 1e-4), tan = deg => Math.tan(deg * Math.PI / 360);

const same = (a, b) => a === b || a.p.distanceToSquared(b.p) < 1e-10 && ['yaw', 'pitch', 'fov'].every(k => Math.abs(a[k] - b[k]) < 1e-6); // two drawn cameras

const sizeIn = (p, w, h, fov) => { const high = h * tan(p.fov) / tan(fov), across = high * p.aspect; return high >= h - 0.5 && across >= w - 0.5 ? { w: across, h: high } : null; }; // null: the window sees more than the picture holds

// The picture that fits this state and window, with its size on screen, or null. fov: the camera's upright angle in this window.
export function stillFor(s, list, { w, h, fov }) {
  if (!list?.length || s.mode !== 'explore' || s.cam.kind !== 'walk' || s.tools.explore === 'measure' || lighting(s) !== 'baked') return null;
  const i = s.plan.views.findIndex(v => near(s.cam.walk, homeCamera(v))); if (i < 0) return null;
  for (const p of list) { const size = p.view === s.plan.views[i].name && sizeIn(p, w, h, fov); if (size) return { src: p.src, ...size }; }
  return null;
}

export function createStills({ after, base, reduced, onChange }) {
  const el = Object.assign(new Image(), { id: 'still', alt: '', draggable: false }); el.setAttribute('aria-hidden', 'true'); el.style.opacity = 0; after.after(el);
  let list = null, how = '', slug = null, src = null, on = false, bad = new Map(), timer = 0, anim = null;
  const fade = (to, ms, easing) => { const from = +getComputedStyle(el).opacity; anim?.cancel(); anim = null; el.style.opacity = to; if (ms && !reduced()) anim = el.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing }); };
  let shape = null, at = null, now = null, room = '', drawn = ''; const size = () => Object.assign(el.style, { width: shape.w + 'px', height: shape.h + 'px' }); // the size belongs to the picture in the element, so it waits for a new one
  let going = false; const gone = () => { if (going) { going = false; onChange(false); } }; // the label says AI picture for as long as any of it can be seen
  const hide = cut => { clearTimeout(timer); timer = 0; if (on) { on = false; going = true; fade(0, cut ? 0 : 120, 'cubic-bezier(.22,.8,.36,1)'); if (anim) anim.onfinish = gone; else gone(); } else if (cut && going) { fade(0, 0); gone(); } };
  return {
    el, get on() { return on; }, get how() { return how; }, any: (w, h) => !!list?.some(p => sizeIn(p, w, h, uprightFov(64, w, h))),
    async load(id) { hide(true); slug = id; list = null; src = null; how = ''; bad.clear(); try { const j = await fetch(`${base}${id}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }); if (slug === id) { list = j.pictures; how = j.how; } } catch { /* no pictures: the 3D home is enough */ } },
    sync(s, { w, h, fov, still, pose }) { // still: nothing is moving and the person wants pictures. Once the camera moves the picture is gone in the same frame; it fades only over an unmoved view
      room = `${w} ${h}`; const moving = !pose || !at || !same(pose, at) || room !== drawn; const p = still && slug === s.sceneId ? stillFor(s, list, { w, h, fov }) : null; if (!p || performance.now() - (bad.get(p.src) ?? -1e9) < 8000) return hide(moving); // after a failed request it tries again, but not at once
      shape = p; now = pose; if (p.src === src && (on || timer)) { if (on) { size(); if (room !== drawn) at = pose; drawn = room; } return; } // a new window shape has its own upright angle: the same view, not a move
      hide(true); src = p.src; const mine = p.src; timer = setTimeout(async () => { // a short rest first, so passing through a view does not flash a picture
        const url = base + mine; if (el.getAttribute('src') !== url) { anim?.cancel(); el.style.opacity = 0; el.src = url; } size(); try { await el.decode(); } catch { if (src === mine) { el.removeAttribute('src'); bad.set(mine, performance.now()); timer = 0; setTimeout(() => { if (src === mine && !on) onChange(false); }, 8100); } return; }
        if (src !== mine || !timer) return; timer = 0; on = true; going = false; at = now; drawn = room; fade(1, 420, 'cubic-bezier(.4,0,.2,1)'); onChange(true); }, 180);
    },
  };
}
