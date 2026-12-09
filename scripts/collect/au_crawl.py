#!/usr/bin/env python3
"""SHOWHAUS overnight AU crawl: Homely suburb reviews + rent.com.au rental listings.

    python3 scripts/collect/au_crawl.py                 # both sources, Greater Sydney first, then the rest of AU
    python3 scripts/collect/au_crawl.py reviews         # Homely only
    python3 scripts/collect/au_crawl.py listings        # rent.com.au only
    python3 scripts/collect/au_crawl.py --hours 9       # stop after N hours (default 10)
    python3 scripts/collect/au_crawl.py --status        # print progress

Output (gitignored): .cache/collect/au/
  suburbs.json              suburb slugs (from Homely's suburb-profile sitemap), Sydney first
  reviews.jsonl             one line per Homely suburb: rating, rank, great-for/not-great-for, every review + replies
  listings.jsonl            one line per rent.com.au listing (search-page record, then upgraded with the detail page)
  status.json               progress, per-host state, last errors
Reviews are verbatim from the source page (never generated); each row keeps its source URL and fetch time.

Load rules (same as scripts/collect/run.mjs): robots.txt read and obeyed per host, one request in flight per host,
>= max(Crawl-delay, GAP) seconds between requests to a host, a 403/429/challenge page stops that host for the run.
Agent phone numbers / emails are dropped from listings; company names are kept.
"""
from __future__ import annotations

import gzip
import json
import os
import random
import re
import sys
import threading
import time
import urllib.error
import urllib.request
import urllib.robotparser
from datetime import datetime, timezone
from html import unescape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / '.cache' / 'collect' / 'au'
OUT.mkdir(parents=True, exist_ok=True)
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
GAP = {'www.homely.com.au': 4.0, 'www.rent.com.au': 3.0}
LISTING_PAGES_PER_SUBURB = 2      # 25 listings a page; rent.com.au search also returns nearby suburbs
DETAIL_PER_SUBURB = 20            # detail pages carry description, features, floor plans in the gallery

args = sys.argv[1:]
HOURS = float(args[args.index('--hours') + 1]) if '--hours' in args else 10.0
DEADLINE = time.time() + HOURS * 3600
now = lambda: datetime.now(timezone.utc).isoformat(timespec='seconds')

status = {'started': now(), 'hours': HOURS, 'hosts': {}, 'reviews': {'suburbs': 0, 'reviews': 0},
          'listings': {'search_pages': 0, 'listings': 0, 'detailed': 0}, 'errors': []}
lock = threading.Lock()


def save_status():
    with lock:
        status['updated'] = now()
        (OUT / 'status.json').write_text(json.dumps(status, indent=1))


class Blocked(Exception):
    pass


class Host:
    def __init__(self, host):
        self.host, self.last, self.blocked = host, 0.0, None
        self.rp = urllib.robotparser.RobotFileParser()
        try:
            txt = self._raw(f'https://{host}/robots.txt').decode('utf-8', 'replace')
        except Exception:
            txt = ''
        self.rp.parse(txt.splitlines())
        self.gap = max(GAP.get(host, 3.0), float(self.rp.crawl_delay('*') or 0))
        status['hosts'][host] = {'state': 'ok', 'gap_s': self.gap, 'requests': 0}

    def _raw(self, url):
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en-AU,en;q=0.9',
                                                   'Accept-Encoding': 'gzip'})
        with urllib.request.urlopen(req, timeout=40) as r:
            body = r.read()
            if r.headers.get('Content-Encoding') == 'gzip' or body[:2] == b'\x1f\x8b':
                body = gzip.decompress(body)
            return body

    def get(self, url):
        if self.blocked:
            raise Blocked(self.blocked)
        if not self.rp.can_fetch('*', url):
            raise PermissionError('robots.txt disallows ' + url)
        wait = self.last + self.gap + random.uniform(0, 1.5) - time.time()
        if wait > 0:
            time.sleep(wait)
        self.last = time.time()
        status['hosts'][self.host]['requests'] += 1
        try:
            body = self._raw(url).decode('utf-8', 'replace')
        except urllib.error.HTTPError as e:
            if e.code in (403, 429):
                self.blocked = f'HTTP {e.code} at {url}'
                status['hosts'][self.host]['state'] = 'blocked: ' + self.blocked
                raise Blocked(self.blocked)
            raise
        if re.search(r'cf-chl|Just a moment\.\.\.|KPSDK', body[:5000]):
            self.blocked = 'challenge page at ' + url
            status['hosts'][self.host]['state'] = 'blocked: ' + self.blocked
            raise Blocked(self.blocked)
        return body


def log_err(where, e):
    with lock:
        status['errors'] = (status['errors'] + [f'{now()} {where}: {type(e).__name__} {e}'])[-40:]


# ---------- suburb list (Homely sitemap; same slug format as rent.com.au) ----------
SYD = [(2000, 2234), (2555, 2574), (2745, 2786)]
MEL = [(3000, 3207), (3335, 3341), (3427, 3442), (3750, 3810), (3910, 3944), (3975, 3978)]


