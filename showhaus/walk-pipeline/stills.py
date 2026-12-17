"""Still pictures for the Spatial Canvas (showhaus/canvas/ACCEPTANCE-PHOTO.md). Local and offline: FLUX.2-klein-4B (Apache 2.0) through mflux.

  render <cond dir> <out dir> <seed> <wide|tall|all> [view ...]   make pictures (run through the shared GPU queue)
  align  <cond dir> <raw dir> <seed> <out dir>                    move each onto the model's own edges, trim, report what is left
  detail <cond 3x dir> <out dir> <seed>                            make the small parts in DETAIL again, each from its own enlarged crop
  join   <cond 3x dir> <aligned dir> <detail dir> <seed> <out>    lay those parts into the aligned pictures
  grade  <cond dir> <aligned dir> <out dir>                        bring broad light and wall colour to the model's, keep the fine texture
  place  <aligned dir> <app stills dir> <view> [view ...]        put the pictures a reviewer passed into the app; nothing else goes in
"""
import json, math, os, subprocess, sys
HOME = os.path.expanduser('~')
MODEL = HOME + '/.cache/huggingface/hub/models--black-forest-labs--FLUX.2-klein-4B/snapshots/e7b7dc27f91deacad38e78976d1f2b499d76a294'
TOOL = HOME + '/.local/growth-pipeline/venv/bin/mflux-generate-flux2-edit'
BASE = ('Turn this 3D model view into a real interior photograph for an architecture magazine. Keep the exact camera position, perspective, walls and openings, '
        'and the position, size, colour and outline of every object. Keep every object that is in the view, add nothing, remove nothing. '
        'Bright airy midday light with the same sun patches, light natural oak, pale oak floorboards, smooth plain bare white walls. Fine real texture, soft contact shadows, neutral white balance. ')
# Name only what a view really shows. Words about a garden, a door or a television make the model invent one where there is none.
GARDEN = 'Through the clear glass in black aluminium frames: green lawn, a dark blue-grey fence, gum trees, blue sky. '
SOFA = 'Cream linen sofa with one rust cushion and one teal cushion. '
PLANT = 'At the left edge one plant with soft green leaves in one white pot. '
TABLE = 'Outside the glass, under the flat patio roof, a plain rectangular timber table with straight black steel legs and two plain benches with black ends stand on grey timber decking. '
DINING = 'Light oak dining table with eight white upholstered chairs on thin black legs, a white vase with green leaves, a white cone pendant on a thin cord. '
KITCH = 'White handleless kitchen, white stone benchtops, black tap, black oven and cooktop. '
BLIND = 'This view has no window at all: every wall is solid and white. '
VIEWS = {
    'buildtec-erina': [('Living', SOFA + PLANT + 'Oak coffee table with a teal book and a white bowl, white floor lamp. A wide window behind the sofa and a second small window beside the dining table. The whole room, also under the dining table and chairs, has one continuous pale oak floor. ' + DINING + GARDEN + 'Outside stands one plain timber table with black legs. '),
        ('Dining', DINING + 'One small window at left and one wide four-panel glass sliding door. ' + GARDEN + TABLE), ('Kitchen', KITCH + 'White island with a white bowl, no stools, two white cone pendants, black tap over a flat steel sink under the window. At the far left edge a narrow strip of a glass door in a black frame, with lawn, fence and a flat patio roof seen only through that glass. Right of the black frame the wall is solid, opaque and white from floor to ceiling. '),
        ('Alfresco', 'Covered deck of grey timber boards under a flat roof, one dark steel post, a clean plain rectangular timber table with straight black legs and two plain benches with black ends, green lawn, dark blue-grey fence, gum trees. The outside wall is smooth, painted pale grey, in shade. A four-panel sliding door of clear transparent glass, the dining room visible through every panel. Through the window a white kitchen with one steel two-door fridge, a plain cream door beside it, a television and the end of a cream sofa. '), ('From the hall', 'Back of a cream linen sofa with one teal cushion in front. Plain white sliding door at right without a handle. At the far right edge the side of one framed picture in brown and ochre. ' + DINING + GARDEN + TABLE)],
    'buildtec-avalon': [('Kitchen', KITCH + 'Large white island in front with a steel sink, a black tap and a white bowl, light oak round stools, two white cone pendants, tall plain white cupboards at left, smooth white panels without knobs. At right a wide sliding glass door with slim uprights, a flat patio roof outside above it, grey timber decking and the corner of a plain timber bench. ' + GARDEN),
        ('Dining', BLIND + DINING + PLANT + 'Cream sofa, a flat black television on the white wall, long oak low cabinet, one framed abstract picture in brown and ochre, exactly one floor lamp, at the left, with a white shade and a black stand, white sliding cupboard doors at right. '),
        ('Family', BLIND + 'Large cream linen sofa at right with one teal cushion at its far end and one rust cushion near the camera. Flat black television on the white wall, long light oak low cabinet, oak coffee table with a white bowl and a teal book, pale rug. In the corner a small cream sofa with exactly one cushion, dark grey, on its right seat, and above it one framed abstract painting in brown and ochre. '),
        ('Alfresco', 'Covered deck of grey timber boards under a flat roof, with a clean new plain rectangular timber table on straight black legs and two plain benches, a leafy plant in a dark pot, a wide sliding glass door standing open. Inside: a white kitchen island with a black tap, a steel two-door fridge with a centre seam between tall white cupboards, an oak dining table with white chairs. At left the sunlit white wing of the house with two windows, rooms visible through them. Green lawn, dark blue-grey fence. '),
        ('From the hall', DINING + KITCH + 'White island with four round oak stools on black legs, two small white cone pendants, plain white walls at left. ' + GARDEN),
        ('Family from the hall', SOFA + 'White floor lamp, one green plant in one white pot, flat black television on the white wall, long oak low cabinet, oak coffee table with a teal book and a white bowl, pale rug. ' + GARDEN)]}
