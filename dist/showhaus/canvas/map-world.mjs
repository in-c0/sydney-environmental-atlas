// The city world: MapLibre over OpenStreetMap tiles, the same source as the SHOWHAUS homepage. Loaded the first time a map mode opens.
// The home on the canvas is a design without an address, so it is never drawn here.
const JS = 'https://unpkg.com/maplibre-gl@5.24.0/dist/maplibre-gl.js', CSS = 'https://unpkg.com/maplibre-gl@5.24.0/dist/maplibre-gl.css';
let lib = null;
function load() {
  return lib ??= new Promise((ok, bad) => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CSS; document.head.append(l);
    const s = document.createElement('script'); s.src = JS; s.onload = () => ok(globalThis.maplibregl); s.onerror = () => { s.remove(); lib = null; bad(new Error('The map library did not load.')); }; document.head.append(s);
  });
}
const FC = (f = []) => ({ type: 'FeatureCollection', features: f });
export async function createMapWorld({ container, view, reduced, on }) {
  const gl = await load();
  const map = new gl.Map({ container, style: 'https://tiles.openfreemap.org/styles/dark', ...view, maxBounds: [[149.6, -34.9], [152.6, -32.6]], attributionControl: false, fadeDuration: 0, keyboard: true, pitchWithRotate: true });
  map.on('styleimagemissing', e => { if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); }); // the style names a wood pattern it does not ship
  map.addControl(new gl.AttributionControl({ compact: true }), 'bottom-right');
  await new Promise((ok, bad) => { const t = setTimeout(() => bad(new Error('The map tiles did not answer in 20 seconds.')), 20000);
    map.once('load', () => { clearTimeout(t); ok(); }); map.once('error', e => { if (!map.isStyleLoaded()) { clearTimeout(t); bad(new Error('The map tiles did not load.')); } }); }).catch(e => { map.remove(); throw e; });
  const layers = map.getStyle().layers, label = (layers.find(l => l.type === 'symbol') || {}).id;
  for (const l of layers) if (l['source-layer'] === 'building' && l.type === 'fill') map.setLayoutProperty(l.id, 'visibility', 'none');
  // The stock dark style hides water against land. These keep it dark but readable.
  for (const l of layers) { if (l.type === 'background') map.setPaintProperty(l.id, 'background-color', '#1b211f'); else if (l.type === 'fill' && /water/.test(l.id)) map.setPaintProperty(l.id, 'fill-color', '#10262e'); else if (l.type === 'fill' && /park|wood|grass|landcover/.test(l.id) && !map.getPaintProperty(l.id, 'fill-pattern')) map.setPaintProperty(l.id, 'fill-color', '#1d2a24'); else if (l.type === 'line' && /motorway|highway_major|trunk|primary/.test(l.id)) map.setPaintProperty(l.id, 'line-color', '#4a554f'); else if (l.type === 'line' && /highway_minor|path|minor|street/.test(l.id)) map.setPaintProperty(l.id, 'line-color', '#333c38'); else if (l.type === 'symbol') { map.setPaintProperty(l.id, 'text-color', /highway/.test(l.id) ? '#a7b3ac' : '#b9c4bd'); if (l.id === 'highway_name_other') map.setLayerZoomRange(l.id, 14.5, 24); // streets are named once they are what you look at
    map.setPaintProperty(l.id, 'text-halo-color', '#101412'); } }
  for (const s of ['schools', 'area', 'listings', 'place']) map.addSource(s, { type: 'geojson', data: FC(), ...(s === 'listings' ? { promoteId: 'id' } : {}) });
  map.addLayer({ id: 'schools-fill', type: 'fill', source: 'schools', paint: { 'fill-color': '#d0d8de', 'fill-opacity': 0.06 } }, label);
  map.addLayer({ id: 'schools-line', type: 'line', source: 'schools', paint: { 'line-color': '#d0d8de', 'line-width': 1.4, 'line-dasharray': [3, 2] } }, label);
  map.addLayer({ id: 'b3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13, paint: {
    'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#27302c', 30, '#333e39', 120, '#515f57'], 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
    'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.94 } }, label);
  map.addLayer({ id: 'area-fill', type: 'fill', source: 'area', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#a9d5ba', 'fill-opacity': 0.14 } });
  map.addLayer({ id: 'area-line', type: 'line', source: 'area', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#a9d5ba', 'line-width': 2 } });
  map.addLayer({ id: 'area-pt', type: 'circle', source: 'area', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#101412', 'circle-stroke-color': '#a9d5ba', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'listings', type: 'circle', source: 'listings', paint: { 'circle-radius': ['case', ['get', 'on'], 11, 7.5], 'circle-color': ['case', ['get', 'on'], '#a9d5ba', '#f5f7f4'], 'circle-stroke-color': ['case', ['get', 'on'], '#f5f7f4', '#101412'], 'circle-stroke-width': 2.5 } });
  map.addLayer({ id: 'place', type: 'circle', source: 'place', paint: { 'circle-radius': 12, 'circle-color': 'rgba(169,213,186,.2)', 'circle-stroke-color': '#a9d5ba', 'circle-stroke-width': 2.5 } });
  const grab = () => { const c = map.getCenter(); return { center: [+c.lng.toFixed(6), +c.lat.toFixed(6)], zoom: +map.getZoom().toFixed(2), pitch: +map.getPitch().toFixed(1), bearing: +map.getBearing().toFixed(1) }; };
  map.on('click', e => { const r = 14, f = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['listings'] })[0]; on.tap([+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)], f?.properties.id || null); });
  map.on('move', () => on.move(grab())); map.on('moveend', () => on.settle(grab()));
  const c = map.getCanvas(); c.setAttribute('aria-label', 'Map of Sydney. Arrow keys move the map, plus and minus zoom.');
  return { map, view: grab, resize: () => map.resize(),
    to: (v, ms) => map.easeTo({ ...v, duration: reduced() ? 0 : ms ?? 560, essential: true }), jump: v => map.jumpTo(v),
    set(id, features) { map.getSource(id).setData(FC(features)); }, visible(id, v) { map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none'); } };
}