def suburb_order(slug):
    m = re.search(r'-(nsw|vic|qld|wa|sa|tas|act|nt)-(\d{4})$', slug)
    if not m:
        return 9, slug
    st, pc = m.group(1), int(m.group(2))
    if st == 'nsw' and any(a <= pc <= b for a, b in SYD):
        return 0, slug
    if st == 'vic' and any(a <= pc <= b for a, b in MEL):
        return 1, slug
    return 2 + ['nsw', 'qld', 'vic', 'act', 'wa', 'sa', 'tas', 'nt'].index(st), slug


def suburbs(homely):
    f = OUT / 'suburbs.json'
    if f.exists():
        return json.loads(f.read_text())
    slugs, page = [], 1
    while True:
        try:
            xml = homely.get(f'https://www.homely.com.au/sitemap-suburb-profiles-page-{page}.xml')
        except Exception as e:
            if page == 1:
                raise
            break
        found = re.findall(r'<loc>https://www\.homely\.com\.au/suburb-profile/([^<]+)</loc>', xml)
        if not found:
            break
        slugs += found
        page += 1
    slugs = sorted(set(slugs), key=suburb_order)
    f.write_text(json.dumps(slugs))
    return slugs


# ---------- Homely reviews ----------
def text(h):
    return unescape(re.sub(r'<[^>]+>', ' ', h)).replace('\xa0', ' ').strip() if h else ''


def clean(h):
    return re.sub(r'\s+', ' ', text(h)).strip()


def lists_after(block, heading):
    m = re.search(r'<h3[^>]*>' + heading + r'</h3>\s*<ul[^>]*>(.*?)</ul>', block, re.S)
    return [clean(x) for x in re.findall(r'<li[^>]*>(.*?)</li>', m.group(1), re.S)] if m else []


def parse_homely(html, url):
    ld = {}
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
        try:
            for g in json.loads(m.group(1)).get('@graph', []):
                if 'aggregateRating' in g:
                    ld = g['aggregateRating']
        except Exception:
            pass
    rank = re.search(r'Ranked (\d+)\w* best suburb by locals', html)
    head = html.split('id="review-')[0]
    out = {'source': 'homely', 'url': url, 'fetched': now(),
           'rating': ld.get('ratingValue'), 'review_count': ld.get('reviewCount'),
           'rank_in_region': int(rank.group(1)) if rank else None,
           'great_for': lists_after(head, 'Great for'), 'not_great_for': lists_after(head, 'Not great for'),
           'who_lives_here': lists_after(head, 'Who lives here\\?'), 'reviews': []}
    for part in html.split('id="review-')[1:]:
        rid = part.split('"', 1)[0]
        body = part.split('The opinions expressed within this review', 1)[0]
        stars = len(re.findall(r'#icon-star-full', body[:6000])) + 0.5 * len(re.findall(r'#icon-star-half', body[:6000]))
        user = re.search(r'href="/user/([^"]+)"', body)
        title = re.search(r'<h3[^>]*>(.*?)</h3>', body, re.S)
        main = body.split('<h3', 2)
        paras = re.findall(r'<p[^>]*>(.*?)</p>', body.split('id="comment-')[0], re.S)
        replies = []
        for c in body.split('id="comment-')[1:]:
            cu = re.search(r'href="/user/([^"]+)"', c)
            cp = re.search(r'<p[^>]*>(.*?)</p>', c, re.S)
            if cp:
                replies.append({'id': c.split('"', 1)[0], 'user': cu.group(1) if cu else None, 'text': text(cp.group(1))})
        helpful = re.search(r'aria-label="Helpful"[^>]*>.*?</button>\s*<span[^>]*>(\d+)</span>', body, re.S)
        out['reviews'].append({
            'id': rid, 'user': user.group(1) if user else None, 'stars': stars or None,
            'title': clean(title.group(1)).strip('"') if title else None,
            'text': '\n\n'.join(text(p) for p in paras if text(p)),
            'great_for': lists_after(body, 'Great for'), 'not_great_for': lists_after(body, 'Not great for'),
            'who_lives_here': lists_after(body, 'Who lives here\\?'),
            'editors_choice': 'editors-choice.svg' in body[:8000],
            'helpful': int(helpful.group(1)) if helpful else 0, 'replies': replies})
    return out


def done_keys(file, key):
    s = set()
    if file.exists():
        for line in file.open():
            try:
                s.add(json.loads(line)[key])
            except Exception:
                pass
    return s


def run_reviews(homely, slugs):
    f = OUT / 'reviews.jsonl'
    done = done_keys(f, 'suburb')
    status['reviews']['suburbs'] = len(done)
    for slug in slugs:
        if time.time() > DEADLINE:
            break
        if slug in done:
            continue
        url = f'https://www.homely.com.au/suburb-profile/{slug}'
        try:
            row = parse_homely(homely.get(url), url)
        except Blocked:
            break
        except Exception as e:
            log_err('homely ' + slug, e)
            continue
        row['suburb'] = slug
        with lock, f.open('a') as fh:
            fh.write(json.dumps(row, ensure_ascii=False) + '\n')
        status['reviews']['suburbs'] += 1
        status['reviews']['reviews'] += len(row['reviews'])
        if status['reviews']['suburbs'] % 10 == 0:
            save_status()


