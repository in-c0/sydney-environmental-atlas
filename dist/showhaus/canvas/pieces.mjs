// Furniture for live light, drawn with the same shapes, sizes and colours as the stored picture
// (showhaus/walk-pipeline/walkgen.py, "furniture"). A piece is built in its own frame: x across, y to the front, z up, metres.
// Shapes follow the piece's width, depth and height, so a resized piece stays true to its stated size.
// Geometry is kept per shape and size: dragging a piece moves it and never rebuilds it.
const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
const M = { // linear colour, roughness, surface
  linen: [mid([0.60, 0.57, 0.52], [0.70, 0.67, 0.62]), 1, 'weave'], linen2: [mid([0.64, 0.61, 0.56], [0.72, 0.69, 0.64]), 1, 'weave'], white: [[0.82, 0.82, 0.81], 1],
  teal: [[0.075, 0.29, 0.31], 1, 'weave'], rust: [[0.46, 0.195, 0.095], 1, 'weave'], charcoal: [[0.11, 0.11, 0.12], 1, 'weave'],
  oak: [[0.58, 0.415, 0.24], 0.5, 'grain'], rug: [[0.69, 0.65, 0.57], 1, 'weave'], ceramic: [[0.78, 0.76, 0.72], 0.4], black: [[0.03, 0.03, 0.03], 0.5], kick: [[0.07, 0.07, 0.07], 0.85],
  steel: [[0.42, 0.43, 0.44], 0.35], leaf: [[0.075, 0.21, 0.065], 0.7], shade: [[1, 0.93, 0.82], 0.9], art: [[0.46, 0.44, 0.385], 0.85],
  cabinet: [[0.80, 0.80, 0.78], 0.4], stone: [[0.85, 0.84, 0.82], 0.3], splash: [[0.69, 0.73, 0.70], 0.3],
};

