/* Listing Winner (SHOWHAUS Agent Studio v1): address → a printable seller proposal.
   Server facts: GET /api/hud/point (src/hud.js). From the map tiles: sun on 21 June (the NSW Apartment Design Guide
   benchmark is 2 h of direct sun between 9 am and 3 pm mid-winter), today and 21 December; road-noise estimate; walking times.
   Nothing invented: unknown says unknown; estimates carry "est."; the pitch lists only facts that are true here. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const C = window.ShowhausCore, H = window.HudCore, SG = window.AtlasShadowGeometry;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const qs = new URLSearchParams(location.search);
  const track = (n, p = {}) => { try { window.SH && SH.track(n, { utm_source: qs.get('src') || undefined, ...p }); } catch { /* never breaks */ } };
  const money = v => '$' + Math.round(v).toLocaleString('en-AU');
  const year = new Date().getFullYear(), today = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
  const WINTER = `${year}-06-21`, SUMMER = `${year}-12-21`;
  const unk = t => `<span class="unk">${esc(t)}</span>`;
  $('print').addEventListener('click', () => { track('winner_print'); window.print(); });
  $('f').addEventListener('submit', async e => {
    e.preventDefault();
    const a = $('a').value.trim(); if (a.length < 5) return msg('Type the full street address');
    msg('Finding the address…');
    const r = await fetch('/api/suggest/address?q=' + encodeURIComponent(a)).then(r => r.json()).catch(() => ({ results: [] }));
    const hit = (r.results || []).find(x => x.kind === 'address');
    if (!hit) return msg('That is not in the NSW address register — start with the house or unit number');
    location.search = '?a=' + encodeURIComponent(hit.label) + '&ll=' + hit.lngLat.map(n => n.toFixed(5)).join(',');
  });
  const msg = t => { $('msg').textContent = t; };
  const ll = (qs.get('ll') || '').split(',').map(Number), label = qs.get('a');
  if (label) $('a').value = label;
  if (ll.length !== 2 || !ll.every(Number.isFinite)) { if (label) { $('a').value = label; $('f').requestSubmit(); } track('winner_view', { kind: 'empty' }); return; }
  $('empty').hidden = true; $('doc').hidden = false;
  $('title').textContent = label || 'This property';
  $('when').textContent = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
  track('winner_view', { kind: 'build' });
  msg('Building the proposal…');

  const map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/dark', center: ll, zoom: 17.6, pitch: 62, bearing: -25, interactive: false, attributionControl: { compact: true }, preserveDrawingBuffer: true, fadeDuration: 0 });
  const server = fetch('/api/hud/point?ll=' + ll.map(n => n.toFixed(5)).join(',')).then(r => r.json()).catch(() => null);
  map.on('load', () => {
    const layers = map.getStyle().layers, lab = (layers.find(l => l.type === 'symbol') || {}).id;
    for (const l of layers) if (l['source-layer'] === 'building' && l.type === 'fill') map.setLayoutProperty(l.id, 'visibility', 'none');
    map.addSource('shadow', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'shadow', type: 'fill', source: 'shadow', paint: { 'fill-color': '#000', 'fill-opacity': 0.45 } }, lab);
    map.addLayer({ id: 'b3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', paint: { 'fill-extrusion-color': '#2b3a58', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-opacity': 0.95 } }, lab);
    map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'sel', type: 'fill-extrusion', source: 'sel', paint: { 'fill-extrusion-color': '#ffb547', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 1 } });
    map.once('idle', build);
  });

  async function build() {
    const p = map.project(ll);
    // The register point often sits in the front yard: take the nearest footprint within ~25 px.
    const f = map.queryRenderedFeatures([[p.x - 25, p.y - 25], [p.x + 25, p.y + 25]], { layers: ['b3d'] })[0];
    const poly = f ? H.tappedPolygon(f.toJSON().geometry, ll) : null, ring = poly ? poly[0] : null;
    if (poly) map.getSource('sel').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { h: (Number(f.properties.render_height) || 6) + 1.2 }, geometry: { type: 'Polygon', coordinates: poly } }] });
    else { map.addLayer({ id: 'pin', type: 'circle', source: { type: 'geojson', data: { type: 'Point', coordinates: ll } }, paint: { 'circle-radius': 10, 'circle-color': 'rgba(255,181,71,.3)', 'circle-stroke-color': '#ffb547', 'circle-stroke-width': 2.5 } }); }
    const probe = ring ? H.northProbe(ring) : ll;
    const box = 260 / 111000;
    const others = map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' }).map(x => ({ type: 'Feature', id: x.id, properties: x.properties, geometry: x.geometry }))
      .filter(x => { const r = x.geometry.type === 'Polygon' ? x.geometry.coordinates[0] : x.geometry.coordinates[0][0]; return r && Math.abs(r[0][0] - ll[0]) < box * 1.2 && Math.abs(r[0][1] - ll[1]) < box; }); // the home itself shades its own north side too
    const sun = day => C.sunMinutesAtPoint({ lng: probe[0], lat: probe[1] }, others, day, SG.castBuilding);
    const adg = sunWindow(probe, others, WINTER, 540, 900);
    const S = { winter: sun(WINTER), today: sun(today), summer: sun(SUMMER), adg };
    // Mid-winter noon shadows on the cover: the picture a vendor asks about.
    const noon = C.solarPosition(ll[1], ll[0], WINTER, 720);
    map.getSource('shadow').setData(SG.buildShadowGeoJSON(map.queryRenderedFeatures({ layers: ['b3d'] }).map(x => ({ type: 'Feature', id: x.id, properties: x.properties, geometry: x.toJSON().geometry })), noon, { maxBuildings: 700 }));
    map.setLight({ anchor: 'map', position: [1.4, noon.azimuth, 90 - noon.elevation], intensity: 0.5 });
    const lines = [];
    for (const x of map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation' })) { const gg = x.geometry; for (const c of gg.type === 'LineString' ? [gg.coordinates] : gg.type === 'MultiLineString' ? gg.coordinates : []) lines.push({ cls: x.properties.class, name: x.properties.name || null, coords: c }); }
    const N = H.roadNoise(ll, lines);
    const graph = H.buildGraph(lines), reach = H.walkReach(graph, ll, 1200);
    const pois = map.querySourceFeatures('openmaptiles', { sourceLayer: 'poi' }).filter(x => x.geometry.type === 'Point');
    const near = t => reach ? H.nearestOnFoot(graph, reach, pois.filter(x => t(x.properties)).map(x => ({ name: x.properties.name || x.properties.subclass, c: x.geometry.coordinates }))) : null;
    const W = { station: near(q => q.class === 'railway' && /station|halt|tram_stop/.test(q.subclass || '')), grocer: near(q => /supermarket|grocery/.test(q.subclass || q.class || '')), park: near(q => q.class === 'park' || q.subclass === 'park'), cafe: near(q => q.class === 'cafe' || q.subclass === 'cafe') };
    const D = await server;
    render(S, N, W, D, others);
    msg(''); $('print').disabled = false;
  }
  // Direct-sun minutes inside a clock window (9 am–3 pm for the ADG mid-winter test).
  function sunWindow(pt, bs, day, from, to, step = 10) {
    let sun = 0;
    for (let m = from; m < to; m += step) {
      const p = C.solarPosition(pt[1], pt[0], day, m); if (p.elevation <= 6) continue;
      let shaded = false;
      for (const b of bs) { const poly = SG.castBuilding(b, p, { maxLengthMeters: 220 }); if (!poly) continue; const rings = poly.geometry.coordinates.map(c => c[0]); if (rings.some(r => C.pointInRing(pt[0], pt[1], r))) { shaded = true; break; } }
      if (!shaded) sun += step;
    }
    return sun;
  }

  function render(S, N, W, D, others) {
    const c = (D && D.checks) || {}, beds = 2, rr = D && D.rent && D.rent.by, rent = rr && rr['b' + beds] && rr['b' + beds][0] >= 10 ? rr['b' + beds] : null;
    $('sub').textContent = [D && D.suburb, D && D.postcode, c.zoning && c.zoning.code ? 'Zone ' + c.zoning.code + ' ' + (c.zoning.name || '') : null].filter(Boolean).join(' · ');
    if (D && D.label && !label) $('title').textContent = D.label;
    $('nums').innerHTML = [
      [(others.length < 6 ? '≤ ' : '') + H.hm(S.adg), `mid-winter sun 9am–3pm<span class="est">EST</span>${others.length < 6 ? '<br>neighbours not mapped: an upper bound' : ''}`],
      [N ? N.db + ' dB' : '—', 'traffic noise<span class="est">EST</span>'],
      [rent ? money(rent[1]) : '—', `median ${beds}-bed rent /wk`],
      [W.station ? W.station.min + ' min' : '15+ min', 'walk to a station<span class="est">EST</span>'],
    ].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
    const mx = Math.max(S.summer.daylightMinutes, 1), bar = (v, l) => `<div style="height:${Math.max(4, v / mx * 100)}%"><span>${l}</span></div>`;
    $('cSun').querySelector('.cb').innerHTML = `<div class="bars">${bar(S.winter.sunMinutes, 'Jun 21')}${bar(S.today.sunMinutes, 'today')}${bar(S.summer.sunMinutes, 'Dec 21')}</div><p style="margin-top:20px"><b>${H.hm(S.adg)}</b> of direct sun 9 am–3 pm on 21 June ${S.adg >= 120 && others.length >= 6 ? '<span class="good">— meets the 2 h NSW Apartment Design Guide benchmark</span>' : S.adg >= 120 ? '' : '<span class="bad">— under the 2 h ADG benchmark</span>'}</p><p>Whole day: ${H.hm(S.winter.sunMinutes)} in winter, ${H.hm(S.summer.sunMinutes)} in summer, at the north face, from ${others.length} mapped neighbouring buildings${others.length < 6 ? ' — few are mapped here, so check on site' : ''}.</p>`;
    const a = c.aircraft;
    $('cNoise').querySelector('.cb').innerHTML = (N ? `<p class="big">${N.db} dB(A) <span class="est">EST</span></p><p><b>${H.noiseWord(N.db)}</b> — loudest: ${esc(N.loudest.label)}${N.loudest.name ? ' (' + esc(N.loudest.name) + ')' : ''} ${N.loudest.d} m away</p>` : `<p>${unk('No mapped road within 600 m')}</p>`)
      + `<p>${a == null ? unk('Aircraft noise could not be checked just now') : a.hit ? `<span class="bad">Sydney Airport ANEF ${esc(a.band || '')}</span>` : '<span class="good">Outside the airport noise contours</span>'}</p>`;
    $('cRent').querySelector('.cb').innerHTML = rr ? [1, 2, 3, 4].map(b => { const r = rr['b' + b]; return `<p>${b}${b === 4 ? '+' : ''} bed: ${r && r[0] >= 10 ? `<b>${money(r[1])}</b>/wk <span class="unk" style="font-style:normal">(${money(r[2])}–${money(r[3])}, n=${r[0]})</span>` : unk('too few bonds')}</p>`; }).join('') + `<p class="unk" style="font-style:normal">New leases, postcode ${esc(D.postcode)}, NSW rental bonds</p>` : `<p>${unk('No bond data for this postcode')}</p>`;
    const wl = (ic, x, w) => `<p>${ic} ${x ? `<b>${x.min} min</b> ${esc(x.name || w)}` : unk('no ' + w + ' within 15 min')}</p>`;
    $('cWalk').querySelector('.cb').innerHTML = wl('🚆', W.station, 'station') + wl('🛒', W.grocer, 'supermarket') + wl('🌳', W.park, 'park') + wl('☕', W.cafe, 'café') + '<p class="unk" style="font-style:normal">Along mapped streets at 4.8 km/h</p>';
    const sz = D && D.schools && D.schools.zones;
    $('cSchool').querySelector('.cb').innerHTML = sz ? (sz.length ? sz.map(z => `<p><b>${esc(z.name)}</b> · ${z.type === 'PRIMARY' ? 'primary' : 'high'} ${esc(z.years)}</p>`).join('') + `<p class="unk" style="font-style:normal">${D.schools.enrolmentYear} government intake zones (DoE)</p>` : `<p>${unk('Not in a government school intake zone')}</p>`) : `<p>${unk('unavailable')}</p>`;
    $('cRisk').querySelector('.cb').innerHTML = [
      c.zoning ? `<p>Zone <b>${esc((c.zoning.code || '') + ' ' + (c.zoning.name || ''))}</b></p>` : `<p>${unk('zoning unknown')}</p>`,
      c.flood ? `<p class="${c.flood.hit ? 'bad' : ''}">${esc(c.flood.text)}</p>` : `<p>${unk('flood unknown')}</p>`,
      c.bushfire ? `<p class="${c.bushfire.hit ? 'bad' : ''}">${esc(c.bushfire.text)}</p>` : `<p>${unk('bush fire unknown')}</p>`,
      c.canopy ? `<p>Tree canopy ${c.canopy.pct}% of the block</p>` : '',
    ].join('');
    // Only true, positive, checkable lines go in the pitch.
    const P = [];
    if (S.adg >= 120 && others.length >= 6) P.push(`<b>Winter sun:</b> ${H.hm(S.adg)} of direct sun between 9 am and 3 pm on the shortest day — the NSW Apartment Design Guide asks for 2 h.`);
    if (N && N.db < 55) P.push(`<b>Quiet street:</b> estimated ${N.db} dB(A) from traffic; the nearest busy road is ${N.loudest.d} m away.`);
    if (a && !a.hit && !a.partial) P.push('<b>No flight path contour:</b> outside the Sydney Airport ANEF 2039 and Western Sydney Airport noise maps.');
    if (W.station && W.station.min <= 12) P.push(`<b>${W.station.min} minutes on foot</b> to ${esc(W.station.name || 'a station')}.`);
    if (sz && sz.length) P.push(`<b>School zones:</b> ${sz.map(z => esc(z.name)).join(' and ')}.`);
    if (c.bushfire && !c.bushfire.hit) P.push('<b>Not on bush fire prone land</b> (NSW RFS certified map).');
    if (c.zoning && /R3|R4|MU1|E1|E2/.test(c.zoning.code || '')) P.push(`<b>Zone ${esc(c.zoning.code)}</b> allows more than a single house — a point for builders and investors.`);
    if (rent) P.push(`<b>Rental demand:</b> ${beds}-bed homes here lease for a median ${money(rent[1])} a week (${rent[0]} new bonds in a year).`);
    $('pitch').innerHTML = P.length ? P.map(x => `<li>${x}</li>`).join('') : '<li class="unk">Nothing here clears the bar on its own — lead with the home itself.</li>';
    $('sales').innerHTML = 'NSW Valuer General sales are not connected to SHOWHAUS yet, so comparable sales are not shown. <span contenteditable="true" style="border-bottom:1px dashed #aaa">Add your own comparables here.</span>';
    $('src').textContent = 'Sources: ' + [...new Set(Object.values((D && D.sources) || {}).filter(Boolean).map(s => s.split(' — ')[0]))].concat(['OpenStreetMap buildings and streets via OpenFreeMap', 'NOAA solar position']).join(' · ') + `. Estimates (est.) are models, not measurements. Checked ${D ? D.checked : today}. showhaus.app`;
    track('winner_built', { kind: P.length + ' points' });
  }
})();