# ---------- rent.com.au listings ----------
def rsc_stream(html):
    parts = []
    for m in re.finditer(r'self\.__next_f\.push\(\[1,(".*?")\]\)</script>', html, re.S):
        try:
            parts.append(json.loads(m.group(1)))
        except Exception:
            pass
    return ''.join(parts)


def rsc_text_refs(stream):
    refs = {}
    for m in re.finditer(r'(?:^|\n)([0-9a-f]+):T([0-9a-f]+),', stream):
        n = int(m.group(2), 16)
        b = stream[m.end():].encode('utf-8')[:n].decode('utf-8', 'ignore')
        refs['$' + m.group(1)] = b
    return refs


def grab(stream, key):
    dec, res, i = json.JSONDecoder(), [], 0
    while True:
        i = stream.find(f'"{key}":', i)
        if i < 0:
            return res
        j = i + len(key) + 3
        try:
            res.append(dec.raw_decode(stream, j)[0])
        except Exception:
            pass
        i = j


PII = ('contact', 'contacts')


def scrub(p):
    p = {k: v for k, v in p.items() if k not in PII}
    if isinstance(p.get('company'), dict):
        p['company'] = {k: p['company'].get(k) for k in ('id', 'trading_name', 'brand_colour', 'banner_url')}
    return p


def run_listings(rent, slugs):
    f = OUT / 'listings.jsonl'
    seen = done_keys(f, 'id')
    detailed = set()
    if f.exists():
        for line in f.open():
            try:
                r = json.loads(line)
                if r.get('detail'):
                    detailed.add(r['id'])
            except Exception:
                pass
    status['listings'].update(listings=len(seen), detailed=len(detailed))
    for slug in slugs:
        if time.time() > DEADLINE:
            break
        new_ids = []
        for page in range(1, LISTING_PAGES_PER_SUBURB + 1):
            url = f'https://www.rent.com.au/properties/{slug}' + (f'/p{page}' if page > 1 else '')
            try:
                stream = rsc_stream(rent.get(url))
            except Blocked:
                return
            except Exception as e:
                log_err('rent ' + url, e)
                break
            status['listings']['search_pages'] += 1
            pd = next((x for x in grab(stream, 'propertiesData') if isinstance(x, dict) and 'properties' in x), None)
            if not pd or not pd['properties']:
                break
            fresh = 0
            for p in pd['properties']:
                if p.get('id') in seen:
                    continue
                seen.add(p['id'])
                fresh += 1
                row = scrub(p) | {'source': 'rent.com.au', 'search_suburb': slug, 'fetched': now(),
                                  'suburb_median_rent': (pd.get('targeting') or {}).get('rent_median')}
                with lock, f.open('a') as fh:
                    fh.write(json.dumps(row, ensure_ascii=False) + '\n')
                new_ids.append((p['id'], p.get('url')))
                status['listings']['listings'] += 1
            if not fresh or len(pd['properties']) < 25:
                break
        for pid, url in new_ids[:DETAIL_PER_SUBURB]:
            if time.time() > DEADLINE or pid in detailed or not url:
                continue
            try:
                stream = rsc_stream(rent.get(url))
            except Blocked:
                return
            except Exception as e:
                log_err('rent detail ' + url, e)
                continue
            props = [x for x in grab(stream, 'property') if isinstance(x, dict) and x.get('id') == pid]
            if not props:
                continue
            p, refs = props[0], rsc_text_refs(stream)
            for k, v in list(p.items()):
                if isinstance(v, str) and v in refs:
                    p[k] = refs[v]
            row = scrub(p) | {'source': 'rent.com.au', 'search_suburb': slug, 'fetched': now(), 'detail': True}
            with lock, f.open('a') as fh:
                fh.write(json.dumps(row, ensure_ascii=False) + '\n')
            detailed.add(pid)
            status['listings']['detailed'] += 1
        save_status()


def main():
    if '--status' in args:
        print((OUT / 'status.json').read_text() if (OUT / 'status.json').exists() else 'no run yet')
        return
    want = [a for a in args if a in ('reviews', 'listings')] or ['reviews', 'listings']
    homely = Host('www.homely.com.au')
    slugs = suburbs(homely)
    status['suburbs_total'] = len(slugs)
    save_status()
    threads = []
    if 'reviews' in want:
        threads.append(threading.Thread(target=run_reviews, args=(homely, slugs)))
    if 'listings' in want:
        threads.append(threading.Thread(target=run_listings, args=(Host('www.rent.com.au'), slugs)))
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    status['finished'] = now()
    save_status()
    print(json.dumps(status, indent=1))


if __name__ == '__main__':
    main()
