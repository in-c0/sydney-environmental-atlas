#!/usr/bin/env python3
"""Turn the overnight crawl (.cache/collect/au/*.jsonl) into rows for sh_listing / sh_listing_fts / sh_suburb (src/find.js).

    python3 scripts/collect/au_load.py --sqlite .cache/collect/au/showhaus.db     # local SQLite file (tests, local worker)
    python3 scripts/collect/au_load.py --sql .cache/collect/au/load               # SQL files for D1, ≤ 900 rows each:
        npx wrangler d1 execute cvf-feedback-pilot --remote --file .cache/collect/au/load/0001.sql   (one file at a time)

Listings: the newest record per id wins (a detail-page row replaces its search-page row). Floor plans stay in `photos`
with kind 'floorplan'. Reviews: one row per suburb, reviews kept verbatim as JSON.
"""
from __future__ import annotations

import json
import re
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / '.cache' / 'collect' / 'au'
args = sys.argv[1:]

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS sh_listing (id TEXT PRIMARY KEY, source TEXT NOT NULL, url TEXT NOT NULL, address TEXT, suburb TEXT,
     postcode TEXT, state TEXT, lat REAL, lng REAL, rent_week INTEGER, beds INTEGER, baths INTEGER, cars INTEGER, type TEXT,
     pets INTEGER, furnished INTEGER, available TEXT, byline TEXT, description TEXT, features TEXT, photos TEXT,
     walk INTEGER, transit INTEGER, company TEXT, suburb_median INTEGER, fetched TEXT NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS sh_listing_rent ON sh_listing (state, rent_week)",
    "CREATE VIRTUAL TABLE IF NOT EXISTS sh_listing_fts USING fts5(id UNINDEXED, byline, description, features, suburb, tokenize='porter')",
    """CREATE TABLE IF NOT EXISTS sh_suburb (slug TEXT PRIMARY KEY, name TEXT, state TEXT, postcode TEXT, rating REAL, review_count INTEGER,
     rank INTEGER, great_for TEXT, not_great_for TEXT, who_lives_here TEXT, reviews TEXT, source_url TEXT NOT NULL, fetched TEXT NOT NULL)""",
]
L_COLS = ['id', 'source', 'url', 'address', 'suburb', 'postcode', 'state', 'lat', 'lng', 'rent_week', 'beds', 'baths', 'cars', 'type',
          'pets', 'furnished', 'available', 'byline', 'description', 'features', 'photos', 'walk', 'transit', 'company',
          'suburb_median', 'fetched']
S_COLS = ['slug', 'name', 'state', 'postcode', 'rating', 'review_count', 'rank', 'great_for', 'not_great_for', 'who_lives_here',
          'reviews', 'source_url', 'fetched']


def rent(p):
    if isinstance(p.get('weekly_rent_number'), (int, float)) and p['weekly_rent_number'] > 0:
        return int(p['weekly_rent_number'])
    m = re.search(r'\$+\s*([\d,]+)', str(p.get('weekly_rent') or ''))
    return int(m.group(1).replace(',', '')) if m else None


def feats(p):
    out = []
    f = p.get('features')
    if isinstance(f, dict):
        for k, v in f.items():
            out += [str(x.get('name') if isinstance(x, dict) else x) for x in (v if isinstance(v, list) else [v]) if x]
    elif isinstance(f, list):
        out += [str(x.get('name') if isinstance(x, dict) else x) for x in f]
    out += [x.get('description') for x in (p.get('top_4_features') or []) if isinstance(x, dict) and x.get('description')]
    return [x for x in dict.fromkeys(out) if x and x != 'True']


def listing_row(p):
    addr = re.sub(r',\s*$', '', str(p.get('street_address') or '')).strip()
    sub = str(p.get('suburb') or '').title()
    ws = p.get('walkability_score') or {}
    photos = [{'url': g.get('url'), 'kind': 'floorplan' if (g.get('gallery_type') or '').startswith('floor') else 'photo'}
              for g in (p.get('gallery') or []) if isinstance(g, dict) and g.get('url')]
    num = lambda v: float(v) if v not in (None, '') else None
    return {
        'id': f"rent:{p['id']}", 'source': p.get('source', 'rent.com.au'), 'url': p.get('url'),
        'address': f"{addr}, {sub} {str(p.get('state') or '').upper()} {p.get('postcode') or ''}".strip(', '),
        'suburb': sub, 'postcode': p.get('postcode'), 'state': str(p.get('state') or '').upper(),
        'lat': num(p.get('latitude')), 'lng': num(p.get('longitude')), 'rent_week': rent(p),
        'beds': p.get('bedrooms'), 'baths': p.get('bathrooms'), 'cars': p.get('car_spaces'), 'type': p.get('property_type'),
        'pets': 1 if p.get('pets_allowed') else 0, 'furnished': 1 if p.get('furnished') else 0,
        'available': p.get('date_available'), 'byline': p.get('byline'),
        'description': p.get('description') if isinstance(p.get('description'), str) and not p['description'].startswith('$') else None,
        'features': json.dumps(feats(p), ensure_ascii=False), 'photos': json.dumps(photos),
        'walk': ws.get('walk_score'), 'transit': ws.get('transit_score'),
        'company': (p.get('company') or {}).get('trading_name') if isinstance(p.get('company'), dict) else None,
        'suburb_median': p.get('suburb_median_rent'), 'fetched': p.get('fetched'),
    }