# Small, far things drift when the whole room is drawn at once. Each box (left, top, right, bottom of the trimmed picture) is drawn again large.
CLOSE = ('Turn this 3D model view into a real photograph. Keep the exact outline, position, count and colour of everything in it; add nothing, remove nothing. Fine real texture, soft midday light, neutral white balance. ')
OUT = 'Clear blue sky above the dark blue-grey fence, round leafy trees behind the fence, green lawn, no buildings. '
BENCH = 'On grey timber decking one plain rectangular timber table with straight square black legs and two plain benches. '
DETAIL = {
    'buildtec-erina-0-wide': [((.60, .22, 1, .86), 'Oak dining table and white chairs with black legs on one continuous pale oak indoor floor, white cone pendant, black framed glass doors, outside a timber table on grey decking. ' + OUT)],
    'buildtec-erina-1-wide': [((.49, .21, .90, .78), 'Wide glass sliding door of four clear panes in black aluminium frames, a dark steel post outside at left, a flat plain grey patio roof. ' + BENCH + OUT)],
    'buildtec-erina-2-wide': [((0, 0, .20, 1), 'At left a strip of a glass door in a black frame, outside a plain flat patio roof, grey decking. Right of the frame a solid plain white wall and white skirting on a pale oak floor. ' + OUT)],
    'buildtec-erina-3-wide': [((.05, .18, .36, .68), 'Black framed window of two panes in a pale grey wall, seen from outside. Inside a white kitchen: white bench with a black tap and a bowl, steel two-door fridge with black handles, plain cream door, black television, end of a cream sofa with a teal cushion, two white cone pendants. '),
        ((.47, .26, .68, .80), 'Sliding door of four clear panes with slim dark frames, all closed, seen from outside, pale oak floor, dining chairs and a window inside, a plain timber bench outside. '), ((.63, 0, 1, .55), 'Flat white patio roof, dark steel post. ' + OUT)],
    'buildtec-erina-4-wide': [((.17, .31, .49, .66), 'Wide glass sliding door of four clear panes in black frames, a dark straight steel post outside, oak dining table with a vase and white chairs in front, white cone pendant. ' + BENCH + OUT)],
    'buildtec-avalon-0-wide': [((.75, .05, 1, .82), 'Wide glass sliding door: three dark aluminium frames stacked at left, then slim cream coloured uprights, black head rail, a flat plain patio roof outside, grey decking and the end of a timber bench. ' + OUT)],
    'buildtec-avalon-1-wide': [((.40, .26, .60, .62), 'White corner of a room with one framed abstract picture in brown and ochre, a cream sofa, a vase with green leaves on an oak table, white cone pendant. No lamp on a stand. ')],
    'buildtec-avalon-2-wide': [((.46, .22, .72, .70), 'Small cream sofa for two with exactly one dark grey cushion on its right seat and none on its left, one framed abstract picture in brown and ochre above it on a white wall. '), ((.66, .52, 1, 1), 'Large cream linen sofa with one teal cushion at the far end and one rust orange cushion near the camera. ')],
    'buildtec-avalon-3-wide': [((.38, .20, .72, .80), 'View into a bright room through a wide open glass door with slim cream uprights: white kitchen island with a steel sink and a black tap, steel two-door fridge, white cupboards, oak dining table, white chairs on thin black metal legs, white cone pendants, pale oak floor. '), ((.20, .22, .41, .64), 'White outside wall with two windows of three panes in dark frames; inside the right one a white cone pendant, a black television, an oak cabinet and the end of a cream sofa. ')],
    'buildtec-avalon-4-wide': [((.37, .20, .67, .74), 'White kitchen with plain white splashback, white island, four round oak stools on black legs, two white cone pendants, glass sliding door with slim cream uprights. ' + BENCH + OUT)]}