export function createPieces(THREE, plan) {
  const mirrored = plan.slug === 'buildtec-avalon'; // its stored picture came from an earlier script that laid loose things out from the other end
  const F = plan.finishes || {}, mats = new Map(), kept = new Map();
  const surface = kind => { // quiet grain, close to white, multiplied with the colour
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
    if (kind === 'grain') for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(70,35,10,${0.02 + rnd() * 0.05})`; g.fillRect(0, rnd() * 128, 128, 0.5 + rnd() * 2); }
    else for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(40,30,20,${rnd() * 0.05})`; g.fillRect(rnd() * 128, rnd() * 128, 1, 1); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }, maps = {};
  const mat = key => { if (!mats.has(key)) { // a material name, or a colour the person picked: '#rrggbb|weave'
    const own = key[0] === '#', [hex, kind] = key.split('|'), [c, rough, tex] = own ? [null, 1, kind] : M[key], rgb = { cabinet: F.cabinet, stone: F.stone, splash: F.splash }[key] || c;
    const m = new THREE.MeshStandardMaterial({ color: own ? new THREE.Color(hex) : new THREE.Color(...rgb), roughness: rough, metalness: 0, map: tex ? maps[tex] ||= surface(tex) : null, side: key === 'shade' ? THREE.DoubleSide : THREE.FrontSide });
    if (key === 'shade') { m.emissive = new THREE.Color(1, 0.92, 0.8); m.emissiveIntensity = 0.6; } mats.set(key, m); } return mats.get(key); };

  function shape(draw) { // collects parts per material → [{ geo, key }], one mesh per material
    const parts = new Map(), push = (key, geo, mx) => { const g = geo.index ? geo.toNonIndexed() : geo; if (mx) g.applyMatrix4(mx); if (!parts.has(key)) parts.set(key, []); parts.get(key).push(g); if (g !== geo) geo.dispose(); };
    const box = (key, x0, x1, y0, y1, z0, z1, r = 0, turn = 0) => {
      const w = x1 - x0, d = y1 - y0, h = z1 - z0, R = Math.min(r, w / 2, d / 2, h / 2), round = R >= 0.015, g = new THREE.BoxGeometry(w, h, d, ...(round ? [5, 5, 5] : []));
      if (round) { const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), half = new THREE.Vector3(w, h, d).multiplyScalar(0.5), q = new THREE.Vector3(), steps = [-1, -0.7, 0, 0, 0.7, 1]; // five cells a side: two for each rounded edge, one flat
        for (let i = 0; i < p.count; i++) { const k = ['x', 'y', 'z'].map(a => Math.round((p[`get${a.toUpperCase()}`](i) / (2 * half[a]) + 0.5) * 5)); v.set(...k.map(j => steps[j])).normalize();
          q.set(...['x', 'y', 'z'].map((a, j) => (k[j] < 3 ? -1 : 1) * (half[a] - R))); p.setXYZ(i, q.x + v.x * R, q.y + v.y * R, q.z + v.z * R); n.setXYZ(i, v.x, v.y, v.z); } }
      push(key, g, new THREE.Matrix4().makeRotationY(turn).setPosition((x0 + x1) / 2, (z0 + z1) / 2, -(y0 + y1) / 2)); };
    const cyl = (key, x, y, z0, z1, r0, r1, n = 20, open = false) => push(key, new THREE.CylinderGeometry(r1, r0, z1 - z0, n, 1, open), new THREE.Matrix4().makeTranslation(x, (z0 + z1) / 2, -y));
    const leaves = (x, y, z, k, r, spread) => { for (let i = 0; i < k; i++) { const a = i * 2.399, hh = z + spread * 0.9 * ((i % 4) / 3), rr = spread * (0.35 + 0.65 * ((i * 7) % 5) / 4);
      push('leaf', new THREE.IcosahedronGeometry(r, 1), new THREE.Matrix4().makeScale(1.4, 0.8, 1).setPosition(x + rr * Math.cos(a), hh, -(y + rr * Math.sin(a)))); cyl('leaf', x + rr * 0.5 * Math.cos(a), y + rr * 0.5 * Math.sin(a), z - spread * 0.3, hh, 0.004, 0.003, 6); } };
    const corners = f => { for (const a of [-1, 1]) for (const b of [-1, 1]) f(a, b); };
    const chair = (x, y, dx, dy) => { box('linen2', x - 0.22, x + 0.22, y - 0.22, y + 0.22, 0.42, 0.48, 0.02); const bx = x + 0.2 * dx, by = y + 0.2 * dy, hx = dx ? 0.025 : 0.22, hy = dx ? 0.22 : 0.025; box('linen2', bx - hx, bx + hx, by - hy, by + hy, 0.48, 0.88); corners((a, b) => cyl('black', x + a * 0.18, y + b * 0.18, 0, 0.42, 0.014, 0.011, 8)); };
    const gaps = (x0, x1, y, z0, z1, n) => { for (let i = 1; i < n; i++) { const x = x0 + (x1 - x0) * i / n; box('kick', x - 0.002, x + 0.002, y - 0.001, y + 0.004, z0, z1); } };
    draw({ box, cyl, leaves, corners, chair, gaps });
    return [...parts].map(([key, list]) => { const s = /weave|linen|teal|rust|charcoal|rug/.test(key) ? 5 : 1.6, g = new THREE.BufferGeometry(), n = list.reduce((s, p) => s + p.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
      for (const p of list) { P.set(p.attributes.position.array, o * 3); N.set(p.attributes.normal.array, o * 3); o += p.attributes.position.count; p.dispose(); }
      for (let i = 0; i < n; i++) { const [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], [a, b, c] = [0, 1, 2].map(k => Math.abs(N[i * 3 + k])); const uv = b >= a && b >= c ? [x, z] : a > c ? [z, y] : [x, y]; U[i * 2] = uv[0] * s; U[i * 2 + 1] = uv[1] * s; } // the surface keeps one scale on every piece
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); return { geo: g, key }; });
  }

  const inPlan = it => /^p\d+$/.test(it.id) && plan.items?.[+it.id.slice(1)]?.type === it.t ? plan.items[+it.id.slice(1)] : {}; // seats, throws, sink: what the plan says about this piece
  const DRAW = {
    sofa(it, k, { box, cyl }) { const L = it.w, D = it.d, x0 = -L / 2, y0 = -D / 2, z = it.h / 0.84, one = it.t === 'armchair', src = inPlan(it), seats = one ? 1 : src.seats || (L >= 2.1 ? 3 : L >= 1.4 ? 2 : 1), arm = Math.min(0.2, L * 0.2), a = it.color ? it.color + '|weave' : 'linen', b = it.color ? a : 'linen2';
      const B = (m, u0, u1, v0, v1, z0, z1, r) => box(m, x0 + u0, x0 + u1, y0 + v0, y0 + v1, z0 * z, z1 * z, r);
      B(a, 0, L, 0, D, 0.06, 0.30, 0.025); B(a, arm - 0.005, L - arm + 0.005, 0, 0.2, 0.30, 0.80, 0.035); B(a, 0, arm, 0, D, 0.30, 0.60, 0.035); B(a, L - arm, L, 0, D, 0.30, 0.60, 0.035);
      const cw = (L - 2 * arm) / seats; for (let i = 0; i < seats; i++) { const u = arm + i * cw; B(b, u + 0.006, u + cw - 0.006, 0.2, D, 0.30, 0.445, 0.04); B(b, u + 0.012, u + cw - 0.012, 0.19, 0.36, 0.44, 0.84, 0.06); }
      for (const [u, v] of [[0.08, 0.08], [L - 0.08, 0.08], [0.08, D - 0.08], [L - 0.08, D - 0.08]]) cyl('black', x0 + u, y0 + v, 0, 0.06 * z, 0.02, 0.025, 12);
      (src.throws || (src.type === 'sofa' && seats > 1 ? ['teal'] : [])).forEach((n, i) => { const u = (i > 0) !== (mirrored && seats > 2) ? L - 0.7 : 0.28; B(M[n] ? n : 'teal', u, u + 0.42, 0.36, 0.5, 0.45, 0.84, 0.06); }); },
    coffee_table(it, k, { box, cyl, corners }) { const x = it.w / 2, y = it.d / 2, h = it.h, o = it.color ? it.color + '|grain' : 'oak'; box(o, -x, x, -y, y, h - 0.04, h); box(o, -x + 0.05, x - 0.05, -y + 0.05, y - 0.05, 0.1, 0.125); corners((a, b) => box(o, a * (x - 0.05) - 0.025, a * (x - 0.05) + 0.025, b * (y - 0.05) - 0.025, b * (y - 0.05) + 0.025, 0.018, h - 0.04));
      if (inPlan(it).type && x >= 0.4 && y >= 0.3) { box('ceramic', -0.3, -0.06, -0.1, 0.22, h, h + 0.025, 0, 0.209); box('teal', -0.28, -0.08, -0.06, 0.2, h + 0.025, h + 0.045, 0, -0.105); cyl('ceramic', 0.2, -0.12, h, h + 0.07, 0.07, 0.13, 28); } },
    dining(it, k, { box, cyl, corners, chair, leaves }) { const L = it.w, W = it.d, h = it.h, src = inPlan(it), o = it.color ? it.color + '|grain' : 'oak', seats = src.type ? Math.min(src.seats || 8, 2 + 2 * Math.max(1, Math.floor((L - 0.3) / 0.6))) : (src.seats || Math.max(2, 2 * Math.floor(L / 0.6)));
      box(o, -L / 2, L / 2, -W / 2, W / 2, h - 0.045, h); corners((a, b) => box(o, a * (L / 2 - 0.12) - 0.035, a * (L / 2 - 0.12) + 0.035, b * (W / 2 - 0.085) - 0.035, b * (W / 2 - 0.085) + 0.035, 0, h - 0.045));
      const ends = src.type && seats >= 6, side = Math.max(1, Math.floor((seats - (ends ? 2 : 0)) / 2)), gap = side > 1 ? Math.min(0.75, (L - 0.5) / (side - 0.5)) : 0; for (let i = 0; i < side; i++) { const x = (i - (side - 1) / 2) * gap; chair(x, -W / 2 - 0.275, 0, -1); chair(x, W / 2 + 0.275, 0, 1); } if (ends) { chair(-L / 2 - 0.28, 0, -1, 0); chair(L / 2 + 0.28, 0, 1, 0); }
      if (src.type) { cyl('ceramic', 0, 0, h, h + 0.255, 0.065, 0.04, 24); leaves(0, 0, h + 0.355, 7, 0.055, 0.14); } },
    outdoor_table(it, k, { box, corners }) { const L = it.w, W = it.d, h = it.h, o = it.color ? it.color + '|grain' : 'oak'; box(o, -L / 2, L / 2, -W / 2, W / 2, h - 0.045, h); corners((a, b) => box('black', a * (L / 2 - 0.1) - 0.03, a * (L / 2 - 0.1) + 0.03, b * (W / 2 - 0.09) - 0.03, b * (W / 2 - 0.09) + 0.03, 0, h - 0.045));
      for (const s of [-1, 1]) { const y = s * (W / 2 + 0.33); box(o, -L / 2 + 0.1, L / 2 - 0.1, y - 0.17, y + 0.17, 0.41, 0.45); for (const x of [-L / 2 + 0.2, L / 2 - 0.2]) box('black', x - 0.025, x + 0.025, y - 0.14, y + 0.14, 0, 0.41); } },
    tv_unit(it, k, { box }) { const L = it.w, D = it.d, h = it.h, y0 = -D / 2, o = it.color ? it.color + '|grain' : 'oak'; box(o, -L / 2, L / 2, y0 + 0.02, D / 2, 0.12, h); for (const x of [-L / 6, L / 6]) box('black', x - 0.003, x + 0.003, D / 2 - 0.001, D / 2 + 0.004, 0.14, h - 0.02); for (const x of [-L / 2 + 0.15, L / 2 - 0.15]) box('black', x - 0.02, x + 0.02, y0 + 0.07, D / 2 - 0.05, 0, 0.12);
      if (inPlan(it).tv !== false) { const t = Math.min(0.68, L * 0.45); box('black', -t, t, y0 + 0.003, y0 + 0.035, h + 0.36, h + 0.36 + t * 1.132); } },
    bed(it, k, { box, cyl, corners }) { const w = it.w - 0.06, x = w / 2, D = it.d, y0 = -D / 2, z = it.h / 1.1, cover = it.color ? it.color + '|weave' : 'linen2'; box('linen', -x - 0.03, x + 0.03, y0, y0 + 0.07, 0, 1.1 * z, 0.02); box('linen', -x, x, y0 + 0.07, y0 + D - 0.02, 0.1 * z, 0.32 * z, 0.015); box('white', -x + 0.01, x - 0.01, y0 + 0.08, y0 + D - 0.03, 0.32 * z, 0.55 * z, 0.05);
      box(cover, -x - 0.02, x + 0.02, y0 + 0.75, y0 + D - 0.01, 0.5 * z, 0.6 * z, 0.045); for (const s of w > 1.2 ? [-1, 1] : [0]) { const c = s * w / 4, r = Math.min(0.33, w / 2 - 0.08); box('white', c - r, c + r, y0 + 0.14, y0 + 0.56, 0.55 * z, 0.68 * z, 0.06); }
      if (inPlan(it).type) box(M[inPlan(it).throw] ? inPlan(it).throw : 'teal', -x - 0.021, x + 0.021, y0 + D - 0.57, y0 + D - 0.17, 0.585 * z, 0.615 * z); corners((a, b) => cyl('black', a * (x - 0.08), b * (D / 2 - 0.2), 0, 0.1 * z, 0.025, 0.02, 10)); },
    bedside(it, k, { box, cyl, corners }) { const x = it.w / 2, y = it.d / 2, h = it.h; box(it.color ? it.color + '|grain' : 'oak', -x, x, -y, y, 0.1, h); corners((a, b) => cyl('black', a * (x - 0.045), b * (y - 0.05), 0, 0.1, 0.014, 0.011, 8)); cyl('ceramic', 0, -0.04, h, h + 0.12, 0.05, 0.03); cyl('shade', 0, -0.04, h + 0.12, h + 0.3, 0.11, 0.08, 24, true); },
    desk(it, k, { box, corners, chair }) { const x = it.w / 2, y = it.d / 2, h = it.h; box(it.color ? it.color + '|grain' : 'oak', -x, x, -y, y, h - 0.03, h); corners((a, b) => box('black', a * (x - 0.04) - 0.02, a * (x - 0.04) + 0.02, b * (y - 0.05) - 0.02, b * (y - 0.05) + 0.02, 0, h - 0.03)); if (y > 0.28 && x > 0.35) chair(0, y - 0.1, 0, 1); },
    wardrobe(it, k, { box, gaps }) { const x = it.w / 2, y = it.d / 2; box(it.color || 'cabinet', -x, x, -y, y - 0.005, 0, it.h); gaps(-x, x, y - 0.005, 0.02, it.h - 0.02, Math.max(2, Math.round(it.w / 0.55))); },
    drawers(it, k, { box }) { const x = it.w / 2, y = it.d / 2, n = Math.max(2, Math.round(it.h / 0.24)); box(it.color ? it.color + '|grain' : 'oak', -x, x, -y, y - 0.005, 0.04, it.h); for (let i = 1; i < n; i++) { const z = 0.04 + (it.h - 0.04) * i / n; box('kick', -x + 0.01, x - 0.01, y - 0.006, y, z - 0.004, z + 0.004); } box('black', -x + 0.03, x - 0.03, -y + 0.03, y - 0.04, 0, 0.04); },
    bookshelf(it, k, { box }) { const x = it.w / 2, y = it.d / 2, h = it.h, t = 0.02, o = it.color ? it.color + '|grain' : 'oak', n = Math.max(1, Math.round(h / 0.36)); box(o, -x, -x + t, -y, y, 0, h); box(o, x - t, x, -y, y, 0, h); box(o, -x + t, x - t, -y, -y + 0.01, 0, h); for (let i = 0; i <= n; i++) { const z = (h - t) * i / n; box(o, -x + t, x - t, -y + 0.01, y, z, z + t); } },
    rug(it, k, { box }) { box(it.color ? it.color + '|weave' : 'rug', -it.w / 2, it.w / 2, -it.d / 2, it.d / 2, 0.001, Math.max(0.012, it.h)); },
    plant(it, k, { cyl, leaves }) { const r = Math.min(it.w, it.d) / 0.42, z = it.h / 1.15; cyl(it.color || (inPlan(it).dark ? 'charcoal' : 'ceramic'), 0, 0, 0, 0.42 * z, 0.17 * r, 0.21 * r, 28); leaves(0, 0, 0.75 * z, 24, 0.075, 0.36 * r); },
    floor_lamp(it, k, { cyl }) { const h = it.h, r = it.w / 2, o = it.color || 'black'; cyl(o, 0, 0, 0, 0.025, 0.15, 0.15, 28); cyl(o, 0, 0, 0.025, h - 0.23, 0.012, 0.012, 12); cyl('shade', 0, 0, h - 0.3, h, r, r * 0.75, 32, true); },
    kitchen_run(it, k, { box, cyl, gaps }) { const s = inPlan(it), ln = it.w - 0.04, x = ln / 2, y0 = -it.d / 2; box('kick', -x, x, y0, y0 + 0.56, 0, 0.1); box('cabinet', -x, x, y0, y0 + 0.62, 0.1, 0.88); box('stone', -x - 0.02, x + 0.02, y0, y0 + 0.65, 0.88, 0.92); gaps(-x, x, y0 + 0.62, 0.11, 0.87, Math.max(2, Math.round(ln / 0.6)));
      const g = s.window_gap, spans = g ? [[-x, g[0]], [g[1], x]].filter(([a, b]) => b - a > 0.05) : [[-x, x]]; for (const [a, b] of spans) { box('splash', a, b, y0, y0 + 0.012, 0.92, 1.5); if (s.overheads !== false) { box('cabinet', a, b, y0, y0 + 0.36, 1.5, 2.25); gaps(a, b, y0 + 0.36, 1.51, 2.24, Math.max(1, Math.round((b - a) / 0.6))); } }
      if (s.cooktop !== false) { const c = s.cooktop_at || 0; box('black', c - 0.4, c + 0.4, y0 + 0.08, y0 + 0.56, 0.92, 0.928); box('black', c - 0.33, c + 0.33, y0 + 0.621, y0 + 0.628, 0.22, 0.8); }
      if (s.sink) { const c = s.sink_at ?? ln / 4; box('steel', c - 0.37, c + 0.37, y0 + 0.1, y0 + 0.54, 0.905, 0.924); cyl('black', c, y0 + 0.07, 0.92, 1.22, 0.012, 0.012, 12); box('black', c - 0.01, c + 0.01, y0 + 0.07, y0 + 0.27, 1.2, 1.22); } },
    island(it, k, { box, cyl, gaps }) { const s = inPlan(it), ln = s.len ?? 2.6, dp = s.depth ?? 0.94, st = s.stools || 0, x = ln / 2, y0 = -(dp + 0.1 + (st ? 0.62 : 0)) / 2 + 0.05, y1 = y0 + dp; box('kick', -x + 0.05, x - 0.05, y0 + 0.06, y1 - 0.06, 0, 0.1); box('cabinet', -x, x, y0, y1, 0.1, 0.88); box('stone', -x - 0.05, x + 0.05, y0 - 0.05, y1 + 0.05, 0.88, 0.92);
      if (s.waterfall !== false) for (const a of [-x - 0.05, x + 0.01]) box('stone', a, a + 0.04, y0 - 0.05, y1 + 0.05, 0, 0.88); gaps(-x, x, y0 - 0.004, 0.11, 0.87, Math.max(2, Math.round(ln / 0.6))); if (s.sink !== false) { box('steel', -0.37, 0.38, y0 + 0.12, y0 + 0.56, 0.905, 0.924); cyl('black', 0, y0 + 0.1, 0.92, 1.22, 0.012, 0.012, 12); box('black', -0.01, 0.01, y0 + 0.1, y0 + 0.3, 1.2, 1.22); } cyl('ceramic', mirrored ? 0.55 - x : x - 0.55, y1 - 0.32, 0.92, 0.99, 0.08, 0.16, 28);
      for (let i = 0; i < st; i++) { const a = -x + 0.45 + (ln - 0.9) * (st > 1 ? i / (st - 1) : 0.5), b = y1 + 0.41; cyl('oak', a, b, 0.63, 0.67, 0.17, 0.18, 28); for (const p of [-1, 1]) for (const q of [-1, 1]) cyl('black', a + p * 0.12, b + q * 0.12, 0, 0.63, 0.016, 0.012, 8); } },
    tall(it, k, { box, gaps }) { const x = it.w / 2, y = it.d / 2; box('cabinet', -x, x, -y, y, 0, it.h); gaps(-x, x, y, 0.02, it.h - 0.02, Math.max(2, Math.round(it.w / 0.55))); },
    fridge(it, k, { box }) { const x = it.w / 2; box('steel', -x, x, -0.36, 0.33, 0.03, 1.8); box('kick', -0.003, 0.003, 0.329, 0.333, 0.03, 1.8); for (const a of [-0.06, 0.06]) box('black', a - 0.008, a + 0.008, 0.33, 0.35, 0.8, 1.4); },
  };
  DRAW.armchair = DRAW.sofa;

  const put = (group, key, draw) => { let k = kept.get(key); if (!k) kept.set(key, k = { parts: shape(draw) }); for (const { geo, key: m } of k.parts) { const me = new THREE.Mesh(geo, mat(m)); me.castShadow = m !== 'shade'; me.receiveShadow = true; me.userData.kept = true; group.add(me); } return true; };
  const keyOf = it => JSON.stringify([it.t, /^p/.test(it.id) ? it.id : '', it.w, it.d, it.h, it.color || '']);
  return {
    piece: (it, group) => !it.own && DRAW[it.t] ? put(group, keyOf(it), kit => DRAW[it.t](it, null, kit)) : false, // a piece the person measured stays a plain block of that size
    decor(group, ceil) { (plan.items || []).forEach((d, i) => { if (!['pendant', 'art'].includes(d.type)) return; const g = new THREE.Group(), [x, y] = d.at; g.position.set(x, 0, -y); g.rotation.y = (d.rot || 0) * Math.PI / 180; group.add(g);
      put(g, 'decor' + i, ({ box, cyl }) => { if (d.type === 'pendant') { const z = d.z ?? 1.72, r = d.r ?? 0.15; cyl('shade', 0, 0, z, z + r * 1.6, r, r * 0.55, 32, true); cyl('black', 0, 0, z + r * 1.6, ceil(x, y), 0.004, 0.004, 6); }
        else { const L = d.len ?? 1.3, h = d.h ?? 0.8, z = d.z ?? 1.28; box('black', -L / 2, L / 2, -0.018, 0.01, z, z + h); box('art', -L / 2 + 0.05, L / 2 - 0.05, 0.01, 0.014, z + 0.05, z + h - 0.05); } }); }); },
    lamps(on) { mat('shade').emissiveIntensity = on ? 1.3 : 0.6; },
    sweep(items) { const live = new Set(items.map(keyOf)); for (const [k, v] of kept) if (!k.startsWith('decor') && !live.has(k)) { for (const p of v.parts) p.geo.dispose(); kept.delete(k); } },
  };
}
