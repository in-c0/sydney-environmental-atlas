#!/usr/bin/env python3
"""Build the compact data files the SHOWHAUS map HUD reads (CC BY 4.0 sources only).

  dist/showhaus/data/schools-syd.json — NSW DoE primary + secondary intake zones clipped to Greater Sydney,
                                        simplified (~15 m) and quantised to 1e-5 deg. Point-in-polygon in src/hud.js.
  dist/showhaus/data/crime-suburb.json — BOCSAR recorded incidents by suburb: last 12 months total, the same 12
                                        months two years earlier, and the top 3 offence categories. Counts, not rates
                                        (no population joined yet) — the HUD labels them as counts.

Usage: python3 scripts/showhaus_build_hud_data.py --raw DIR
DIR holds catchments.zip (data.nsw.gov.au dataset 8b1e8161…) and SuburbData.zip (bocsarblob … SuburbData.zip).
`node scripts/collect/run.mjs schools crime` downloads both and runs this script.
"""
import csv, io, json, os, sys, zipfile, datetime
import shapefile
from shapely.geometry import shape, box, mapping

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'dist', 'showhaus', 'data')
RAW = sys.argv[sys.argv.index('--raw') + 1] if '--raw' in sys.argv else os.path.join(ROOT, '.cache', 'collect')
SYD = box(150.45, -34.25, 151.40, -33.40)  # Greater Sydney incl. Blue Mountains edge, Central Coast excluded
TOL = 0.00015


def q(geom):
    def ring(r): return [[round(x, 5), round(y, 5)] for x, y in r]
    polys = [geom] if geom.geom_type == 'Polygon' else list(geom.geoms) if geom.geom_type == 'MultiPolygon' else []
    return [[ring(p.exterior.coords)] + [ring(h.coords) for h in p.interiors] for p in polys if not p.is_empty]


def schools():
    z = zipfile.ZipFile(os.path.join(RAW, 'catchments.zip'))
    info = json.loads(z.read('catchment_sf_info.json')) if 'catchment_sf_info.json' in z.namelist() else {}
    out = []
    for kind in ('primary', 'secondary'):
        files = {ext: io.BytesIO(z.read(f'catchments_{kind}.{ext}')) for ext in ('shp', 'shx', 'dbf')}
        r = shapefile.Reader(shp=files['shp'], shx=files['shx'], dbf=files['dbf'])
        names = [f[0] for f in r.fields[1:]]
        for sr in r.iterShapeRecords():
            rec = dict(zip(names, sr.record))
            g = shape(sr.shape.__geo_interface__)
            if not g.is_valid: g = g.buffer(0)
            if not g.intersects(SYD): continue
            g = g.simplify(TOL, preserve_topology=True)
            years = [y for y in ('KINDERGART', 'YEAR1', 'YEAR2', 'YEAR3', 'YEAR4', 'YEAR5', 'YEAR6', 'YEAR7', 'YEAR8', 'YEAR9', 'YEAR10', 'YEAR11', 'YEAR12') if rec.get(y) == 'Y']
            span = ('K' if years and years[0] == 'KINDERGART' else years[0].replace('YEAR', '') if years else '') + ('–' + years[-1].replace('YEAR', '') if len(years) > 1 else '')
            minx, miny, maxx, maxy = g.bounds
            out.append({'id': str(rec['USE_ID']), 'name': rec['USE_DESC'], 'type': rec['CATCH_TYPE'], 'years': span,
                        'bb': [round(minx, 5), round(miny, 5), round(maxx, 5), round(maxy, 5)], 'p': q(g)})
    doc = {'generatedAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'enrolmentYear': info.get('current_enrolment_year'),
           'source': {'name': 'NSW Department of Education — School intake zones (catchment areas) for NSW government schools',
                      'url': 'https://data.nsw.gov.au/data/dataset/nsw-education-school-intake-zones-catchment-areas-for-nsw-government-schools', 'licence': 'CC BY 4.0'},
           'note': 'Government schools only (no selective, private or Catholic schools). DoE says zones can change; check with the school before you sign.',
           'zones': out}
    p = os.path.join(OUT, 'schools-syd.json')
    json.dump(doc, open(p, 'w'), separators=(',', ':'))
    print(f'schools: {len(out)} zones → {p} ({os.path.getsize(p) // 1024} KB)')


def crime():
    z = zipfile.ZipFile(os.path.join(RAW, 'SuburbData.zip'))
    name = [n for n in z.namelist() if n.lower().endswith('.csv')][0]
    rd = csv.reader(io.TextIOWrapper(z.open(name), encoding='utf-8-sig'))
    head = next(rd)
    months = head[3:]
    last, prev = list(range(len(head) - 12, len(head))), list(range(len(head) - 36, len(head) - 24))
    by = {}
    for row in rd:
        sub = row[0].strip().title()
        if not sub: continue
        def tot(ix): return sum(int(row[i]) for i in ix if row[i].strip().isdigit())
        a, b = tot(last), tot(prev)
        s = by.setdefault(sub, {'n': 0, 'p': 0, 'cat': {}})
        s['n'] += a; s['p'] += b
        s['cat'][row[1]] = s['cat'].get(row[1], 0) + a
    rows = {k: [v['n'], v['p'], [[c, n] for c, n in sorted(v['cat'].items(), key=lambda x: -x[1])[:3] if n]] for k, v in by.items()}
    doc = {'generatedAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
           'window': [months[last[0] - 3], months[last[-1] - 3]], 'compare': [months[prev[0] - 3], months[prev[-1] - 3]],
           'source': {'name': 'NSW Bureau of Crime Statistics and Research — Crime by offence by NSW suburb', 'url': 'https://data.nsw.gov.au/data/dataset/crime-by-offence-by-nsw-suburb', 'licence': 'CC BY 4.0'},
           'note': 'Recorded incidents (reported to and recorded by NSW Police), not victimisation. Counts, not rates per resident.',
           'fields': ['last12', 'same12TwoYearsEarlier', 'top3'], 'suburbs': rows}
    p = os.path.join(OUT, 'crime-suburb.json')
    json.dump(doc, open(p, 'w'), separators=(',', ':'))
    print(f'crime: {len(rows)} suburbs, window {doc["window"]} → {p} ({os.path.getsize(p) // 1024} KB)')


if __name__ == '__main__':
    want = [a for a in sys.argv[1:] if a in ('schools', 'crime')] or ['schools', 'crime']
    if 'schools' in want: schools()
    if 'crime' in want: crime()