def suburb_row(r):
    m = re.match(r'(.+)-(nsw|vic|qld|wa|sa|tas|act|nt)-(\d{4})$', r['suburb'])
    return {
        'slug': r['suburb'], 'name': m.group(1).replace('-', ' ').title() if m else r['suburb'],
        'state': m.group(2).upper() if m else None, 'postcode': m.group(3) if m else None,
        'rating': r.get('rating'), 'review_count': r.get('review_count'), 'rank': r.get('rank_in_region'),
        'great_for': json.dumps(r.get('great_for') or [], ensure_ascii=False),
        'not_great_for': json.dumps(r.get('not_great_for') or [], ensure_ascii=False),
        'who_lives_here': json.dumps(r.get('who_lives_here') or [], ensure_ascii=False),
        'reviews': json.dumps(r.get('reviews') or [], ensure_ascii=False), 'source_url': r['url'], 'fetched': r['fetched'],
    }


def read():
    listings, suburbs = {}, {}
    if (SRC / 'listings.jsonl').exists():
        for line in (SRC / 'listings.jsonl').open():
            try:
                p = json.loads(line)
            except Exception:
                continue
            prev = listings.get(p.get('id'))
            if prev and prev.get('detail') and not p.get('detail'):
                continue
            listings[p.get('id')] = p
    if (SRC / 'reviews.jsonl').exists():
        for line in (SRC / 'reviews.jsonl').open():
            try:
                r = json.loads(line)
                suburbs[r['suburb']] = r
            except Exception:
                pass
    L = [listing_row(p) for p in listings.values() if p.get('id') and p.get('url')]
    # Homely is a restricted provider (Ji 2026-12-10: keep local only): never in the D1 SQL output.
    S = [] if '--listings-only' in args else [suburb_row(r) for r in suburbs.values() if r.get('reviews') or r.get('rating')]
    return L, S


def statements(L, S):
    for r in L:
        yield f"INSERT OR REPLACE INTO sh_listing ({','.join(L_COLS)}) VALUES ({','.join('?' * len(L_COLS))})", [r[c] for c in L_COLS]
        yield 'DELETE FROM sh_listing_fts WHERE id = ?', [r['id']]
        yield ('INSERT INTO sh_listing_fts (id, byline, description, features, suburb) VALUES (?,?,?,?,?)',
               [r['id'], r['byline'] or '', r['description'] or '', ' · '.join(json.loads(r['features'])), r['suburb'] or ''])
    for r in S:
        yield f"INSERT OR REPLACE INTO sh_suburb ({','.join(S_COLS)}) VALUES ({','.join('?' * len(S_COLS))})", [r[c] for c in S_COLS]


def lit(v):
    if v is None:
        return 'NULL'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def main():
    L, S = read()
    if '--sqlite' in args:
        path = args[args.index('--sqlite') + 1]
        con = sqlite3.connect(path)
        for s in SCHEMA:
            con.execute(s)
        for sql, vals in statements(L, S):
            con.execute(sql, vals)
        con.commit()
        print(f'{len(L)} listings, {len(S)} suburbs → {path}')
    if '--sql' in args:
        out = Path(args[args.index('--sql') + 1])
        out.mkdir(parents=True, exist_ok=True)
        for f in out.glob('*.sql'):
            f.unlink()
        batch, n = [';\n'.join(SCHEMA) + ';'], 0
        if '--listings-only' not in args:
            print('refusing: D1 output must use --listings-only (Homely stays local)'); return
        for sql, vals in statements(L, S):
            it = iter(vals)
            batch.append(re.sub(r'\?', lambda _: lit(next(it)), sql) + ';')
            if len(batch) >= 900 or sum(len(x) for x in batch) > 90_000:
                n += 1
                (out / f'{n:04d}.sql').write_text('\n'.join(batch))
                batch = []
        if batch:
            n += 1
            (out / f'{n:04d}.sql').write_text('\n'.join(batch))
        print(f'{len(L)} listings, {len(S)} suburbs → {n} SQL files in {out}')


if __name__ == '__main__':
    main()