SHAPE = {'wide': (1536, 864, 66.03), 'tall': (864, 1536, 84.15)}; TRIM = 0.035  # the capture sees 4 % more than the app's camera

def render(cond, out, seed, kind, *only):
    os.makedirs(out, exist_ok=True); env = {**os.environ, 'HF_HUB_OFFLINE': '1', 'TRANSFORMERS_OFFLINE': '1'}
    for slug, views in VIEWS.items():
        for i, (name, words) in enumerate(views):
            for k in (['wide', 'tall'] if kind == 'all' else [kind]):
                v = f'{slug}-{i}-{k}'; o = f'{out}/{v}-s{seed}.png'
                if (only and v not in only) or os.path.exists(o): continue
                W, H, _ = SHAPE[k]
                cmd = [TOOL, '--model', MODEL, '--base-model', 'flux2-klein-4b', '--quantize', '4', '--image-paths', f'{cond}/{v}.png', '--prompt', BASE + words, '--steps', '4', '--seed', str(seed), '--width', str(W), '--height', str(H), '--no-exif', '--output', o]
                for again in range(3):  # the graphics driver sometimes drops a job when other programs draw
                    if subprocess.run(cmd, env=env).returncode == 0: break

def crop_of(box, W, H):  # the box in the untrimmed capture, a little wider so that its rim can fade
    f = lambda a: TRIM / 2 + a * (1 - TRIM); m = .02; x0, y0, x1, y1 = [f(a) for a in box]
    return [round(max(0, x0 - m) * W), round(max(0, y0 - m) * H), round(min(1, x1 + m) * W), round(min(1, y1 + m) * H)]

def detail(cond, out, seed, *only):
    import cv2
    os.makedirs(out, exist_ok=True); env = {**os.environ, 'HF_HUB_OFFLINE': '1', 'TRANSFORMERS_OFFLINE': '1'}
    for v, boxes in DETAIL.items():
        for n, (box, words) in enumerate(boxes):
            o = f'{out}/{v}-{n}-s{seed}.png'
            if (only and v not in only) or os.path.exists(o): continue
            im = cv2.imread(f'{cond}/{v}.png'); x0, y0, x1, y1 = crop_of(box, im.shape[1], im.shape[0]); c = im[y0:y1, x0:x1]; k = math.sqrt(1.15e6 / (c.shape[0] * c.shape[1])); w, h = [max(16, round(a * k / 16) * 16) for a in (c.shape[1], c.shape[0])]
            src = f'{out}/{v}-{n}-model.png'; cv2.imwrite(src, cv2.resize(c, (w, h), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC))
            cmd = [TOOL, '--model', MODEL, '--base-model', 'flux2-klein-4b', '--quantize', '4', '--image-paths', src, '--prompt', CLOSE + words, '--steps', '4', '--seed', str(seed), '--width', str(w), '--height', str(h), '--no-exif', '--output', o]
            for again in range(3):
                if subprocess.run(cmd, env=env).returncode == 0: break

def edges(im, cv2, np):
    g = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (0, 0), 2).astype('float32'); m = np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)); return cv2.GaussianBlur(np.minimum(m / 40, 1), (0, 0), 3)

