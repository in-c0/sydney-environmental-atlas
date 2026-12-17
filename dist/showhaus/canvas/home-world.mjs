// The indoor world. Two lightings of the same home on one camera:
//   baked  the stored Blender bake of the plan (walk/data/<slug>/room.js + atlases): best light, fixed furniture
//   live   walk/plan-room.js built in the browser with the same pieces (pieces.mjs): furniture, floor, sun and lamps can change
// The app decides which applies (core.lighting); this file only draws it. Plan coords: x east, y north, metres. three = (x, z, -y).
import { rectOf, CATALOGUE } from '../walk/plan-core.js';
import { createPieces } from './pieces.mjs';
const LEVEL = { 'buildtec-avalon': [1.1, 0.5] }; // sky and bounced light in the rooms of the stored picture, next to Erina
const EYE = 1.5, SYD = [-33.87, 151.21];

export async function createHomeWorld({ canvas, plan, base, onProgress = () => {} }) {
  const THREE = await import('three'), { buildRoom } = await import('../walk/plan-room.js');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), SKY = new THREE.Color(0.62, 0.76, 0.95), NIGHT = new THREE.Color('#1b2634'); scene.background = SKY.clone();
  const camera = new THREE.PerspectiveCamera(64, 1, 0.05, 200); camera.rotation.order = 'YXZ';
  let dirty = true, W = 1, H = 1, disposed = false;

  // ---- baked light
  // The garden, fence and sky do not depend on the furniture, so both lightings show the stored ones, dimmed with the sun.
  const level = LEVEL[plan.slug] || [1, 1]; let garden = null, sunUp = 1; const tint = () => { if (garden) garden.material.color.setScalar(drawn ? 1 : 0.06 + 0.94 * sunUp); if (room) room.lawn.visible = !garden; };
  const baked = new THREE.Group(), lids = new THREE.Group(); scene.add(baked, lids); let nav = null, bakedReady = false;
  async function loadBaked() {
    const src = await fetch(base + 'room.js').then(r => { if (!r.ok) throw new Error('scene ' + r.status); return r.text(); });
    const R = JSON.parse(src.slice(src.indexOf('=') + 1).trim().replace(/;$/, '')); // the file is `window.ROOM={json}`; read as data, never run
    nav = { walk: R.walk, boxes: R.boxes }; let done = 0; const names = Object.keys(R.groups);
    await Promise.all(names.map(async g => {
      const G = R.groups[g], bin = atob(G.mesh), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const geo = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(new Float32Array(u.buffer), 5);
      geo.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); geo.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 3));
      const tex = await new THREE.TextureLoader().loadAsync(base + G.atlas);
      tex.flipY = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      // Ceilings (and the top of the sky box) go into their own mesh, so the view from above can lift them off and keep the stored light on everything else.
      const pos = geo.getAttribute('position'), keep = [], lid = [];
      for (let i = 0; i < pos.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(pos, i + k)), low = Math.min(a.y, b.y, c.y), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        ((g === 'ARCH' && low > 2.3 && Math.abs(n.y) > 0.5) || (g === 'ENV' && low > 29) ? lid : keep).push(i, i + 1, i + 2); }
      const lidGeo = new THREE.BufferGeometry(); for (const k of ['position', 'uv']) lidGeo.setAttribute(k, geo.getAttribute(k)); geo.setIndex(keep); lidGeo.setIndex(lid);
      const main = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })); if (g === 'ENV') { garden = main; scene.add(main); tint(); } else baked.add(main); if (lid.length) { const m = new THREE.Mesh(lidGeo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })); lids.add(m); } onProgress(++done / names.length);
    }));
    bakedReady = true; dirty = true; drawn = null; // the first picture is not a change of light
  }

  // ---- live light. Rebuilt only when the floor changes.
  const seam = new THREE.Group(), seamMat = new THREE.MeshBasicMaterial({ color: '#a39b8c', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 400 }); scene.add(seam);
  let room = null, furn = null, sun = null, hemi = null, lamps = [], floorKind = null, itemsKey = '', items = [];
  const free = o => o.traverse(m => { if (m.geometry && !m.userData.kept) m.geometry.dispose(); }), pieces = createPieces(THREE, plan), bounce = new THREE.AmbientLight('#fff0dc', 0); scene.add(bounce);
  let bounced = 0, sunned = 0; const open = () => 0.35 + 0.65 * lid.v; // with the ceiling off the sun reaches in directly, and full bounced light would wash white pieces out
  function buildLive(floor) {
    if (room) { scene.remove(room.root); free(room.root); }
    room = buildRoom(THREE, { ...plan, finishes: { ...(plan.finishes || {}), floor } }, { ceiling: true, oak: '#cdb491', ground: false, piece: pieces.piece });
    room.lawn = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8fa27d', roughness: 1 })); room.lawn.position.set(room.center[0], -0.06, -room.center[1]); room.lawn.receiveShadow = true; room.root.add(room.lawn); pieces.decor(room.root, room.ceil); outside(); tint(); scene.add(room.root); floorKind = floor; itemsKey = '';
    furn = room.root.children.filter(c => c.isGroup && c !== room.walls)[0];
    // Sub-pixel cracks between baked wall pieces would show the bright sky. The same walls, pushed back and painted plaster, sit behind them.
    seam.clear(); for (const m of room.walls.children) if (m.isMesh && !m.material.transparent) { const b = new THREE.Mesh(m.geometry, seamMat); m.updateMatrix(); b.matrixAutoUpdate = false; b.matrix.copy(m.matrix); seam.add(b); }
    sun = room.root.children.find(c => c.isDirectionalLight); hemi = room.root.children.find(c => c.isHemisphereLight);
  }
  // What the stored picture has around the rooms: roof, posts and boards over the outdoor area, and outer walls in their own shade.
  function outside() {
    // The sun comes in through the openings, not through the ceiling: an unseen lid as wide as the walls keeps it out.
    const N = plan.outline.length, W2 = (plan.wall_t || 0.11) - 0.01, side = k => { const a = plan.outline[(k + N) % N], b = plan.outline[(k + 1 + N) % N], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / L * W2, -(b[0] - a[0]) / L * W2]; };
    const rim = plan.outline.map(([x, y], k) => { const p = side(k - 1), q = side(k); return new THREE.Vector2(x + p[0] + q[0], y + p[1] + q[1]); }), lidG = new THREE.ShapeGeometry(new THREE.Shape(rim)).rotateX(-Math.PI / 2), lp = lidG.attributes.position;
    for (let i = 0; i < lp.count; i++) lp.setY(i, room.ceil(lp.getX(i), -lp.getZ(i)) + 0.01);
    const shadeLid = new THREE.Mesh(lidG, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); shadeLid.castShadow = true; room.ceiling.add(shadeLid); room.ceiling.material.emissive.set('#000000');
    const deck = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.255, 0.21), roughness: 0.8 }), roof = new THREE.MeshStandardMaterial({ color: '#8f948c', roughness: 0.9 }), post = new THREE.MeshStandardMaterial({ color: '#26272a', roughness: 0.5 });
    for (const f of room.floors.slice(1)) f.material = deck;
    const O = plan.outline, xs = O.map(p => p[0]), ys = O.map(p => p[1]), T = (plan.wall_t || 0.11) + 0.35, near = (x, y) => x > Math.min(...xs) - T && x < Math.max(...xs) + T && y > Math.min(...ys) - T && y < Math.max(...ys) + T;
    for (const d of plan.outdoor || []) { const [x0, y0, x1, y1] = d.rect, z = d.roof ?? 2.7; if (!z) continue; const put = (a, b, c, e, f, g, m) => { const me = new THREE.Mesh(new THREE.BoxGeometry(b - a, g - f, e - c), m); me.position.set((a + b) / 2, (f + g) / 2, -(c + e) / 2); me.castShadow = me.receiveShadow = true; return me; };
      const top = put(x0, x1, y0, y1, z, z + 0.14, roof); room.ceiling.add(top); // lifts off with the ceiling in the view from above
      for (const x of [x0, x1]) for (const y of [y0, y1]) if (!near(x, y)) { const a = x + (x === x0 ? 0.08 : -0.08), b = y + (y === y0 ? 0.08 : -0.08); room.root.add(put(a - 0.06, a + 0.06, b - 0.06, b + 0.06, 0, z, post)); } }
    const inRoom = (x, y) => { let c = false; for (let i = 0, j = O.length - 1; i < O.length; j = i++) { const [a, b] = O[i], [e, f] = O[j]; if ((b > y) !== (f > y) && x < a + (y - b) * (e - a) / (f - b)) c = !c; } return c; }, shaded = new Map();
    for (const m of room.walls.children) { const g = m.geometry, p = g.attributes.position, n = g.attributes.normal; if (m.material.transparent || !n) continue; const c = new Float32Array(p.count * 3).fill(1);
      for (let i = 0; i < p.count; i += 3) { const [nx, ny, nz] = [n.getX(i), n.getY(i), n.getZ(i)]; if (Math.abs(ny) > 0.5) continue; const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3 + nx * 0.06, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3 + nz * 0.06; if (!inRoom(x, -z)) for (let k = 0; k < 3; k++) c.set([0.34, 0.42, 0.48], (i + k) * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); if (!shaded.has(m.material)) { const s = m.material.clone(); s.vertexColors = true; shaded.set(m.material, s); } m.material = shaded.get(m.material); }
  }
  function setDoc(doc) {
    if (doc.floor !== floorKind) buildLive(doc.floor);
    const key = JSON.stringify(doc.items);
    if (key !== itemsKey) { free(furn); room.setItems(doc.items, null); pieces.sweep(doc.items); itemsKey = key; items = doc.items;
      for (const l of lamps) scene.remove(l); lamps = items.filter(i => i.t === 'floor_lamp').map(i => { const l = new THREE.PointLight('#ffd9a0', 0, 7, 1.6); l.position.set(i.x, (i.h || 1.6) - 0.15, -i.y); scene.add(l); return l; }); }
    // Sun over Sydney on today's date. North is the plan's assumed north.
    const C = globalThis.ShowhausCore, day = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
    const p = C.solarPosition(SYD[0], SYD[1], day, doc.light.hour * 60), el = Math.max(p.elevation, 0) * Math.PI / 180, az = p.azimuth * Math.PI / 180, up = Math.max(0, Math.min(1, (p.elevation + 4) / 24));
    const [cx, cy] = room.center, D = 16;
    sun.position.set(cx + Math.sin(az) * Math.cos(el) * D, Math.max(0.6, Math.sin(el) * D), -(cy + Math.cos(az) * Math.cos(el) * D));
    sunned = 2.6 * up; sun.intensity = sunned * (0.78 + 0.22 * lid.v); sun.color.set('#ffd2a1').lerp(new THREE.Color('#fff4e4'), up);
    hemi.intensity = 0.2 + 1.3 * up * level[0]; scene.background.copy(NIGHT).lerp(SKY, up);
    bounced = 1.3 * up * level[1]; bounce.intensity = bounced * open(); sunUp = up; tint(); pieces.lamps(doc.light.lamps);
    for (const l of lamps) l.intensity = doc.light.lamps ? 9 : 0;
    dirty = true; return { elevation: p.elevation, azimuth: p.azimuth, lamps: lamps.length };
  }

  // ---- selection: a ring on the floor here; the outline of the piece is drawn by the app over the picture, where it can have a dark casing
  const footMat = new THREE.MeshBasicMaterial({ color: '#a9d5ba', transparent: true, opacity: 0.9, side: THREE.DoubleSide }); const sel = new THREE.Group(); scene.add(sel);
  function setSelected(it, clash) {
    free(sel); sel.clear(); dirty = true; if (!it) return;
    const c = clash ? '#ffb4a2' : '#a9d5ba'; footMat.color.set(c);
    const turned = it.r % 180 !== 0, w = turned ? it.d : it.w, d = turned ? it.w : it.d;
    const t = 0.03, ow = w + 0.14, od = d + 0.14, shape = new THREE.Shape([[-ow / 2, -od / 2], [ow / 2, -od / 2], [ow / 2, od / 2], [-ow / 2, od / 2]].map(p => new THREE.Vector2(...p)));
    shape.holes.push(new THREE.Path([[-ow / 2 + t, -od / 2 + t], [-ow / 2 + t, od / 2 - t], [ow / 2 - t, od / 2 - t], [ow / 2 - t, -od / 2 + t]].map(p => new THREE.Vector2(...p))));
    const foot = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), footMat); foot.position.set(it.x, 0.014, -it.y); sel.add(foot);
  }

  // ---- camera
  let cur = null, glide = null;
  const poseOf = cam => { if (cam.kind === 'walk') { const c = cam.walk; return { p: new THREE.Vector3(c.x, EYE, -c.y), yaw: c.yaw, pitch: c.pitch, fov: portraitFov(c.fov) }; }
    const c = cam.above, up = Math.sin(-c.pitch) * c.dist, back = Math.cos(c.pitch) * c.dist, k = W < H ? Math.min(2, H / W * 0.95) : 1;
    return { p: new THREE.Vector3(c.x + Math.sin(c.yaw) * back * k, up * k, -(c.y - Math.cos(c.yaw) * back * k)), yaw: c.yaw, pitch: c.pitch, fov: 50 }; };
  const portraitFov = f => W < H ? Math.min(88, f * 1.28) : f; // a phone held upright sees the same width of room
  const put = v => { camera.position.copy(v.p); camera.rotation.set(v.pitch, v.yaw, 0); if (camera.fov !== v.fov) { camera.fov = v.fov; camera.updateProjectionMatrix(); } cur = { p: v.p.clone(), yaw: v.yaw, pitch: v.pitch, fov: v.fov }; dirty = true; };
  function setCamera(cam, ms = 0) {
    const to = poseOf(cam); if (!cur || !ms) { glide = null; put(to); return; }
    const dy = Math.atan2(Math.sin(to.yaw - cur.yaw), Math.cos(to.yaw - cur.yaw)); glide = { from: cur, to: { ...to, yaw: cur.yaw + dy }, t0: performance.now(), ms, end: to }; dirty = true;
  }
  const bez = (x, a, b, c, d) => { let t = x; for (let i = 0; i < 6; i++) { const u = 1 - t, fx = 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 - x, dx = 3 * u * u * a + 6 * u * t * (c - a) + 3 * t * t * (1 - c); if (Math.abs(dx) < 1e-5) break; t -= fx / dx; } const u = 1 - t; return 3 * u * u * t * b + 3 * u * t * t * d + t ** 3; };
  const canStand = (x, y) => { // the plan's own walkable area, minus where furniture stands now
    if (nav && !nav.walk.some(b => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3])) return false;
    return !items.some(i => { if (CATALOGUE[i.t]?.flat) return false; const r = rectOf(i, false), m = 0.2; return x > r[0] - m && x < r[2] + m && y > r[1] - m && y < r[3] + m; });
  };
  const nearestStand = (x, y) => { if (canStand(x, y)) return [x, y]; for (let r = 0.2; r < 2.4; r += 0.2) for (let a = 0; a < 6.28; a += 0.35) { const p = [x + Math.cos(a) * r, y + Math.sin(a) * r]; if (canStand(...p)) return p; } return null; };

  // ---- rays
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), box = new THREE.Box3(), hitP = new THREE.Vector3(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const aim = (x, y) => { camera.updateMatrixWorld(); ray.setFromCamera(v2.set(x / W * 2 - 1, 1 - y / H * 2), camera); };
  const toPlan = p => [+p.x.toFixed(3), +(-p.z).toFixed(3), +p.y.toFixed(3)];
  function pick(x, y) { // → { item, floor: [x, y], point: [x, y, z] }
    aim(x, y); room.root.updateMatrixWorld(true);
    const above = camera.position.y > 3.4, solids = [...room.walls.children, ...room.floors], wall = ray.intersectObjects(solids, false).find(h => !(h.object.material.transparent) && !(above && h.point.y > 2));
    let best = null, d = wall ? wall.distance + 0.02 : 1e9;
    for (const it of items) { const r = rectOf(it, false), h = Math.max(it.h || 0.1, 0.05); box.min.set(r[0], 0, -r[3]); box.max.set(r[2], h, -r[1]);
      if (ray.ray.intersectBox(box, hitP)) { const k = hitP.distanceTo(ray.ray.origin), flat = CATALOGUE[it.t]?.flat ? 0.05 : 0; if (k + flat < d + (flat ? 0.1 : 0) && (!best || k + flat < best.k)) best = { it, k: k + flat, p: hitP.clone() }; } }
    const onFloor = wall && room.floors.includes(wall.object);
    return { item: best?.it || null, floor: !best && onFloor ? toPlan(wall.point).slice(0, 2) : null, point: best ? toPlan(best.p) : wall ? toPlan(wall.point) : null };
  }
  function sees(x, y, z) { // is this plan point on screen with nothing in front of it?
    const q = project([x, y, z], [x, y, z]); if (!q || q[0][0] < W * 0.3 || q[0][0] > W * 0.72 || q[0][1] < H * 0.15 || q[0][1] > H * 0.8) return false;
    const p = pick(...q[0]).point; if (!p) return true; const c = camera.position, d = (a, b, e) => Math.hypot(a - c.x, e - c.y, -b - c.z); return d(p[0], p[1], p[2]) > d(x, y, z) - 0.25;
  }
  const floorAt = (x, y, z = 0) => { aim(x, y); floorPlane.constant = -z; const p = ray.ray.intersectPlane(floorPlane, hitP); return p && p.distanceTo(camera.position) < 60 ? toPlan(p).slice(0, 2) : null; };
  const a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), mv = new THREE.Matrix4();
  function project(a, b) { // plan points → screen segment, clipped at the near plane; null when both are behind
    camera.updateMatrixWorld(); mv.copy(camera.matrixWorld).invert(); a3.set(a[0], a[2], -a[1]).applyMatrix4(mv); b3.set(b[0], b[2], -b[1]).applyMatrix4(mv); const n = -0.06;
    if (a3.z > n && b3.z > n) return null; if (a3.z > n) a3.lerp(b3, (a3.z - n) / (a3.z - b3.z)); else if (b3.z > n) b3.lerp(a3, (b3.z - n) / (b3.z - a3.z));
    return [a3, b3].map(v => { v.applyMatrix4(camera.projectionMatrix); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; });
  }

  // The edges of a piece's box that face the camera, as screen segments.
  function outline(it) {
    const turned = it.r % 180 !== 0, w = (turned ? it.d : it.w) / 2 + 0.015, d = (turned ? it.w : it.d) / 2 + 0.015, h = Math.max(it.h || CATALOGUE[it.t].h, 0.02) + 0.01, c = camera.position, e = [c.x, -c.z, c.y];
    const lo = [it.x - w, it.y - d, 0.005], hi = [it.x + w, it.y + d, h], sees = [0, 1, 2].map(k => [e[k] < lo[k], e[k] > hi[k]]), out = [];
    for (let k = 0; k < 3; k++) { const [i, j] = [0, 1, 2].filter(v => v !== k); for (const p of [0, 1]) for (const q of [0, 1]) if (sees[i][p] || sees[j][q]) { const a = [], b = []; a[k] = lo[k]; b[k] = hi[k]; a[i] = b[i] = p ? hi[i] : lo[i]; a[j] = b[j] = q ? hi[j] : lo[j]; const s = project(a, b); if (s) out.push(s); } }
    return out;
  }

  let mode = 'live', above = false; const frames = []; let onDraw = null, onSwap = null, active = true;
  // The ceiling fades in 200 ms. A change of lighting model dissolves over 200 ms: the last picture is held on top and fades, so nothing jumps.
  const lid = { v: 1, to: 1, t: 0 }; let drawn = null;
  function show(kind, isAbove, quick) { mode = kind; above = isAbove; const b = kind === 'baked' && bakedReady; if (drawn != null && drawn !== b && !quick) onSwap?.(); drawn = b; tint(); const to = isAbove ? 0 : 1; if (to !== lid.to) { lid.to = to; lid.t = performance.now(); } baked.visible = seam.visible = b; lids.visible = b; if (quick) lid.v = lid.to; setLid(); if (room) { room.root.visible = !b; } if (b) scene.background.copy(SKY); dirty = true; return b ? 'baked' : 'live'; }
  function setLid() { for (const m of [...lids.children, ...(room ? [room.ceiling] : [])]) m.traverse(o => { if (!o.material) return; for (const q of [o.material].flat()) { if (q.transparent !== lid.v < 1) { q.transparent = lid.v < 1; q.needsUpdate = true; } q.opacity = lid.v; q.depthWrite = lid.v === 1; } o.visible = lid.v > 0; }); bounce.intensity = bounced * open(); if (sun) sun.intensity = sunned * (0.78 + 0.22 * lid.v); dirty = true; }
  function resize(w, h) { W = w; H = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true; }
  function tick(now) {
    if (disposed || !active) return; 
    if (glide) { const k = Math.min(1, (now - glide.t0) / glide.ms), e = bez(Math.max(0, k), 0.45, 0.05, 0.25, 1), f = glide.from, t = glide.to; put({ p: f.p.clone().lerp(t.p, e), yaw: f.yaw + (t.yaw - f.yaw) * e, pitch: f.pitch + (t.pitch - f.pitch) * e, fov: f.fov + (t.fov - f.fov) * e }); if (k >= 1) { put(glide.end); glide = null; } }
    if (lid.v !== lid.to) { const step = (now - lid.t) / 200; lid.t = now; lid.v = lid.to ? Math.min(1, lid.v + step) : Math.max(0, lid.v - step); setLid(); }
    if (!dirty) return; dirty = false; renderer.render(scene, camera); frames.push(now); if (frames.length > 240) frames.shift(); onDraw?.();
  }
  renderer.setAnimationLoop(tick);
  return { loadBaked, setDoc, setSelected, setCamera, canStand, nearestStand, pick, sees, floorAt, project, outline, show, resize, canvas,
    get bakedReady() { return bakedReady; }, get moving() { return !!glide; }, get pose() { return cur; }, set onDraw(f) { onDraw = f; }, set onSwap(f) { onSwap = f; }, draw() { renderer.render(scene, camera); }, setActive(v) { active = v; if (v) dirty = true; }, redraw() { dirty = true; },
    frames, info: () => ({ ...renderer.info.memory, calls: renderer.info.render.calls }), dispose() { // everything this home put on the graphics card goes with it
      disposed = true; renderer.setAnimationLoop(null);
      scene.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } o.shadow?.dispose?.(); });
      renderer.dispose(); renderer.forceContextLoss(); } };
}
