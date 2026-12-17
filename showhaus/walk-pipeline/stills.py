"""Still pictures for the Spatial Canvas (showhaus/canvas/ACCEPTANCE-PHOTO.md). Local and offline: FLUX.2-klein-4B (Apache 2.0) through mflux.

  render <cond dir> <out dir> <seed> <wide|tall|all> [view ...]   make pictures (run through the shared GPU queue)
  align  <cond dir> <raw dir> <seed> <out dir>                    move each onto the model's own edges, trim, report what is left
  place  <aligned dir> <app stills dir> <view> [view ...]        put the pictures a reviewer passed into the app; nothing else goes in
"""
import json, math, os, subprocess, sys
HOME = os.path.expanduser('~')
MODEL = HOME + '/.cache/huggingface/hub/models--black-forest-labs--FLUX.2-klein-4B/snapshots/e7b7dc27f91deacad38e78976d1f2b499d76a294'
TOOL = HOME + '/.local/growth-pipeline/venv/bin/mflux-generate-flux2-edit'
BASE = ('Turn this 3D model view into a real interior photograph for an architecture magazine. Keep the exact camera position, perspective, walls, window and door openings, '
        'and the position, size, colour and outline of every object. Keep every object that is in the view, add nothing, remove nothing. '
        'Bright airy midday light with the same sun patches, light natural oak, pale oak floorboards, smooth plain white walls without joints, black aluminium window frames, '
        'a television stays a black television and a door stays a white door, never a window. Outside: a green lawn, a dark blue-grey fence and gum trees. Fine real texture, soft contact shadows, neutral white balance. ')
LIVING = 'Cream linen sofa, one rust cushion, one teal cushion. One potted plant with natural soft green leaves, standing in a single white pot. '
TABLE = 'Outside the glass stands a timber picnic table with two benches: keep it. '
DINING = 'Light oak dining table with eight white upholstered chairs on thin black legs, a white vase with green leaves, a white cone pendant on a thin cord. '
KITCH = 'White handleless kitchen, white stone benchtops, black tap, black oven and cooktop. '
VIEWS = {
    'buildtec-erina': [('Living', LIVING + 'Oak coffee table with a teal book and a white bowl, white floor lamp. ' + DINING + TABLE), ('Dining', DINING + TABLE), ('Kitchen', KITCH + 'White island with a white bowl, no stools, two white cone pendants. '),
        ('Alfresco', 'Covered timber deck, blue-grey painted outside wall, dark steel posts, a weathered timber picnic table and two benches with black frames. Through the window a kitchen with a steel fridge. '), ('From the hall', 'Back of a cream linen sofa with one teal cushion in front. White sliding cupboard door at right, edge of a black television at far right. ' + DINING + TABLE)],
    'buildtec-avalon': [('Kitchen', KITCH + 'Large white island in front with a steel sink, a black tap and a white bowl, light oak round stools, two white cone pendants, tall white cupboards at left. '), ('Dining', DINING + LIVING + 'Black television on the wall, oak low cabinet, framed abstract picture, white floor lamp with a black stand, white sliding doors. '),
        ('Family', LIVING + 'Black television, long light oak low cabinet, oak coffee table with a white bowl and a teal book, framed abstract picture, small cream sofa with a dark grey cushion, pale rug. '), ('Alfresco', 'Covered timber deck with a weathered timber picnic table and benches with black frames, a leafy plant in a dark pot, wide open sliding glass doors, inside a white kitchen island with a black tap and an oak dining table. '),
        ('From the hall', DINING + KITCH + 'White island with four round oak stools on black legs, two small white cone pendants, plain white walls at left. '), ('Family from the hall', LIVING + 'White floor lamp, black television on the wall, oak low cabinet, oak coffee table with a teal book and a white bowl, pale rug. ')]}
SHAPE = {'wide': (1536, 864, 66.03), 'tall': (864, 1536, 84.15)}; TRIM = 0.035  # the capture sees 4 % more than the app's camera

def render(cond, out, seed, kind, *only):
    os.makedirs(out, exist_ok=True); env = {**os.environ, 'HF_HUB_OFFLINE': '1', 'TRANSFORMERS_OFFLINE': '1'}
    for slug, views in VIEWS.items():
        for i, (name, words) in enumerate(views):
            for k in (['wide', 'tall'] if kind == 'all' else [kind]):
                v = f'{slug}-{i}-{k}'; o = f'{out}/{v}-s{seed}.png'
                if (only and v not in only) or os.path.exists(o): continue
                W, H, _ = SHAPE[k]
                subprocess.run([TOOL, '--model', MODEL, '--base-model', 'flux2-klein-4b', '--quantize', '4', '--image-paths', f'{cond}/{v}.png', '--prompt', BASE + words, '--steps', '4', '--seed', str(seed), '--width', str(W), '--height', str(H), '--no-exif', '--output', o], env=env, check=True)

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
                        if best > 0.6: left.append(math.hypot(p[0] - R, p[1] - R))
                dx, dy = round(W * TRIM / 2), round(H * TRIM / 2); cv2.imwrite(f'{out}/{v}.png', w[dy:H - dy, dx:W - dx])
                cam = 2 * math.degrees(math.atan(math.tan(math.radians(fov / 2)) * (H - 2 * dy) / H))
                rows.append({'v': v, 'home': slug, 'view': name, 'aspect': round((W - 2 * dx) / (H - 2 * dy), 5), 'fov': round(cam, 3), 'left95': round(float(np.percentile(left, 95)) / W * 100, 2) if left else None})
                print(f'{v:26} edge match {c0:.2f} -> {cc:.2f}  moved {moved:.0f}px  left median {np.median(left) / W * 100:.2f}% p95 {np.percentile(left, 95) / W * 100:.2f}% of width ({len(left)} tiles)')
    json.dump(rows, open(f'{out}/rows.json', 'w'), indent=1)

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

if __name__ == '__main__': {'render': render, 'align': align, 'place': place}[sys.argv[1]](*sys.argv[2:])