def align(cond, raw, seed, out):
    import cv2, numpy as np
    os.makedirs(out, exist_ok=True); rows = []
    for slug, views in VIEWS.items():
        for i, (name, _) in enumerate(views):
            for k, (W, H, fov) in SHAPE.items():
                v = f'{slug}-{i}-{k}'; src = f'{raw}/{v}-s{seed}.png'
                if not os.path.exists(src): continue
                a = cv2.resize(cv2.imread(f'{cond}/{v}.png'), (W, H), interpolation=cv2.INTER_AREA); b = cv2.imread(src); A, B = edges(a, cv2, np), edges(b, cv2, np); M = np.eye(3, dtype='float32')
                c0 = float(np.corrcoef(A.ravel(), B.ravel())[0, 1])
                try: cc, M = cv2.findTransformECC(A, B, M, cv2.MOTION_HOMOGRAPHY, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-6), None, 5)
                except cv2.error: print(v, 'could not be aligned'); continue
                w = cv2.warpPerspective(b, M, (W, H), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
                q = np.float32([[[0, 0], [W, 0], [W, H], [0, H]]]).reshape(-1, 1, 2); moved = float(np.abs(cv2.perspectiveTransform(q, M) - q).max())
                # what is left: local shift of 96 px tiles that hold clear edges
                E = edges(w, cv2, np); left = []; T = 96; R = 32
                for y in range(R, H - T - R, T // 2):
                    for x in range(R, W - T - R, T // 2):
                        t = A[y:y + T, x:x + T]
                        if t.std() < 0.12: continue
                        r = cv2.matchTemplate(E[y - R:y + T + R, x - R:x + T + R], t, cv2.TM_CCOEFF_NORMED); _, best, _, p = cv2.minMaxLoc(r)
                        if best < 0.6: continue  # other contents here, such as leaves: for the eye to judge
                        off = math.hypot(p[0] - R, p[1] - R); left.append(0 if r[R, R] > best - 0.1 else off)  # a long edge matches all along itself
                dx, dy = round(W * TRIM / 2), round(H * TRIM / 2); cv2.imwrite(f'{out}/{v}.png', w[dy:H - dy, dx:W - dx])
                cam = 2 * math.degrees(math.atan(math.tan(math.radians(fov / 2)) * (H - 2 * dy) / H))
                rows.append({'v': v, 'home': slug, 'view': name, 'aspect': round((W - 2 * dx) / (H - 2 * dy), 5), 'fov': round(cam, 3), 'left95': round(float(np.percentile(left, 95)) / W * 100, 2) if left else None})
                print(f'{v:26} edge match {c0:.2f} -> {cc:.2f}  moved {moved:.0f}px  left median {np.median(left) / W * 100:.2f}% p95 {np.percentile(left, 95) / W * 100:.2f}% of width ({len(left)} tiles)')
    json.dump(rows, open(f'{out}/rows.json', 'w'), indent=1)

def join(cond, src, parts, seed, out):
    import cv2, numpy as np, shutil
    os.makedirs(out, exist_ok=True); shutil.copy(f'{src}/rows.json', f'{out}/rows.json')
    for v, boxes in DETAIL.items():
        if not os.path.exists(f'{src}/{v}.png'): continue
        W, H, _ = SHAPE['wide']; pic = cv2.imread(f'{src}/{v}.png').astype('float32'); dx, dy = round(W * TRIM / 2), round(H * TRIM / 2); done = 0
        for n, (box, _) in enumerate(boxes):
            p = f'{parts}/{v}-{n}-s{seed}.png'
            if not os.path.exists(p): continue
            x0, y0, x1, y1 = crop_of(box, W, H); b = cv2.imread(p); a = cv2.imread(f'{parts}/{v}-{n}-model.png'); M = np.eye(3, dtype='float32')
            try: cc, M = cv2.findTransformECC(edges(a, cv2, np), edges(b, cv2, np), M, cv2.MOTION_HOMOGRAPHY, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-6), None, 5)
            except cv2.error: print(v, n, 'part could not be aligned'); continue
            b = cv2.warpPerspective(b, M, (b.shape[1], b.shape[0]), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE); w, h = x1 - x0, y1 - y0
            b = cv2.resize(b, (w, h), interpolation=cv2.INTER_AREA).astype('float32'); full = cv2.copyMakeBorder(pic, dy, H - 2 * dy - pic.shape[0] + dy, dx, W - 2 * dx - pic.shape[1] + dx, cv2.BORDER_REPLICATE); old = full[y0:y1, x0:x1]
            rim = max(6, round(min(w, h) * .05)); m = np.ones((h, w), 'float32'); ramp = lambda k: np.clip((np.arange(k) + .5) / rim, 0, 1)
            if x0 > dx: m *= ramp(w)[None, :]
            if x1 < W - dx: m *= ramp(w)[::-1][None, :]
            if y0 > dy: m *= ramp(h)[:, None]
            if y1 < H - dy: m *= ramp(h)[::-1][:, None]
            ring = (m < .95) & (m > .02)  # same brightness and colour as the picture around it
            gain = np.median(old[ring] + 4, 0) / np.median(b[ring] + 4, 0) if ring.any() else 1; b = np.clip(b * np.clip(gain, .8, 1.25), 0, 255)
            full[y0:y1, x0:x1] = b * m[..., None] + old * (1 - m[..., None]); pic = full[dy:H - dy, dx:W - dx]; done += 1; print(v, n, f'edge match {cc:.2f}')
        if done: cv2.imwrite(f'{out}/{v}.png', pic)

def grade(cond, src, out, k=.8):  # the room must not change colour when the picture comes or goes
    import cv2, numpy as np, shutil
    os.makedirs(out, exist_ok=True); shutil.copy(f'{src}/rows.json', f'{out}/rows.json'); blur = lambda a: cv2.blur(a, (90, 90))
    lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).astype('float32'); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - .055)
    lab = lambda a: cv2.cvtColor(a.astype('float32'), cv2.COLOR_BGR2Lab)
    for f in sorted(os.listdir(src)):
        if not f.endswith('.png'): continue
        p = cv2.imread(f'{src}/{f}').astype('float32') / 255; c = cv2.imread(f'{cond}/{f}').astype('float32') / 255; h, w = c.shape[:2]; x, y = round(w * TRIM / 2), round(h * TRIM / 2); c = cv2.resize(c[y:h - y, x:w - x], (p.shape[1], p.shape[0]), interpolation=cv2.INTER_AREA)
        P, C, g = lin(p), lin(c), cv2.cvtColor(p, cv2.COLOR_BGR2GRAY); d = np.log(C + .02) - np.log(P + .02); light = d.mean(2); mg = blur(g); md = blur(light); e = (blur(g * light) - mg * md) / (blur(g * g) - mg * mg + .01)
        low = (blur(e) * g + blur(md - e * mg))[..., None]  # brightness: an edge-keeping blur, guided by the picture
        # colour: only from surfaces that are near white or wood in the model, so a blue sky or green lawn does not tint the wall beside it
        room = ((c[..., 0] < c[..., 2] + .03) & (c[..., 1] < c[..., 2] + .03) & (c.max(2) - c.min(2) < .35)).astype('float32'); wide = lambda a: cv2.GaussianBlur(a, (0, 0), 70); near = wide(room) + 1e-3; soft = cv2.GaussianBlur(cv2.erode(room, np.ones((3, 3))), (0, 0), 2)
        low = low + np.dstack([wide((d[..., i] - light) * room) / near for i in range(3)]) * soft[..., None]
        q = np.clip(srgb(P * np.exp(np.clip(k * low, -.45, .45))), 0, 1); cv2.imwrite(f'{out}/{f}', np.round(q * 255).astype('uint8'))
        print(f'{f[:-4]:26} colour distance to the model, median {np.median(np.linalg.norm(lab(p) - lab(c), axis=2)):.1f} -> {np.median(np.linalg.norm(lab(q) - lab(c), axis=2)):.1f}')

