/* SHOWHAUS homepage: a full-screen 3D map of Sydney. One search box; tap any building → a HUD of what is known about it.
   Server facts (zoning, flood, bush fire, aircraft noise per point, rent, school zones, crime): GET /api/hud/point (src/hud.js).
   Computed here from the map tiles (OpenStreetMap via OpenFreeMap): sun minutes and shadows (lib/core.js NOAA sun +
   lib/shadow-geometry.js), road-noise estimate and walking reach (lib/hud-core.js). Estimates carry an "est." mark.
   Lenses are the Discover: Fits my life (rent by postcode vs budget), Quiet (road-noise footprint), Sunny (shadows over a day),
   Hidden potential (NSW zoning + low-rise buildings). My Hunt = localStorage `sh_hunt`, the same board as /hunt/. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const C = window.ShowhausCore, H = window.HudCore, SG = window.AtlasShadowGeometry;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const qs = new URLSearchParams(location.search), src = qs.get('src') || undefined;
  const track = (name, props = {}) => { try { window.SH && SH.track(name, { utm_source: src, ...props }); } catch { /* never breaks the page */ } };
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
  const money = v => v == null ? '—' : '$' + Math.round(v).toLocaleString('en-AU');
  const ym = v => new Date(Date.UTC(Math.floor(v / 100), v % 100 - 1, 1)).toLocaleDateString('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const api = p => '/api/' + p; // absolute, like every other SHOWHAUS page (the Worker answers /api/* on any host)
  const status = (t, ms = 2400) => { const s = $('status'); s.textContent = t; s.classList.add('on'); clearTimeout(status.t); if (ms) status.t = setTimeout(() => s.classList.remove('on'), ms); };
  window.HUD_STATE = { ready: false, selected: null, server: null, lens: 'none', sun: null, noise: null, walk: null };
  const S = window.HUD_STATE;

  // ---------- map ----------
  const map = new maplibregl.Map({
    container: 'map', style: 'https://tiles.openfreemap.org/styles/dark', center: [151.196, -33.888], zoom: 13.4, pitch: 54, bearing: -17,
    maxBounds: [[149.6, -34.9], [152.6, -32.6]], attributionControl: { compact: true }, hash: false, fadeDuration: 0,
  });
  window.HUD_MAP = map;
  const BLD = { type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13 };
  const LENS_COLOR = {
    none: ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#1d2638', 30, '#2b3a58', 120, '#4a6290'],
    fits: '#1a2232', quiet: '#151c2a',
    sunny: ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#5a4630', 40, '#a97b3f', 150, '#ffcf7a'],
    potential: ['case', ['<=', ['coalesce', ['get', 'render_height'], 6], 9], '#b98cff', '#1b2333'],
  };
  map.on('load', () => {
    const layers = map.getStyle().layers;
    for (const l of layers) if (l['source-layer'] === 'building' && l.type === 'fill') map.setLayoutProperty(l.id, 'visibility', 'none');
    const firstLabel = (layers.find(l => l.type === 'symbol') || {}).id;
    // Lens layers sit under the buildings; selection and reach on top of the ground.
    map.addSource('zoning', { type: 'raster', tileSize: 256, attribution: 'Land zoning © NSW Department of Planning (CC BY 4.0)',
      tiles: ['https://mapprod3.environment.nsw.gov.au/arcgis/rest/services/Planning/EPI_Primary_Planning_Layers/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&layers=show:2&f=image'] });
    map.addLayer({ id: 'zoning', type: 'raster', source: 'zoning', minzoom: 12, paint: { 'raster-opacity': 0.55 }, layout: { visibility: 'none' } }, firstLabel);
    map.addSource('pc', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'pc-fill', type: 'fill', source: 'pc', layout: { visibility: 'none' }, paint: { 'fill-color': ['match', ['get', 'fit'], 'fits', '#7cf29a', 'stretch', '#ffcf5c', 'over', '#ff7a6b', '#3a4256'], 'fill-opacity': ['match', ['get', 'fit'], 'unknown', 0.12, 0.32] } }, firstLabel);
    map.addLayer({ id: 'pc-line', type: 'line', source: 'pc', layout: { visibility: 'none' }, paint: { 'line-color': '#0b1020', 'line-width': 1 } }, firstLabel);
    noiseLayers(firstLabel);
    map.addSource('shadow', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'shadow', type: 'fill', source: 'shadow', paint: { 'fill-color': '#000', 'fill-opacity': 0.42 } }, firstLabel);
    map.addSource('reach', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'reach', type: 'line', source: 'reach', layout: { 'line-cap': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.5, 17, 4], 'line-color': ['match', ['get', 'min'], 5, '#6ee7ff', 10, '#3e9bff', '#5b5bd6'], 'line-opacity': 0.85 } }, firstLabel);
    map.addLayer({ id: 'b3d', ...BLD, paint: { 'fill-extrusion-color': LENS_COLOR.none, 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.92, 'fill-extrusion-vertical-gradient': true } }, firstLabel);
    map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'sel', type: 'fill-extrusion', source: 'sel', paint: { 'fill-extrusion-color': '#ffb547', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.95 } });
    map.addLayer({ id: 'sel-ring', type: 'circle', source: 'sel', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 9, 'circle-color': 'rgba(255,181,71,.25)', 'circle-stroke-color': '#ffb547', 'circle-stroke-width': 2 } });
    map.setLight({ anchor: 'map', position: [1.4, 30, 50], intensity: 0.45, color: '#fff' });
    map.on('click', 'b3d', e => { const f = e.features && e.features[0]; if (f) pickBuilding(f, [e.lngLat.lng, e.lngLat.lat], 'tap'); });
    map.on('click', e => { if (!map.queryRenderedFeatures(e.point, { layers: ['b3d'] }).length && map.getZoom() >= 15) pickPoint([e.lngLat.lng, e.lngLat.lat], 'tap-ground'); });
    map.on('mouseenter', 'b3d', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'b3d', () => { map.getCanvas().style.cursor = ''; });
    map.on('moveend', () => { if (S.lens === 'sunny') drawShadows(); });
    S.ready = true;
    track('hud_view', { kind: qs.get('a') || qs.get('ll') ? 'deep' : 'home' });
    const ll = (qs.get('ll') || '').split(',').map(Number);
    if (ll.length === 2 && ll.every(Number.isFinite)) pickPoint(ll, 'link', qs.get('a'));
    else if (qs.get('a') || qs.get('q')) { $('q').value = qs.get('a') || qs.get('q'); submit(); }
  });

  // Road-noise footprint: where the class-model estimate passes 60 and 55 dB(A). Width in metres → pixels per zoom.
  function noiseLayers(before) {
    const R = H.ROAD_DB, mpp = z => 129800 / 2 ** z; // metres per pixel at Sydney's latitude
    const width = (lvl) => {
      const d = cls => 2 * 10 * 10 ** ((R[cls] - lvl) / 10);
      const m = z => ['match', ['get', 'class'], 'motorway', d('motorway') / mpp(z), 'trunk', d('trunk') / mpp(z), 'primary', d('primary') / mpp(z), 'secondary', d('secondary') / mpp(z), 'tertiary', d('tertiary') / mpp(z), 'rail', d('rail') / mpp(z), 'transit', d('transit') / mpp(z), 0];
      return ['interpolate', ['exponential', 2], ['zoom'], 10, m(10), 18, m(18)];
    };
    const base = { type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'rail', 'transit']]] };
    map.addLayer({ id: 'noise55', ...base, paint: { 'line-color': '#ff5d8f', 'line-opacity': 0.16, 'line-width': width(55), 'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 4, 18, 40] } }, before);
    map.addLayer({ id: 'noise60', ...base, paint: { 'line-color': '#ff3d73', 'line-opacity': 0.34, 'line-width': width(60), 'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 2, 18, 20] } }, before);
  }

  // ---------- search: one box for an address or a listing link ----------
  let sugg = [], si = -1, st = null, lastQ = '';
  const list = $('sugg');
  function showSugg(items, msg) {
    sugg = items; si = -1;
    list.innerHTML = msg ? `<li class="msg">${esc(msg)}</li>` : items.map((r, i) => `<li role="option" data-i="${i}">${esc(r.label)}${r.kind === 'street' ? '<small>add the number</small>' : ''}</li>`).join('');
    list.hidden = !msg && !items.length;
  }
  $('q').addEventListener('input', () => {
    const q = $('q').value.trim(), k = H.classifyQuery(q);
    clearTimeout(st);
    if (k.kind === 'short') return showSugg([]);
    if (k.kind === 'link') return showSugg([], 'Press Enter to read this listing’s address');
    st = setTimeout(async () => {
      lastQ = q;
      try {
        const r = await fetch(api('suggest/address?q=' + encodeURIComponent(q))).then(r => r.json());
        if (q !== lastQ) return;
        showSugg(r.results || [], (r.results || []).length ? null : r.error || (k.kind === 'address' ? 'No NSW address like that — check the spelling' : 'Keep typing the street'));
      } catch { showSugg([], 'Address lookup is offline — tap a building instead'); }
    }, 220);
  });
  $('q').addEventListener('keydown', e => {
    if (list.hidden || !sugg.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); si = (si + (e.key === 'ArrowDown' ? 1 : -1) + sugg.length) % sugg.length; [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === si))); }
    if (e.key === 'Tab' && sugg[0]) { e.preventDefault(); choose(sugg[Math.max(si, 0)]); }
  });
  list.addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); choose(sugg[+li.dataset.i]); } });
  function choose(r) {
    if (!r) return;
    if (r.kind === 'street') { $('q').value = ' ' + r.label; $('q').setSelectionRange(0, 0); $('q').focus(); return showSugg([], 'Type the house number in front'); }
    showSugg([]); $('q').value = r.label; $('q').blur();
    pickPoint(r.lngLat, 'search', r.label);
  }
  $('search').addEventListener('submit', e => { e.preventDefault(); submit(); });
  async function submit() {
    const q = $('q').value.trim(), k = H.classifyQuery(q);
    if (k.kind === 'short') return status('Type an address or paste a listing link');
    if (si >= 0 && sugg[si]) return choose(sugg[si]);
    if (k.kind !== 'link' && sugg[0] && sugg[0].kind === 'address') return choose(sugg[0]);
    status('Finding it…', 0);
    try {
      const r = await fetch(api('hunt/check?q=' + encodeURIComponent(q))).then(r => r.json());
      if (r.lngLat) { showSugg([]); $('q').blur(); track('hud_search', { kind: k.kind }); return pickPoint(r.lngLat, 'search', r.label); }
      status(r.error || (r.suburb ? `That link only shows the suburb (${r.suburb}). Type the street address.` : 'Start with the house or unit number.'), 4200);
    } catch { status('Lookup failed — tap a building on the map instead', 4200); }
  }

  // ---------- selection ----------
  function pickPoint(lngLat, how, label) {
    map.flyTo({ center: lngLat, zoom: 17.2, pitch: 60, bearing: map.getBearing(), speed: 1.4, essential: true });
    map.once('idle', () => {
      const p = map.project(lngLat);
      const f = map.queryRenderedFeatures([[p.x - 6, p.y - 6], [p.x + 6, p.y + 6]], { layers: ['b3d'] })[0];
      if (f) pickBuilding(f, lngLat, how, label); else select(null, lngLat, how, label);
    });
  }
  function pickBuilding(f, lngLat, how, label) {
    const poly = H.tappedPolygon(f.toJSON ? f.toJSON().geometry : f.geometry, lngLat);
    if (!poly) return select(null, lngLat, how, label);
    select({ ring: poly[0], height: Number(f.properties.render_height) || 6, geometry: { type: 'Polygon', coordinates: poly } }, lngLat, how, label);
  }
  let seq = 0;
  async function select(b, lngLat, how, label) {
    const my = ++seq;
    const center = b && b.ring ? centroid(b.ring) : lngLat;
    S.selected = { lngLat: center, ring: b && b.ring, height: b ? b.height : null, label: label || null };
    S.server = S.sun = S.noise = S.walk = null;
    // The tapped footprint is drawn again in amber, a little taller than the map's copy; a bare point gets a ring.
    map.getSource('sel').setData({ type: 'FeatureCollection', features: [b && b.geometry ? { type: 'Feature', properties: { h: b.height + 1.2 }, geometry: b.geometry } : { type: 'Feature', properties: { h: 0 }, geometry: { type: 'Point', coordinates: center } }] });
    // Keep the tapped building in the part of the map the HUD does not cover (right panel on desktop, bottom sheet on phone).
    const phone = innerWidth <= 760;
    map.easeTo({ center, zoom: Math.max(map.getZoom(), 17), pitch: 60, duration: 900, padding: phone ? { top: 120, bottom: innerHeight * 0.64, left: 0, right: 0 } : { top: 80, bottom: 120, left: 0, right: 430 } });
    document.body.dataset.act = 'hud';
    openHud(label);
    history.replaceState(null, '', '?ll=' + center.map(n => n.toFixed(5)).join(',') + (label ? '&a=' + encodeURIComponent(label) : ''));
    track('hud_select', { kind: how, building: !!b });
    // Server facts and map-computed facts run side by side; each tile fills when its part is in.
    const server = fetch(api('hud/point?ll=' + center.map(n => n.toFixed(5)).join(','))).then(r => r.json()).catch(() => ({ error: 'offline' }));
    await waitTiles();
    if (my !== seq) return;
    const lines = transportLines(center, 900);
    S.noise = H.roadNoise(center, lines);
    tile('noise', renderNoise);
    computeSun(center, b);
    tile('sun', renderSun);
    computeWalk(center, lines);
    tile('walk', renderWalk);
    const d = await server;
    if (my !== seq) return;
    S.server = d;
    if (d && d.label && !label) { S.selected.label = d.label; $('hudTitle').textContent = d.label; }
    else if (!label) $('hudTitle').textContent = d && d.suburb ? `A spot ${d.near ? 'near' : 'in'} ${d.suburb}` : 'This spot';
    $('hudSub').textContent = d && !d.error ? [d.suburb ? (d.near ? 'near ' : '') + d.suburb : null, d.postcode, d.checks && d.checks.zoning && d.checks.zoning.code ? 'zone ' + d.checks.zoning.code : null].filter(Boolean).join(' · ') : 'Server facts unavailable just now';
    for (const t of ['noise', 'money', 'risk', 'school', 'crime']) tile(t, { noise: renderNoise, money: renderMoney, risk: renderRisk, school: renderSchool, crime: renderCrime }[t]);
    $('hudKicker').textContent = d && d.address ? 'NSW register address' : 'Map point';
    const a = encodeURIComponent(S.selected.label || ''), ll = center.map(n => n.toFixed(5)).join(',');
    $('ctaWalk').href = `./walk/?a=${a}&src=hud`;
    $('ctaWinner').href = `./winner/?a=${a}&ll=${ll}&src=hud`;
    $('hudSrc').textContent = 'Sources: ' + [...new Set(Object.values((d && d.sources) || {}).filter(Boolean).map(s => s.split(' — ')[0]))].concat(['OpenStreetMap (buildings, roads)']).join(' · ') + (d && d.checked ? ` · checked ${d.checked}` : '');
    markSaved();
  }
  const centroid = ring => { let x = 0, y = 0, n = ring.length - 1 || 1; for (let i = 0; i < n; i++) { x += ring[i][0]; y += ring[i][1]; } return [x / n, y / n]; };
  const waitTiles = () => new Promise(ok => { if (map.areTilesLoaded()) return ok(); const t = setTimeout(ok, 2500); map.once('idle', () => { clearTimeout(t); ok(); }); });
  function transportLines(c, r) {
    const out = [], box = r / 111000;
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation' })) {
      const g = f.geometry, cls = f.properties.class === 'path' ? 'path' : f.properties.class;
      const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const coords of parts) if (coords.some(p => Math.abs(p[0] - c[0]) < box * 1.3 && Math.abs(p[1] - c[1]) < box)) out.push({ cls, name: f.properties.name || null, coords });
    }
    return out;
  }

  // ---------- sun: minutes of direct sun at the north face today + a 10 s sunrise→sunset sweep ----------
  function nearBuildings(c, r = 260) {
    const box = r / 111000, out = [];
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) {
      const g = f.geometry, ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null;
      if (ring && Math.abs(ring[0][0] - c[0]) < box * 1.2 && Math.abs(ring[0][1] - c[1]) < box) out.push({ type: 'Feature', id: f.id, properties: f.properties, geometry: g });
    }
    return out;
  }
  function computeSun(c, b) {
    const probe = b && b.ring ? H.northProbe(b.ring) : c;
    const others = nearBuildings(c); // the home itself is included: it shades its own north side when the sun is south
    const r = C.sunMinutesAtPoint({ lng: probe[0], lat: probe[1] }, others, today, SG.castBuilding);
    S.sun = { ...r, timeline: H.sunTimeline(C.solarPosition, c[1], c[0], today), buildings: others.length };
    sunSweep();
  }
  let sweepT = null, sunIdx = 0;
  // The 10 s day: sunrise → sunset, then the light parks at the real Sydney time (noon at night) so the map is not left at dusk.
  function sunSweep() {
    const tl = S.sun && S.sun.timeline; if (!tl || !tl.length) return;
    cancelAnimationFrame(sweepT);
    const t0 = performance.now(), now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' })), nowMin = now.getHours() * 60 + now.getMinutes();
    const park = tl.findIndex(t => t.min >= nowMin), parkAt = park > 0 && nowMin <= tl[tl.length - 1].min ? park : tl.findIndex(t => t.min >= 720);
    const step = t => { const k = Math.min(1, (t - t0) / 10000); setSun(k < 1 ? Math.round(k * (tl.length - 1)) : Math.max(0, parkAt)); if (k < 1) sweepT = requestAnimationFrame(step); };
    sweepT = requestAnimationFrame(step);
  }
  function setSun(i) {
    const tl = S.sun ? S.sun.timeline : sunTimelineView(); if (!tl.length) return;
    sunIdx = Math.max(0, Math.min(tl.length - 1, i));
    const p = tl[sunIdx];
    map.setLight({ anchor: 'map', position: [1.4, p.az, Math.max(10, 90 - p.el)], intensity: 0.25 + 0.5 * Math.sin(p.el * Math.PI / 180), color: p.el < 12 ? '#ffc58a' : '#fff6e5' });
    const dot = document.querySelector('#tSun .sd'); if (dot) { const x = 6 + (sunIdx / (tl.length - 1)) * 188, maxEl = Math.max(...tl.map(t => t.el)); dot.setAttribute('cx', x); dot.setAttribute('cy', 50 - (p.el / maxEl) * 42); }
    const lab = document.querySelector('#tSun .st'); if (lab) lab.textContent = H.clock(p.min);
    $('sunTime').textContent = H.clock(p.min); $('sunT').value = String(Math.round(sunIdx / (tl.length - 1) * 1000));
    if (S.lens === 'sunny' || S.selected) drawShadows(p);
  }
  function sunTimelineView() { const c = map.getCenter(); return H.sunTimeline(C.solarPosition, c.lat, c.lng, today); }
  function drawShadows(p) {
    const src = map.getSource('shadow'); if (!src) return;
    if (map.getZoom() < 15) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
    const tl = S.sun ? S.sun.timeline : sunTimelineView();
    p = p || tl[Math.min(sunIdx, tl.length - 1)]; if (!p) return;
    const feats = map.queryRenderedFeatures({ layers: ['b3d'] }).map(f => ({ type: 'Feature', id: f.id, properties: f.properties, geometry: f.toJSON().geometry }));
    src.setData(SG.buildShadowGeoJSON(feats, { azimuth: p.az, elevation: p.el }, { maxBuildings: 700 }));
  }
  $('sunPlay').addEventListener('click', () => { if (!S.sun) S.sun = { timeline: sunTimelineView() }; sunSweep(); track('hud_sun_play'); });
  $('sunT').addEventListener('input', () => { const tl = S.sun ? S.sun.timeline : sunTimelineView(); cancelAnimationFrame(sweepT); setSun(Math.round(+$('sunT').value / 1000 * (tl.length - 1))); });

  // ---------- walking reach ----------
  function computeWalk(c, lines) {
    const g = H.buildGraph(lines), reach = H.walkReach(g, c, 1200);
    if (!reach) { S.walk = { none: true }; map.getSource('reach').setData({ type: 'FeatureCollection', features: [] }); return; }
    map.getSource('reach').setData(H.reachSegments(g, reach));
    const pois = map.querySourceFeatures('openmaptiles', { sourceLayer: 'poi' });
    const pick = test => pois.filter(f => test(f.properties) && f.geometry.type === 'Point').map(f => ({ name: f.properties.name || f.properties.subclass, c: f.geometry.coordinates }));
    S.walk = {
      station: H.nearestOnFoot(g, reach, pick(p => p.class === 'railway' && /station|halt|tram_stop/.test(p.subclass || ''))),
      grocer: H.nearestOnFoot(g, reach, pick(p => /supermarket|grocery/.test(p.subclass || p.class || ''))),
      park: H.nearestOnFoot(g, reach, pick(p => p.class === 'park' || p.subclass === 'park')),
      nodes: reach.dist.size,
    };
  }

  // ---------- HUD tiles ----------
  function openHud(label) {
    $('hud').hidden = false; $('hunt').hidden = true; $('sunclock').hidden = false;
    $('hudTitle').textContent = label || 'Reading this building…'; $('hudSub').textContent = ''; $('hudKicker').textContent = 'Reading…'; $('hudSrc').textContent = '';
    document.querySelectorAll('.tile').forEach((t, i) => { t.classList.remove('in'); t.querySelector('.tb').innerHTML = '<div class="skel"></div><div class="skel" style="width:60%"></div>'; setTimeout(() => t.classList.add('in'), 60 + i * 70); });
  }
  const tile = (name, fn) => { const el = document.querySelector(`[data-tile="${name}"] .tb`); if (el) el.innerHTML = fn(); };
  const unk = t => `<span class="unk">${esc(t)}</span>`;
  function renderNoise() {
    const n = S.noise, a = S.server && S.server.checks ? S.server.checks.aircraft : undefined;
    const pos = n ? Math.max(0, Math.min(100, (n.db - 40) / 35 * 100)) : null;
    const air = a === undefined ? '<div class="skel" style="width:70%"></div>' : a == null ? `<div class="ln">${unk('Aircraft: could not check just now')}</div>`
      : a.hit ? `<div class="ln hit">✈ <b>ANEF ${esc(a.band || '')}</b> aircraft noise contour</div>` : a.partial ? `<div class="ln">✈ ${unk('Aircraft: one airport map could not be checked just now')}</div>` : '<div class="ln ok">✈ <b>Outside</b> airport noise contours</div>';
    return (n ? `<div class="big">${n.db}<small>dB(A)</small><span class="est">EST</span></div><div class="gauge"><i style="left:${pos}%"></i></div><div class="ln"><b>${H.noiseWord(n.db)}</b> · ${esc(n.loudest.label)}${n.loudest.name ? ' (' + esc(n.loudest.name) + ')' : ''} ${n.loudest.d} m</div>` : `<div class="big">${unk('—')}</div><div class="ln">${unk('No mapped road within 600 m')}</div>`) + air;
  }
  function renderSun() {
    const s = S.sun; if (!s) return unk('—');
    const tl = s.timeline, maxEl = Math.max(...tl.map(t => t.el));
    const path = tl.map((t, i) => `${i ? 'L' : 'M'}${(6 + i / (tl.length - 1) * 188).toFixed(1)},${(50 - t.el / maxEl * 42).toFixed(1)}`).join('');
    const few = s.buildings != null && s.buildings < 6, span = tl[tl.length - 1].min - tl[0].min;
    return `<div class="big">${few ? '≤ ' : ''}${H.hm(s.sunMinutes)}<small>${few ? 'open-sky max' : 'direct'}</small><span class="est">EST</span></div>
      <svg class="arc" viewBox="0 0 200 56" aria-hidden="true"><line x1="0" y1="50" x2="200" y2="50" stroke="rgba(160,190,255,.25)"/><path d="${path}" fill="none" stroke="#ffd166" stroke-width="1.5" stroke-dasharray="3 3"/><circle class="sd" cx="6" cy="50" r="5" fill="#ffd166"/><text class="st" x="196" y="12" text-anchor="end" fill="#ffd166" font-size="10" font-family="JetBrains Mono">${H.clock(tl[0].min)}</text></svg>
      <div class="ln">of <b>${H.hm(span)}</b> daylight on the ground north of the home · ${H.clock(tl[0].min)}–${H.clock(tl[tl.length - 1].min)}</div>${few ? '<div class="ln unk">Neighbouring buildings are not mapped here, so real sun is less</div>' : ''}`;
  }
  let beds = 2;
  function renderMoney() {
    const r = S.server && S.server.rent;
    if (!S.server) return '<div class="skel"></div>';
    const row = r && r.by['b' + beds];
    const iqr = row && row[0] >= 10 ? (() => { const lo = 200, hi = 2400, x = v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)); return `<div class="iqr"><span style="left:${x(row[2])}%;width:${x(row[3]) - x(row[2])}%"></span><i style="left:${x(row[1])}%"></i></div>`; })() : '';
    const head = row && row[0] >= 10 ? `<div class="big">${money(row[1])}<small>/wk</small></div>${iqr}<div class="ln">median new lease · ${beds} bed · ${r.postcode} · <b>n=${row[0]}</b></div>` : `<div class="big">${unk('—')}</div><div class="ln">${unk(r ? `fewer than 10 ${beds}-bed bonds in ${r.postcode}` : 'no bond data for this postcode')}</div>`;
    return head + `<div class="beds" role="group" aria-label="Bedrooms">${[1, 2, 3, 4].map(b => `<button type="button" data-beds="${b}" aria-pressed="${b === beds}">${b}${b === 4 ? '+' : ''}b</button>`).join('')}</div>
      <div class="ln">Last sale: ${unk('NSW sales feed not connected yet')}</div>`;
  }
  $('tiles').addEventListener('click', e => { const b = e.target.closest('[data-beds]'); if (b) { beds = +b.dataset.beds; tile('money', renderMoney); track('hud_beds', { kind: String(beds) }); } });
  function renderWalk() {
    const w = S.walk; if (!w) return unk('—');
    if (w.none) return `<div class="big">${unk('—')}</div><div class="ln">${unk('No mapped street within 150 m')}</div>`;
    const row = (ico, x, what) => x ? `<div class="ln">${ico} <b>${x.min} min</b> ${esc(x.name || what)}</div>` : `<div class="ln">${ico} ${unk('no ' + what + ' within 15 min')}</div>`;
    return `<div class="big">${w.station ? w.station.min : '15+'}<small>min walk</small><span class="est">EST</span></div>${row('🚆', w.station, 'station')}${row('🛒', w.grocer, 'supermarket')}${row('🌳', w.park, 'park')}<div class="ln">🚌 Commute by train or bus: ${unk('not connected yet')}</div><div class="ln">Map: streets in <b style="color:#6ee7ff">5</b>/<b style="color:#3e9bff">10</b>/<b style="color:#8a8af0">15</b> min</div>`;
  }
  function renderRisk() {
    const c = S.server && S.server.checks; if (!c) return S.server ? unk('Could not check just now') : '<div class="skel"></div>';
    const pill = (v, yes, no) => v == null ? `<span class="pill unk">${yes}: unknown</span>` : `<span class="pill ${v.hit ? 'hit' : 'ok'}">${v.hit ? yes : no}</span>`;
    return `<div class="pills">${pill(c.flood, 'Flood planning area', 'No state flood map')}${pill(c.bushfire, 'Bush fire prone', 'Not bush fire prone')}</div>
      <div class="ln">Zone <b>${esc(c.zoning ? (c.zoning.code || '') + ' ' + (c.zoning.name || '') : 'unknown')}</b></div>
      ${c.canopy ? `<div class="ln">Tree canopy <b>${c.canopy.pct}%</b> of this block</div>` : ''}`;
  }
  function renderSchool() {
    const s = S.server && S.server.schools; if (!S.server) return '<div class="skel"></div>';
    if (!s) return unk('School zones unavailable');
    if (!s.zones.length) return `<div class="ln">${unk('Not inside a government school zone in the DoE file')}</div>`;
    return s.zones.slice(0, 3).map(z => `<div class="ln"><b>${esc(z.name)}</b> · ${z.type === 'PRIMARY' ? 'primary' : 'high'} ${esc(z.years)}</div>`).join('') + `<div class="ln">${s.enrolmentYear} intake zones · government schools only</div>`;
  }
  function renderCrime() {
    const c = S.server && S.server.crime; if (!S.server) return '<div class="skel"></div>';
    if (!c) return `<div class="ln">${unk('No BOCSAR suburb match')}</div>`;
    const ch = c.change == null ? '' : `<span style="color:${c.change > 0 ? 'var(--over)' : 'var(--quiet)'}">${c.change > 0 ? '▲' : '▼'} ${Math.abs(c.change)}%</span>`;
    return `<div class="big">${c.last12.toLocaleString('en-AU')}<small>incidents/yr</small></div><div class="ln">${esc(c.suburb)} · ${ch} vs 2 yrs earlier</div><div class="ln">${c.top.slice(0, 2).map(t => esc(t.category.toLowerCase()) + ' ' + t.n).join(' · ')}</div>`;
  }
  $('hudClose').addEventListener('click', () => {
    map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 400 });
    $('hud').hidden = true; document.body.dataset.act = 'browse'; seq++;
    map.getSource('sel').setData({ type: 'FeatureCollection', features: [] }); map.getSource('reach').setData({ type: 'FeatureCollection', features: [] });
    if (S.lens !== 'sunny') map.getSource('shadow').setData({ type: 'FeatureCollection', features: [] });
    cancelAnimationFrame(sweepT); S.selected = null; S.sun = null; $('sunclock').hidden = S.lens !== 'sunny'; history.replaceState(null, '', location.pathname);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('hud').hidden) $('hudClose').click(); });

  // ---------- lenses (the Discover) ----------
  let pcData = null, budget = 850, lensBeds = 2;
  async function setLens(l) {
    S.lens = S.lens === l ? 'none' : l;
    document.body.dataset.lens = S.lens;
    document.querySelectorAll('#lenses button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lens === S.lens)));
    map.setPaintProperty('b3d', 'fill-extrusion-color', LENS_COLOR[S.lens]);
    const vis = (id, on) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    vis('pc-fill', S.lens === 'fits'); vis('pc-line', S.lens === 'fits'); vis('noise55', S.lens === 'quiet'); vis('noise60', S.lens === 'quiet'); vis('zoning', S.lens === 'potential');
    $('sunclock').hidden = S.lens !== 'sunny' && !S.selected;
    if (S.lens !== 'sunny' && !S.selected) map.getSource('shadow').setData({ type: 'FeatureCollection', features: [] });
    if (S.lens === 'sunny') { if (map.getZoom() < 15.5) map.easeTo({ zoom: 16, pitch: 58, duration: 800 }); setSun(Math.floor((S.sun ? S.sun.timeline : sunTimelineView()).length / 2)); }
    if (S.lens === 'fits') await fitsData();
    lensPanel();
    if (S.lens !== 'none') track('hud_lens', { kind: S.lens });
  }
  document.querySelectorAll('#lenses button').forEach(b => b.addEventListener('click', () => setLens(b.dataset.lens)));
  async function fitsData() {
    if (!pcData) {
      status('Loading every NSW bond lodged…', 0);
      const [P, L] = await Promise.all([fetch('./data/places.json').then(r => r.json()), fetch('./data/place-lookup.json').then(r => r.json())]);
      pcData = { P, L }; status('Rents loaded', 1200);
      if (map.getZoom() > 13) map.easeTo({ zoom: 11.2, pitch: 30, duration: 900 });
    }
    paintFits();
  }
  function paintFits() {
    const { P, L } = pcData, n = { fits: 0, stretch: 0, over: 0, unknown: 0 };
    const feats = P.postcodes.map(p => { const f = H.rentFit(L.rent[String(p.pc)], lensBeds, budget); n[f.fit]++; return { type: 'Feature', properties: { pc: p.pc, fit: f.fit, median: f.median }, geometry: p.g }; });
    map.getSource('pc').setData({ type: 'FeatureCollection', features: feats });
    S.fits = n;
  }
  function lensPanel() {
    const p = $('lensPanel');
    if (S.lens === 'fits') {
      const n = S.fits || {};
      p.innerHTML = `<b>Fits my life</b> — postcodes where the median new ${lensBeds}-bed lease is within your rent
        <div class="row"><input type="range" id="budget" min="300" max="2500" step="25" value="${budget}" aria-label="Weekly rent budget"><b id="budgetV">${money(budget)}/wk</b></div>
        <div class="row">${[1, 2, 3, 4].map(b => `<button type="button" class="chip" data-lbeds="${b}" aria-pressed="${b === lensBeds}">${b}${b === 4 ? '+' : ''} bed</button>`).join('')}</div>
        <div class="row"><span class="key"><i style="background:#7cf29a"></i>fits ${n.fits ?? '—'}</span><span class="key"><i style="background:#ffcf5c"></i>+10% ${n.stretch ?? '—'}</span><span class="key"><i style="background:#ff7a6b"></i>over ${n.over ?? '—'}</span><span class="key"><i style="background:#3a4256"></i>too few bonds ${n.unknown ?? '—'}</span></div>
        <div class="row">NSW rental bonds ${pcData ? ym(pcData.L.months[0]) + '–' + ym(pcData.L.months[1]) : ''}</div>`;
      $('budget').addEventListener('input', e => { budget = +e.target.value; $('budgetV').textContent = money(budget) + '/wk'; paintFits(); updateFitKeys(); });
      p.querySelectorAll('[data-lbeds]').forEach(b => b.addEventListener('click', () => { lensBeds = +b.dataset.lbeds; paintFits(); lensPanel(); }));
    } else if (S.lens === 'quiet') {
      p.innerHTML = `<b>Quiet</b> — where traffic noise reaches past 55 and 60 dB(A) <span class="est">EST</span><div class="row"><span class="key"><i style="background:#ff3d73"></i>60+ dB</span><span class="key"><i style="background:rgba(255,93,143,.4)"></i>55+ dB</span><span>dark = quieter streets</span></div><div class="row">Road-class model from OpenStreetMap; aircraft noise is checked per building when you tap it.</div>`;
    } else if (S.lens === 'sunny') {
      p.innerHTML = `<b>Sunny</b> — today’s shadows from mapped building heights, sunrise to sunset <span class="est">EST</span><div class="row">Press ▶ for the 10-second day, or drag the time. Zoom in past street level to see shadows.</div>`;
    } else if (S.lens === 'potential') {
      p.innerHTML = `<b>Hidden potential</b> — low-rise buildings (≤ 2 storeys, violet) over the NSW zoning map<div class="row"><span class="key"><i style="background:#b98cff"></i>low-rise</span><span>Tap one: if its zone allows medium or high density (R3, R4, MU1, E1), the land is worth more than the house on it.</span></div>`;
    } else p.innerHTML = '';
  }
  function updateFitKeys() { const n = S.fits, k = $('lensPanel').querySelectorAll('.key'); if (k.length === 4) { k[0].lastChild.textContent = 'fits ' + n.fits; k[1].lastChild.textContent = '+10% ' + n.stretch; k[2].lastChild.textContent = 'over ' + n.over; k[3].lastChild.textContent = 'too few bonds ' + n.unknown; } }
  // Tap a postcode in the Fits lens → its rent in the status line (buildings are too small at that zoom).
  map.on('click', 'pc-fill', e => { if (S.lens !== 'fits' || map.getZoom() >= 13) return; const f = e.features[0]; status(`${f.properties.pc}: ${f.properties.median ? money(f.properties.median) + '/wk median ' + lensBeds + '-bed' : 'too few bonds to say'}`, 3500); map.easeTo({ center: e.lngLat, zoom: 14.5, duration: 900 }); });

  // ---------- My Hunt (same localStorage board as /hunt/) ----------
  const store = { get() { try { return JSON.parse(localStorage.getItem('sh_hunt') || '{}'); } catch { return {}; } }, set(v) { try { localStorage.setItem('sh_hunt', JSON.stringify(v)); } catch { /* private mode */ } } };
  const keyOf = sel => 'll:' + sel.lngLat.map(n => n.toFixed(5)).join(','); // stable across reloads and label lookups
  function huntItems() { return (store.get().items || []); }
  function markSaved() {
    const n = huntItems().length; $('huntN').textContent = n;
    const on = S.selected && huntItems().some(i => i.key === keyOf(S.selected));
    $('saveHunt').classList.toggle('saved', !!on); $('saveHunt').textContent = on ? '✓ In My Hunt — tap to remove' : '＋ Save to My Hunt';
  }
  $('saveHunt').addEventListener('click', () => {
    if (!S.selected) return;
    const b = store.get(); b.items = b.items || [];
    const k = keyOf(S.selected), i = b.items.findIndex(x => x.key === k);
    if (i >= 0) { b.items.splice(i, 1); track('hunt_remove', { kind: 'hud' }); }
    else {
      const d = S.server || {}, c = d.checks || {}, rentRow = d.rent && d.rent.by['b' + beds];
      b.items.unshift({ key: k, label: S.selected.label || d.label || 'Map point', lngLat: S.selected.lngLat.map(n => Math.round(n * 1e6) / 1e6), postcode: d.postcode || null, beds, price: null, link: null, note: '',
        checks: { aircraft: c.aircraft || null, flood: c.flood || null, bushfire: c.bushfire || null, zoning: c.zoning || null, canopy: c.canopy || null, road_db: S.noise ? S.noise.db : null, sun_min: S.sun ? S.sun.sunMinutes : null, rent_median: rentRow && rentRow[0] >= 10 ? rentRow[1] : null, station_min: S.walk && S.walk.station ? S.walk.station.min : null, school: d.schools && d.schools.zones[0] ? d.schools.zones[0].name : null },
        checked: d.checked || today });
      b.items = b.items.slice(0, 40);
      track('hunt_add', { kind: 'hud' });
      $('huntPill').classList.remove('bump'); void $('huntPill').offsetWidth; $('huntPill').classList.add('bump');
    }
    store.set(b); markSaved(); if (!$('hunt').hidden) renderHunt();
  });
  $('huntPill').addEventListener('click', () => { $('hunt').hidden = !$('hunt').hidden; if (!$('hunt').hidden) { renderHunt(); track('hunt_view', { kind: 'hud' }); } });
  $('huntClose').addEventListener('click', () => { $('hunt').hidden = true; });
  function renderHunt() {
    const items = huntItems().slice(0, 4);
    if (!items.length) { $('huntBody').innerHTML = '<p class="empty">Tap a building, then <b>Save to My Hunt</b>. Up to four sit side by side here.</p>'; return; }
    const ch = i => i.checks || {};
    const best = (f, lowIsGood) => { const v = items.map(i => f(ch(i))).filter(x => x != null); return v.length > 1 ? (lowIsGood ? Math.min(...v) : Math.max(...v)) : null; };
    const bRoad = best(c => c.road_db, true), bSun = best(c => c.sun_min, false), bRent = best(c => c.rent_median, true), bSt = best(c => c.station_min, true);
    const cell = (v, b, fmt) => v == null ? '<span class="unk">—</span>' : `<span class="${v === b ? 'best' : ''}">${fmt(v)}</span>`;
    const rows = [
      ['Home', i => `<button type="button" data-go="${esc(i.key)}">${esc(i.label)}</button><button type="button" class="rm" data-rm="${esc(i.key)}" aria-label="Remove">×</button>`],
      ['Road noise', i => cell(ch(i).road_db, bRoad, v => v + ' dB est.')],
      ['Aircraft', i => ch(i).aircraft ? (ch(i).aircraft.hit ? `<span class="hit">ANEF ${esc(ch(i).aircraft.band || '')}</span>` : 'outside') : '<span class="unk">—</span>'],
      ['Sun', i => cell(ch(i).sun_min, bSun, H.hm)],
      ['Rent', i => cell(ch(i).rent_median, bRent, v => money(v) + '/wk ' + (i.beds || '') + 'b')],
      ['Station', i => cell(ch(i).station_min, bSt, v => v + ' min walk')],
      ['Flood · fire', i => [ch(i).flood ? (ch(i).flood.hit ? '<span class="hit">flood</span>' : 'no flood map') : '—', ch(i).bushfire ? (ch(i).bushfire.hit ? '<span class="hit">bush fire</span>' : 'not prone') : '—'].join(' · ')],
      ['School', i => esc(ch(i).school || '—')],
    ];
    $('huntBody').innerHTML = `<table>${rows.map(([h, f]) => `<tr><th>${h}</th>${items.map(i => `<td>${f(i)}</td>`).join('')}</tr>`).join('')}</table>`;
  }
  $('huntBody').addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]'), go = e.target.closest('[data-go]');
    if (rm) { const b = store.get(); b.items = (b.items || []).filter(i => i.key !== rm.dataset.rm); store.set(b); renderHunt(); markSaved(); }
    else if (go) { const it = huntItems().find(i => i.key === go.dataset.go); if (it && it.lngLat) { $('hunt').hidden = true; pickPoint(it.lngLat, 'hunt', it.label); } }
  });
  markSaved();
})();
