/* SHOWHAUS map HUD: pure functions shared by the page and the Node tests. No DOM, no network. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HudCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const R = 6371000, rad = Math.PI / 180;
  const metres = (a, b) => { // a, b = [lng, lat]
    const dLat = (b[1] - a[1]) * rad, dLng = (b[0] - a[0]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  // Distance from point p to segment ab, in metres (local equirectangular; fine under ~2 km).
  function segDist(p, a, b) {
    const k = Math.cos(p[1] * rad) * 111320, m = 110540;
    const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * m, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * m;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  }

  // ---------- road noise (estimate, labelled "est." in the page) ----------
  // Reference LAeq,day at 10 m from the kerb by OpenMapTiles road class: typical Sydney volumes per class read from the
  // NSW Road Noise Policy worked examples and TfNSW counts (motorway ~80k AADT, arterial ~30k, collector ~8k, local <2k).
  // Line source: −3 dB per doubling of distance beyond 10 m. Ignores barriers, buildings in between, grade and real counts.
  const ROAD_DB = { motorway: 74, trunk: 71, primary: 69, secondary: 65, tertiary: 61, minor: 53, service: 48, rail: 66, transit: 62 };
  const ROAD_LABEL = { motorway: 'motorway', trunk: 'highway', primary: 'arterial road', secondary: 'main road', tertiary: 'collector road', minor: 'local street', service: 'lane', rail: 'railway', transit: 'light rail' };
  function roadNoise(point, lines) { // lines: [{ cls, coords: [[lng,lat],…] }]
    const nearest = {};
    for (const l of lines) {
      if (!(l.cls in ROAD_DB)) continue;
      for (let i = 1; i < l.coords.length; i++) {
        const d = segDist(point, l.coords[i - 1], l.coords[i]);
        const k = l.cls + '|' + (l.name || ''); // each named road counts once; unnamed ones once per class
        if (!(k in nearest) || d < nearest[k].d) nearest[k] = { cls: l.cls, d, name: l.name || null };
      }
    }
    const parts = Object.values(nearest).map(({ cls, d, name }) => ({ cls, name, d: Math.round(d), db: ROAD_DB[cls] - 10 * Math.log10(Math.max(d, 10) / 10) }))
      .filter(x => x.d <= 600).sort((a, b) => b.db - a.db);
    if (!parts.length) return null;
    const total = 10 * Math.log10(parts.reduce((s, x) => s + 10 ** (x.db / 10), 0));
    const loudest = parts[0];
    return { db: Math.round(total), loudest: { ...loudest, db: Math.round(loudest.db), label: ROAD_LABEL[loudest.cls] }, parts: parts.slice(0, 4).map(x => ({ ...x, db: Math.round(x.db), label: ROAD_LABEL[x.cls] })) };
  }
  // Words for an estimated level, so a number is never left alone.
  const noiseWord = db => db == null ? 'unknown' : db < 50 ? 'quiet' : db < 57 ? 'moderate' : db < 63 ? 'noticeable' : db < 68 ? 'loud' : 'very loud';

  // ---------- walking reach on the street graph from the map tiles ----------
  const WALK_CLASSES = new Set(['minor', 'service', 'tertiary', 'secondary', 'primary', 'trunk', 'path', 'track', 'pedestrian', 'living_street', 'residential', 'unclassified', 'footway', 'cycleway', 'steps']);
  const key = c => Math.round(c[0] * 8000) + ':' + Math.round(c[1] * 8000); // ~12 m snap: joins lines cut at tile edges
  function buildGraph(lines) {
    const nodes = new Map(), adj = new Map();
    const node = c => { const k = key(c); if (!nodes.has(k)) { nodes.set(k, c); adj.set(k, []); } return k; };
    for (const l of lines) {
      if (!WALK_CLASSES.has(l.cls) || l.cls === 'motorway') continue;
      for (let i = 1; i < l.coords.length; i++) {
        const a = node(l.coords[i - 1]), b = node(l.coords[i]);
        if (a === b) continue;
        const w = metres(nodes.get(a), nodes.get(b));
        adj.get(a).push([b, w]); adj.get(b).push([a, w]);
      }
    }
    return { nodes, adj };
  }
  // Dijkstra from the graph node nearest to `start`, out to maxM metres. Returns metres per node key.
  // Dijkstra out to maxM metres from the nearest graph nodes (up to 6 within 150 m); the largest reach wins, so a tap
  // that snaps to an isolated driveway or a footpath cut at a tile edge still starts on the street network.
  function walkReach(graph, start, maxM = 1250) {
    const near = [];
    for (const [k, c] of graph.nodes) { const d = metres(start, c); if (d <= 150) near.push([d, k]); }
    near.sort((a, b) => a[0] - b[0]);
    let best = null;
    for (const [sd, s] of near.slice(0, 6)) {
      const r = dijkstra(graph, s, sd, maxM);
      if (!best || r.dist.size > best.dist.size * 1.5) best = r;
    }
    return best;
  }
  function dijkstra(graph, s, sd, maxM) {
    const dist = new Map([[s, sd]]), done = new Set(), heap = [[sd, s]];
    while (heap.length) {
      let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i;
      const [d, k] = heap.splice(bi, 1)[0];
      if (done.has(k)) continue; done.add(k);
      for (const [n, w] of graph.adj.get(k)) {
        const nd = d + w;
        if (nd <= maxM && nd < (dist.get(n) ?? Infinity)) { dist.set(n, nd); heap.push([nd, n]); }
      }
    }
    return { dist, snap: Math.round(sd) };
  }
  const WALK_M_PER_MIN = 80; // 4.8 km/h
  // Street segments coloured by minutes on foot (5 / 10 / 15), as GeoJSON lines.
  function reachSegments(graph, reach) {
    const out = [], seen = new Set();
    for (const [a, d] of reach.dist) for (const [b] of graph.adj.get(a)) {
      const id = a < b ? a + '|' + b : b + '|' + a;
      if (seen.has(id) || !reach.dist.has(b)) continue; seen.add(id);
      const m = Math.max(d, reach.dist.get(b)) / WALK_M_PER_MIN;
      out.push({ type: 'Feature', properties: { min: m <= 5 ? 5 : m <= 10 ? 10 : 15 }, geometry: { type: 'LineString', coordinates: [graph.nodes.get(a), graph.nodes.get(b)] } });
    }
    return { type: 'FeatureCollection', features: out };
  }
  // Minutes on foot to the nearest of `targets` ([{name, c:[lng,lat]}]) along the reach; null when none within reach.
  function nearestOnFoot(graph, reach, targets) {
    let best = null;
    for (const t of targets) {
      let tk = null, td = Infinity;
      for (const k of reach.dist.keys()) { const d = metres(graph.nodes.get(k), t.c); if (d < td) { td = d; tk = k; } }
      if (tk == null || td > 220) continue; // a station or park point can sit inside its grounds
      const m = (reach.dist.get(tk) + td) / WALK_M_PER_MIN;
      if (!best || m < best.min) best = { name: t.name, min: Math.max(1, Math.round(m)) };
    }
    return best;
  }

  // ---------- rent fit (Fits my life lens) ----------
  // stats = place-lookup rent row {all|bN: [n, median, q1, q3]}. Suppressed under 10 bonds (same rule as the rest of the site).
  function rentFit(stats, beds, budget) {
    const row = stats && stats[beds == null ? 'all' : 'b' + Math.min(4, beds)];
    if (!row || row[0] < 10) return { fit: 'unknown', median: null, n: row ? row[0] : 0 };
    const [n, med] = row;
    return { fit: med <= budget ? 'fits' : med <= budget * 1.1 ? 'stretch' : 'over', median: med, n };
  }

  // ---------- sun ----------
  // Ground point just outside the building's north face (the side that gets the Sydney sun), 3 m out from the footprint.
  function northProbe(ring) {
    let top = ring[0];
    for (const c of ring) if (c[1] > top[1]) top = c;
    return [top[0], top[1] + 3 / 110540];
  }
  function sunTimeline(solar, lat, lng, day, step = 10) { // → [{min, az, el}] from sunrise to sunset
    const out = [];
    for (let m = 240; m <= 1260; m += step) { const p = solar(lat, lng, day, m); if (p.elevation > 0) out.push({ min: m, az: p.azimuth, el: p.elevation }); }
    return out;
  }
  const clock = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const hm = m => m == null ? '—' : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;

  // ---------- input ----------
  // Address, listing link, or neither? (the search box takes all of them)
  function classifyQuery(q) {
    const s = String(q || '').trim();
    if (s.length < 3) return { kind: 'short' };
    if (/^https?:\/\//i.test(s) || /\b(domain\.com\.au|realestate\.com\.au|allhomes|homely)\b/i.test(s)) return { kind: 'link' };
    if (/^\d/.test(s) || /^(unit|u|apt|lot)\s*\d/i.test(s)) return { kind: 'address' };
    return { kind: 'street' };
  }

  // OpenMapTiles can merge neighbouring footprints into one MultiPolygon: keep only the polygon that was tapped
  // (or the nearest one), so one house lights up and the sun probe sits on its own wall.
  function tappedPolygon(geometry, at) {
    const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
    const inside = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    let best = null, bd = Infinity;
    for (const p of polys) {
      if (inside(at[0], at[1], p[0])) return p;
      for (const c of p[0]) { const d = (c[0] - at[0]) ** 2 + (c[1] - at[1]) ** 2; if (d < bd) { bd = d; best = p; } }
    }
    return best;
  }

  return { tappedPolygon, metres, segDist, ROAD_DB, roadNoise, noiseWord, buildGraph, walkReach, reachSegments, nearestOnFoot, WALK_M_PER_MIN, rentFit, northProbe, sunTimeline, clock, hm, classifyQuery };
});