def place(src, app, *passed):
    import cv2
    rows = {r['v']: r for r in json.load(open(f'{src}/rows.json'))}
    for slug in VIEWS:
        f = f'{app}/{slug}.json'; have = {p['src']: p for p in json.load(open(f))['pictures']}
        for v in passed:
            if not v.startswith(slug): continue
            r = rows[v]; name = v[len(slug) + 1:] + '.jpg'; os.makedirs(f'{app}/{slug}', exist_ok=True)
            cv2.imwrite(f'{app}/{slug}/{name}', cv2.imread(f'{src}/{v}.png'), [cv2.IMWRITE_JPEG_QUALITY, 84, cv2.IMWRITE_JPEG_PROGRESSIVE, 1, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
            have[f'{slug}/{name}'] = {'view': r['view'], 'src': f'{slug}/{name}', 'aspect': r['aspect'], 'fov': r['fov']}
        json.dump({'how': 'Made on a computer of ours with the open image model FLUX.2 klein, from the stored 3D picture at this exact camera, then checked against it.', 'pictures': [have[k] for k in sorted(have)]}, open(f, 'w'), indent=1)

if __name__ == '__main__': {'render': render, 'align': align, 'detail': detail, 'join': join, 'grade': grade, 'place': place}[sys.argv[1]](*sys.argv[2:])
