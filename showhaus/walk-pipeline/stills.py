"""Still pictures for the Spatial Canvas (showhaus/canvas/ACCEPTANCE-PHOTO.md). Local and offline: FLUX.2-klein-4B (Apache 2.0) through mflux.

  render <cond dir> <out dir> <seed> <wide|tall|all> [view ...]   make pictures (run through the shared GPU queue)
  align  <cond dir> <raw dir> <seed> <out dir>                    move each onto the model's own edges, trim, report what is left
  detail <cond 3x dir> <out dir> <seed>                            make the small parts in DETAIL again, each from its own enlarged crop
  join   <cond dir> <detail dir> <out> <aligned dir per seed, as 12=dir> ...   match each whole picture and each part to the model's light, then lay the parts named in PICK in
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
# An upright phone sees less of the room, so it gets words of its own.
OAK, PAIR = 'One continuous pale oak floor. ', 'two white cone pendants on thin black cords'
TALL = {
    'buildtec-erina': ['Cream linen three seat sofa with exactly two cushions: one rust orange at its far end and one teal near the camera. Oak coffee table with a teal book and a white bowl, pale rug, one white floor lamp on a black stand. Two black framed windows in the white wall, white dining chairs and the end of an oak table far right. No plants in the room. ' + OAK + GARDEN,
        'Light oak dining table, white upholstered chairs on thin black legs, a white vase with green leaves, one large white cone pendant. One small window at left and one wide glass sliding door at right. ' + OAK + GARDEN + TABLE,
        'Large plain white kitchen island with one white bowl and nothing else on it, ' + PAIR + ', white wall cupboards, one black framed window above a white bench with a flat steel sink and a black tap. The wall left of the window is plain, solid and white. No door in this view. ' + GARDEN,
        'Covered deck of grey timber boards under a flat plain roof. A smooth pale grey outside wall in shade. At the left edge part of a window with a white kitchen inside. A four panel sliding door of clear glass, dining chairs and a window visible inside. At right the end of a plain timber table and one plain bench with black ends. Green lawn, dark blue-grey fence, gum trees. ',
        'Back corner of a cream linen sofa with exactly one teal cushion in front. An oak dining table with white chairs at left under one white cone pendant, a glass sliding door behind it, a white kitchen island far right, a plain white sliding door in the right wall. ' + OAK + GARDEN],
    'buildtec-avalon': [BLIND + 'White handleless kitchen: a long row of plain white wall cupboards, plain white splashback, black cooktop and one black oven. In front a large plain white island with a flat steel sink, one black tap and a white bowl at the right edge, two round light oak stools at the bottom, ' + PAIR + '. No door and no garden in this view. ',
        BLIND + 'Light oak dining table, white upholstered chairs on thin black legs, a white vase with green leaves, one white cone pendant. Behind it the back of a long cream sofa, a small cream sofa in the corner, one framed abstract picture in brown and ochre, the edge of a flat black television and an oak cabinet at left. No floor lamp, no potted plant. ' + OAK,
        BLIND + 'Flat black television on the left wall above a long light oak low cabinet, oak coffee table with a white bowl and a teal book on a large pale rug that covers the whole floor in front. A small cream sofa with exactly one dark grey cushion under one framed abstract painting in brown and ochre. At the right edge only the plain arm of a cream sofa, with no cushion in view. ',
        'Covered deck of grey timber boards, a plain rectangular timber table on straight black legs, one plain bench with black ends, one leafy green plant in a dark pot at left. A wide sliding glass door with slim white uprights. Inside: a white kitchen island with a black tap, white cone pendants, a steel fridge between tall white cupboards, an oak dining table with white chairs. ',
        'Plain white wall at left. White kitchen with one black oven and a black tap, white island with four round oak stools on black legs, ' + PAIR + ', a glass sliding door at right. In front an oak dining table with white upholstered chairs on thin black legs. ' + OAK + GARDEN,
        'Cream linen sofa seen from behind with exactly two cushions: one teal, and one rust orange at the far end. Oak coffee table with a teal book and a white bowl on a pale rug, flat black television on the white wall above a long oak low cabinet, one green plant in one white pot beside one wide window. No floor lamp. ' + GARDEN]}
# Small, far things drift when the whole room is drawn at once. Each box (left, top, right, bottom of the trimmed picture) is drawn again large.
CLOSE = ('Turn this 3D model view into a real photograph. Keep the exact outline, position, count and colour of everything in it; add nothing, remove nothing. Fine real texture, soft midday light, neutral white balance. ')
OUT = 'Clear blue sky above the dark blue-grey fence, round leafy trees behind the fence, green lawn, no buildings. '
BENCH = 'On grey timber decking one plain rectangular timber table with straight square black legs and two plain benches. '
DETAIL = {
    'buildtec-erina-0-wide': [((.60, .22, 1, .86), 'Oak dining table and white chairs with black legs on one continuous pale oak indoor floor, white cone pendant, black framed glass doors, outside a timber table on grey decking. ' + OUT), ((.66, .52, 1, 1), 'White dining chairs with thin black legs standing on one continuous indoor floor of warm pale oak boards, in soft sunlight; the rounded white arm of a linen sofa at left. Indoors only, no outdoor decking. '), ((.18, .20, .48, .60), 'A dark framed sliding window of two perfectly clear panes in a plain white wall, seen from inside a room. The glass is invisible, with no reflections at all. Outside only a plain empty mown lawn with nothing standing on it, a plain grey blue metal fence and leafy green trees behind it. '), ((.74, .22, 1, .62), 'A wide glass sliding door in black aluminium frames seen from inside a room, with perfectly clear glass and no reflections at all. Outside only a plain empty lawn, a plain grey blue metal fence, leafy green trees, and one low timber table with a timber bench on a dark deck. In front one white cone pendant lamp and a vase with green leaves on an oak table with white chairs. ')],
    'buildtec-erina-1-wide': [((.49, .21, .90, .78), 'Seen from inside a room: pale oak indoor floor, an oak dining table with white chairs in front at left, and behind them a wide glass sliding door of four clear panes in black frames with no reflections. Outside the glass: one straight dark steel post at left, a flat plain grey patio roof. ' + BENCH + OUT)],
    'buildtec-erina-2-wide': [((0, 0, .20, 1), 'At left a strip of a glass door in a black frame, outside one round leafy green tree behind a fence, a plain flat patio roof above, grey decking below. Right of the frame a solid plain white wall with white skirting on a pale oak floor with soft sun. ' + OUT)],
    'buildtec-erina-3-wide': [((.05, .18, .36, .68), 'Black framed window of two panes in a pale grey wall, seen from outside. Inside a white kitchen: white bench with a black tap and a bowl, steel two-door fridge with black handles, plain cream door, black television, end of a cream sofa with a teal cushion, two white cone pendants. '),
        ((.47, .26, .68, .80), 'Sliding door of four clear panes with slim dark frames, all closed, seen from outside, pale oak floor, dining chairs and a window inside, a plain timber bench outside. '), ((.63, 0, 1, .55), 'Flat white patio roof, dark steel post. ' + OUT)],
    'buildtec-erina-4-wide': [((.17, .31, .49, .66), 'Seen from inside a room: a wide sliding door of four panes in black frames with perfectly invisible glass, no reflections at all, no second table and no second lamp. Outside one dark straight steel post. In front, inside, one oak dining table with one vase, white chairs, one white cone pendant. ' + BENCH + OUT)],
    'buildtec-avalon-0-wide': [((.75, .05, 1, .82), 'Wide glass sliding door: three dark aluminium frames stacked at left, then slim cream coloured uprights, black head rail, a flat plain patio roof outside, grey decking and the end of a timber bench. ' + OUT), ((.78, .58, 1, 1), 'Right end of a large white kitchen island: one plain white stone top with a thin edge and one flat plain white front panel that runs to the very end, warm grey shade on the front, the end of a timber bench outside at the top right. ')],
    'buildtec-avalon-1-wide': [((.40, .26, .60, .62), 'White corner of a room with one framed abstract picture in brown and ochre, a cream sofa, a vase with green leaves on an oak table, white cone pendant. No lamp on a stand. ')],
    'buildtec-avalon-2-wide': [((.46, .22, .72, .70), 'Small cream sofa for two with exactly one dark grey cushion on its right seat and none on its left, one framed abstract picture in brown and ochre above it on a white wall. '), ((.66, .52, 1, 1), 'Large cream linen sofa with one teal cushion at the far end and one rust orange cushion near the camera. ')],
    'buildtec-avalon-3-wide': [((.38, .20, .72, .80), 'View into a bright room through a wide open glass door with slim cream uprights: white kitchen island with a steel sink and a black tap, steel two-door fridge, white cupboards, oak dining table, white chairs on thin black metal legs, white cone pendants, pale oak floor. '), ((.20, .22, .41, .64), 'White outside wall with two windows of three panes in dark frames; inside the right one a white cone pendant, a black television, an oak cabinet and the end of a cream sofa. '), ((.76, .02, 1, 1), 'Right side of a wide glass sliding door seen from a covered deck: three slim dark aluminium door frames standing side by side in front of the opening, a thick dark outer frame, then a plain pale grey outside wall in shade with a patch of sun at the bottom. Inside plain white walls and pale oak floor. ')],
    'buildtec-avalon-4-wide': [((.37, .20, .67, .74), 'White kitchen with plain white splashback, white island, four round oak stools on black legs, two white cone pendants, glass sliding door with slim cream uprights. ' + BENCH + OUT)],
    'buildtec-avalon-5-wide': [((.17, .20, .47, .62), 'A wide black framed window of three panes in a plain white wall, seen from inside. The glass is invisible, with no reflections at all. Outside only an empty mown lawn with nothing on it, a plain dark blue-grey metal fence of one even colour and round leafy trees. In front one white floor lamp on a black stand, one green plant in a white pot, the back of a cream sofa. '), ((0, .18, .16, .64), 'Part of a black framed window in a plain white wall, seen from inside. The glass is invisible, with no reflections. Outside only an empty mown lawn, a plain dark blue-grey metal fence of one even colour and one round leafy tree. ')]}
CLOTH = 'Real woven linen with a visible weave, soft seams, slight creases where people sit, soft contact shadows. '
JOIN = 'White satin painted cupboard doors with thin crisp dark shadow gaps exactly where the lines are, a soft grey shade under every edge, white stone top clearly brighter than the fronts below it. '
for _v, _more in {  # visual review 4: cloth, white kitchens, copied looking trees
    'buildtec-erina-0-wide': [((.36, .50, .81, 1), 'Cream linen three seat sofa seen from behind its right arm, one rust cushion and one teal cushion. ' + CLOTH)],
    'buildtec-erina-1-wide': [((.52, .20, .895, .60), 'A garden seen through clear glass with no reflections, four panes in thin black frames: different natural gum trees of uneven shape and height behind a dark blue-grey fence, green lawn, a flat plain patio roof at the top. ' + BENCH)],
    'buildtec-erina-2-wide': [((.28, .16, 1, 1), 'White kitchen in soft side light with an island in front, two lit white cone pendants, black tap, black oven and cooktop, pale grey splashback. ' + JOIN)],
    'buildtec-avalon-0-wide': [((0, .04, .37, .72), 'A wall of tall plain white cupboards beside the end of a white stone island. ' + JOIN), ((.33, .26, .77, .70), 'The back wall of a white kitchen: a row of plain white wall cupboards above, white cupboards below, black oven and cooktop, a white island in front with a steel sink and a black tap. ' + JOIN)],
    'buildtec-avalon-2-wide': [((.46, .22, .72, .70), 'Small cream sofa for two with exactly one dark grey cushion on its right seat and none on its left, one framed abstract picture in brown and ochre above it on a white wall. ' + CLOTH), ((.66, .52, 1, 1), 'Large cream sofa with one teal cushion at the far end and one rust orange cushion near the camera. ' + CLOTH)],
}.items(): DETAIL[_v] += _more
DETAIL.update({  # upright pictures: what the checker found missing or exchanged
    'buildtec-erina-0-tall': [((0, .70, .80, 1), 'One large plain cream wool rug covers the whole floor in view, under an oak coffee table with a white bowl and the front of a cream linen sofa. No bare floorboards anywhere. ')],
    'buildtec-erina-1-tall': [((.50, .30, 1, .68), 'Seen from inside a room: black framed glass sliding door with perfectly invisible glass and no reflections at all. Outside one straight dark steel post just right of the first frame, a timber table on two solid black end legs with two plain benches on grey decking. In front, inside, the end of an oak dining table with white chairs on thin black legs. ' + OUT)],
    'buildtec-erina-2-tall': [((.05, .38, 1, .60), 'White kitchen corner with a perfectly plain bare splashback with nothing on it, white stone benchtop, steel sink, black tap, black framed window. Outside a fence and green trees. ')],
    'buildtec-erina-3-tall': [((0, .33, .16, .60), 'A black framed window in a plain flat grey wall, seen from outside. Inside: a white wall cupboard, a black television on a white wall, under it the cream arm and back of a sofa with a teal cushion, and in front the corner of a plain empty white benchtop. No cooker. ')],
    'buildtec-erina-4-tall': [((.66, .12, 1, .62), 'A plain white wall that ends at left in a dark edge, a plain white door with a plain white frame at right, a white ceiling sloping up to the right. ')],
    'buildtec-avalon-1-tall': [((.72, .24, 1, .68), 'A plain white wall with a plain white door in a plain white frame at the right edge, the end of an oak dining table and white chairs on thin black legs. ')],
    'buildtec-avalon-2-tall': [((0, .70, .62, 1), 'One large plain white wool rug in strong sun with two soft straight shadow stripes of a window, the rug fills the whole floor, the corner of an oak coffee table at the top and an oak cabinet at the top left. No bare floorboards. ')],
    'buildtec-avalon-4-tall': [((.16, .36, .88, .66), 'White kitchen with a flat black glass cooktop and black oven, white island, four round oak stools on black legs, two white cone pendants. At right a glass door: dark frame at left, then three slim pale cream uprights, then a dark frame; outside a timber table and two benches with black legs on grey decking. In front the backs of white chairs. ' + OUT)],
    'buildtec-avalon-5-tall': [((0, .50, .60, .80), 'Cream linen sofa seen from behind its arm with exactly one plain teal cushion near the camera and one small rust cushion far away at the top left, nothing orange beside the teal cushion; behind it a green plant in a white pot and an oak coffee table on a white rug. ')],
})
SHAPE = {'wide': (1536, 864, 66.03), 'tall': (864, 1536, 84.15)}; TRIM = 0.035  # the capture sees 4 % more than the app's camera

def render(cond, out, seed, kind, *only):
    os.makedirs(out, exist_ok=True); env = {**os.environ, 'HF_HUB_OFFLINE': '1', 'TRANSFORMERS_OFFLINE': '1'}
    for slug, views in VIEWS.items():
        for i, (name, words) in enumerate(views):
            for k in (['wide', 'tall'] if kind == 'all' else [kind]):
                v = f'{slug}-{i}-{k}'; o = f'{out}/{v}-s{seed}.png'
                if (only and v not in only) or os.path.exists(o): continue
                W, H, _ = SHAPE[k]
                cmd = [TOOL, '--model', MODEL, '--base-model', 'flux2-klein-4b', '--quantize', '4', '--image-paths', f'{cond}/{v}.png', '--prompt', BASE + (TALL[slug][i] if k == 'tall' else words), '--steps', '4', '--seed', str(seed), '--width', str(W), '--height', str(H), '--no-exif', '--output', o]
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
            if (only and v not in only and f'{v}:{n}' not in only) or os.path.exists(o): continue  # 'view:2' makes only that part
            im = cv2.imread(f'{cond}/{v}.png'); x0, y0, x1, y1 = crop_of(box, im.shape[1], im.shape[0]); c = im[y0:y1, x0:x1]; k = math.sqrt(1.15e6 / (c.shape[0] * c.shape[1])); w, h = [max(16, round(a * k / 16) * 16) for a in (c.shape[1], c.shape[0])]
            src = f'{out}/{v}-{n}-model.png'; cv2.imwrite(src, cv2.resize(c, (w, h), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC))
            cmd = [TOOL, '--model', MODEL, '--base-model', 'flux2-klein-4b', '--quantize', '4', '--image-paths', src, '--prompt', CLOSE + words, '--steps', '4', '--seed', str(seed), '--width', str(w), '--height', str(h), '--no-exif', '--output', o]
            for again in range(3):
                if subprocess.run(cmd, env=env).returncode == 0: break

def edges(im, cv2, np):
    g = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (0, 0), 2).astype('float32'); m = np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)); return cv2.GaussianBlur(np.minimum(m / 40, 1), (0, 0), 3)

TOWARDS = {'buildtec-erina-3-wide': (.8136, .4431)}  # where the deck boards and the foot of the wall meet: a stretch towards this point keeps them all straight

def pull(b, mx, my, cv2, np, to=None, m=160):  # draw b at (mx, my). Where that runs past the picture's edge, the last m px stretch to reach it: no streaks, no mirror image
    if to: H, W = my.shape; vx, vy = [float(q[round(to[1] * H), round(to[0] * W)]) for q in (mx, my)]; was = my.copy()
    for a, L in ((my, b.shape[0] - 1), (mx, b.shape[1] - 1)):
        for lo in (True, False):
            over = float(-a.min() if lo else a.max() - L)
            if over > 0: t = np.clip(((m - a) if lo else (a - L + m)) / (m + over), 0, 1); a += (over if lo else -over) * t * t
        if a is my and to: low = was > vy + 60; mx += np.where(low, (mx - vx) / np.where(low, was - vy, 1) * (my - was), 0)
    return cv2.remap(b, mx, my, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT_101)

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
                gy, gx = np.mgrid[0:H, 0:W].astype('float32'); g = cv2.perspectiveTransform(np.dstack([gx, gy]).reshape(-1, 1, 2), M).reshape(H, W, 2); w = pull(b, g[..., 0].copy(), g[..., 1].copy(), cv2, np, TOWARDS.get(v))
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
                dx, dy = round(W * TRIM / 2), round(H * TRIM / 2); cv2.imwrite(f'{out}/{v}.png', w[dy:H - dy, dx:W - dx]); os.makedirs(f'{out}/full', exist_ok=True); cv2.imwrite(f'{out}/full/{v}.png', w)
                cam = 2 * math.degrees(math.atan(math.tan(math.radians(fov / 2)) * (H - 2 * dy) / H))
                rows.append({'v': v, 'home': slug, 'view': name, 'aspect': round((W - 2 * dx) / (H - 2 * dy), 5), 'fov': round(cam, 3), 'left95': round(float(np.percentile(left, 95)) / W * 100, 2) if left else None})
                print(f'{v:26} edge match {c0:.2f} -> {cc:.2f}  moved {moved:.0f}px  left median {np.median(left) / W * 100:.2f}% p95 {np.percentile(left, 95) / W * 100:.2f}% of width ({len(left)} tiles)')
    json.dump(rows, open(f'{out}/rows.json', 'w'), indent=1)

# Chosen by eye, then checked by someone else: the seed of the whole room, then (part, its seed, box to use or None for all of it).
SCREENS = {'buildtec-avalon-2-wide': [(.19, .28, .40, .64)], 'buildtec-avalon-5-wide': [(.54, .35, .71, .57)]}
NUDGE = {'buildtec-avalon-0-wide': (.79, .07, 4)}  # a long edge of the whole picture that sits a few px off: centre height, half height, px down
TONE = {'buildtec-avalon-3-wide': [((.6665, .70, .677, .885), (.6675, .62, .676, .70))]}  # an upright that changes colour on its way down: box, and where its right colour is
HEAL = {'buildtec-erina-4-wide': [(.3125, .445, .3345, .498, .046, .001)], 'buildtec-erina-0-wide': [(.177, .05, .204, .2385, .03, .0097), (.437, .14, .463, .28, .03, .0097)],  # a patch of the same surface from right beside it: box, and how far away the good surface is
    'buildtec-erina-1-wide': [(.7565, .452, .806, .525, -.07, -.006), (.3965, .415, .4165, .51, -.022, -.002), (.547, .425, .567, .57, -.021, -.001)]}
CORDS = {'buildtec-erina-0-wide': [(.8175, .135, .836, .285, .262)], 'buildtec-avalon-3-wide': [(.6175, .262, .6325, .408)], 'buildtec-avalon-4-wide': [(.505, .215, .523, .365)]}
LINES = {'buildtec-avalon-3-wide': [(.70, .255, .832, .345)]}  # a thin cord or a bare ceiling that came out broken: the model's own lines, in the colours around them
PICK = {
    'buildtec-erina-0-wide': (12, [(0, 22, (.72, .22, 1, .72)), (1, 21, (.735, .665, 1, 1)), (2, 21, (.19, .215, .465, .585)), (3, 21, (.755, .235, 1, .60), 'flat')]), 'buildtec-erina-1-wide': (13, [(0, 24, (.523, .298, .889, .226, .889, .77, .50, .77, .50, .435, .523, .435))]), 'buildtec-erina-2-wide': (13, [(0, 23, (0, 0, .13, 0, .13, .055, .185, .065, .185, .835, .121, .865, .121, .94, 0, 1))]),
    'buildtec-erina-3-wide': (13, [(0, 21, (.072, .205, .338, .655)), (1, 22, (.492, .29, .641, .75))]), 'buildtec-erina-4-wide': (12, [(0, 25, (.185, .33, .468, .33, .468, .612, .185, .612))]),
    'buildtec-avalon-0-wide': (12, [(0, 22, (.768, .255, 1, .09, 1, .70, .757, .70)), (0, 21, (.768, .255, 1, .09, 1, .375, .768, .375)), (0, 22, (.86, .58, 1, .79)), (1, 22, (.90, .80, 1, 1))]), 'buildtec-avalon-1-wide': (12, [(0, 21, (.41, .262, .464, .56))]), 'buildtec-avalon-2-wide': (13, [(0, 22, (.48, .24, .69, .61))]),
    'buildtec-avalon-3-wide': (12, [(0, 22, (.37, .19, .705, .81)), (0, 21, (.575, .379, .645, .475)), (1, 21, (.228, .28, .35, .585)), (2, 21, (.80, .04, 1, 1))]), 'buildtec-avalon-4-wide': (12, [(0, 22, (.50, .30, .66, .63))]), 'buildtec-avalon-5-wide': (12, [(0, 25, (.205, .24, .435, .575)), (1, 23, (0, .20, .13, .59))])}

def settle(a, b, cv2, np, T=420, to=None, far=32):  # b moved onto a, window by window, smoothly: what one flat move for the whole picture leaves over
    H, W = a.shape[:2]; A, B = edges(a, cv2, np), edges(b, cv2, np); yy, xx = np.mgrid[0:H, 0:W].astype('float32'); sx = np.zeros((H, W), 'float32'); sy = sx.copy(); sw = sx + 1e-6; most = 0
    for cy in np.linspace(T / 3, H - T / 3, 5):
        for cx in np.linspace(T / 2, W - T / 2, 8):
            x0, x1, y0, y1 = [int(v) for v in (max(0, cx - T / 2), min(W, cx + T / 2), max(0, cy - T / 3), min(H, cy + T / 3))]; p, q = A[y0:y1, x0:x1], B[y0:y1, x0:x1]; dx = dy = 0
            if p.std() > .05 and q.std() > .05:
                M = np.eye(2, 3, dtype='float32'); was = float(np.corrcoef(p.ravel(), q.ravel())[0, 1])
                try:
                    cc, M = cv2.findTransformECC(p, q, M, cv2.MOTION_TRANSLATION, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-5), None, 5)
                    if cc > was + .01 and math.hypot(M[0, 2], M[1, 2]) < far: dx, dy = M[0, 2], M[1, 2]
                except cv2.error: pass
            g = np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * (T * .262) ** 2)); sx += g * dx; sy += g * dy; sw += g; most = max(most, math.hypot(dx, dy))
    return pull(b, xx + sx / sw, yy + sy / sw, cv2, np, to), most

def blend(a, b, m, cv2, np, levels=6):  # broad tones cross over slowly and fine texture quickly, so neither a tone step nor a doubled texture shows
    pa, pb, pm = [a.astype('float32')], [b.astype('float32')], [m.astype('float32')]
    for _ in range(levels): [p.append(cv2.pyrDown(p[-1])) for p in (pa, pb, pm)]
    out = pa[-1] * (1 - pm[-1][..., None]) + pb[-1] * pm[-1][..., None]
    for i in range(levels - 1, -1, -1):
        size = pa[i].shape[1::-1]; up = lambda p: cv2.pyrUp(p, dstsize=size); out = up(out) + (pa[i] - up(pa[i + 1])) * (1 - pm[i][..., None]) + (pb[i] - up(pb[i + 1])) * pm[i][..., None]
    far = cv2.GaussianBlur((m < .02).astype('float32'), (0, 0), 3)[..., None] * (np.minimum.reduce(np.meshgrid(*[np.minimum(np.arange(n), np.arange(n)[::-1]) for n in m.shape[::-1]])) < 12)[..., None]  # the rim of the crop stays as it was
    return np.clip(out * (1 - far) + a * far, 0, 255)

def cord(pic, model, box, cv2, np):  # one straight thin cord, where the model has it
    H, W = model.shape[:2]; dx, dy = round(W * TRIM / 2), round(H * TRIM / 2); x0, y0, x1, y1 = [round(q * z) for q, z in zip(box, (W - 2 * dx, H - 2 * dy) * 2)]; stop = round(box[4] * (H - 2 * dy)) if len(box) > 4 else y1; g = cv2.cvtColor(model[dy + y0:dy + y1, dx + x0:dx + x1], cv2.COLOR_BGR2GRAY).astype('float32'); rows = np.arange(y0, y1)
    dark = np.clip(np.median(g, 1, keepdims=True) - g - 12, 0, None); ok = dark.sum(1) > 20; k = np.polyfit(rows[ok], (dark[ok] * np.arange(x0, x1)).sum(1) / dark[ok].sum(1), 1); p = pic.astype('float32').copy(); t = np.linspace(0, 1, x1 - x0)[None, :, None]
    soft = cv2.GaussianBlur(p, (0, 0), 2); p[y0:stop, x0:x1] = soft[y0:stop, x0 - 3:x0 - 2] * (1 - t) + soft[y0:stop, x1 + 2:x1 + 3] * t
    top = rows[ok][0]; xx = np.arange(x0, x1)[None, :]; a = np.clip(1.5 - np.abs(xx - np.polyval(k, rows)[:, None]), 0, 1) * (rows[:, None] >= top); p[y0:y1, x0:x1] = p[y0:y1, x0:x1] * (1 - a[..., None]) + np.float32([44, 46, 50]) * a[..., None]; return p

PICK['buildtec-erina-0-wide'][1].append((4, 32, None))  # visual review 4: real cloth. Round 18 refused the redrawn trees (fogged glass), kitchen (another garden), marble stone (not the model's finish) and the second sofa (no gain)
for _v in [f'buildtec-erina-{i}' for i in range(5)] + [f'buildtec-avalon-{i}' for i in range(6)]: PICK[_v + '-tall'] = (13, [])  # upright, for phones
for _v, _s in {'erina-0': 42, 'erina-1': 43, 'erina-3': 42, 'erina-4': 43, 'avalon-1': 42, 'avalon-2': 42, 'avalon-4': 41, 'avalon-5': 41}.items(): PICK[f'buildtec-{_v}-tall'] = (13, [(0, _s, None)])  # rounds 17 and 19; the parts are made from captures with the black door corners painted out

def join(cond, parts, out, *seeds):
    import cv2, numpy as np
    os.makedirs(out, exist_ok=True); dirs = dict(x.split('=') for x in seeds); rows = []
    for v, (seed, use) in PICK.items():
        if str(seed) not in dirs or not os.path.exists(f'{dirs[str(seed)]}/full/{v}.png'): continue
        W, H, _ = SHAPE[v.rsplit('-', 1)[1]]; dx, dy = round(W * TRIM / 2), round(H * TRIM / 2)
        src = dirs[str(seed)]; rows += [r for r in json.load(open(f'{src}/rows.json')) if r['v'] == v]; model = cv2.imread(f'{cond}/{v}.png'); pic, most = settle(model, cv2.imread(f'{src}/full/{v}.png'), cv2, np, to=TOWARDS.get(v)); pic = match(pic, model, cv2, np).astype('float32')[dy:H - dy, dx:W - dx]; print(f'{v}: settled by up to {most:.0f} px')
        if v in NUDGE:
            mid, half, px = NUDGE[v]; h, w = pic.shape[:2]; yy, xx = np.mgrid[0:h, 0:w].astype('float32'); pic = cv2.remap(pic, xx, yy - px * np.clip(1.6 * np.cos(np.clip((yy / h - mid) / half, -1, 1) * np.pi / 2), 0, 1), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT_101)
        for n, s2, part, *how in use:
            x0, y0, x1, y1 = crop_of(DETAIL[v][n][0], W, H); a = cv2.imread(f'{parts}/{v}-{n}-model.png'); b, most = settle(a, cv2.imread(f'{parts}/{v}-{n}-s{s2}.png'), cv2, np, far=6 if 'flat' in how else 32); w, h = x1 - x0, y1 - y0; b = match(b, a, cv2, np, a.shape[1] / w)
            b = cv2.resize(b, (w, h), interpolation=cv2.INTER_AREA).astype('float32'); full = cv2.copyMakeBorder(pic, dy, dy, dx, dx, cv2.BORDER_REFLECT_101); old = full[y0:y1, x0:x1]
            if part: xs, ys = (part[::2], part[1::2]); u = crop_of((min(xs), min(ys), max(xs), max(ys)), W, H); l, t, r, d = [max(0, u[0] - x0), max(0, u[1] - y0), min(w, u[2] - x0), min(h, u[3] - y0)]
            else: l, t, r, d = 0, 0, w, h
            l, t, r, d = max(l, 14 if x0 > dx else 0), max(t, 14 if y0 > dy else 0), min(r, w - 14 if x1 < W - dx else w), min(d, h - 14 if y1 < H - dy else h)
            rim = max(6, round(min(r - l, d - t) * .05)); X, Y = np.arange(w) + .5, np.arange(h) + .5; up = lambda z: np.clip(z / rim, 0, 1).astype('float32')
            m = (up(Y - t) if y0 + t > dy else up(Y - t + rim)) * (up(d - Y) if y0 + d < H - dy else 1); m = m[:, None] * ((up(X - l) if x0 + l > dx else up(X - l + rim)) * (up(r - X) if x0 + r < W - dx else 1))[None, :]
            if part and len(part) > 4: poly = np.zeros((h, w), 'float32'); cv2.fillPoly(poly, [np.int32([[X * (W - 2 * dx) + dx - x0, Y * (H - 2 * dy) + dy - y0] for X, Y in zip(xs, ys)])], 1); m = cv2.GaussianBlur(poly, (0, 0), 2)  # a part cut along its own frame
            ring = ((m < .95) & (m > .02)).astype('float32'); sig = max(12, min(r - l, d - t) / 4); soft = lambda a: cv2.GaussianBlur(a, (0, 0), sig)  # the difference at the rim is carried softly inwards, so no step shows
            diff = np.clip(cv2.GaussianBlur(old, (0, 0), 4) - cv2.GaussianBlur(b, (0, 0), 4), -36, 36); b = np.clip(b + np.dstack([soft(diff[..., i] * ring) for i in range(3)]) / (soft(ring) + 1e-3)[..., None], 0, 255)
            if 'clone' in how: M8 = np.zeros((h, w), 'uint8'); M8[t:d, l:r] = 255; u8 = lambda a: np.clip(a, 0, 255).astype('uint8'); b = cv2.seamlessClone(u8(b), u8(old), M8, ((l + r) // 2, (t + d) // 2), cv2.NORMAL_CLONE).astype('float32'); m[:] = 1  # only the drawing of the part, in the colours around it
            full[y0:y1, x0:x1] = b if 'clone' in how else blend(old, b, m, cv2, np); pic = full[dy:H - dy, dx:W - dx]; print(f'   part {n}: settled by up to {most:.0f} px')
        for x0, y0, x1, y1, ax, ay in HEAL.get(v, []):
            w, h = W - 2 * dx, H - 2 * dy; x0, x1, y0, y1 = [2 * round(q * z / 2) for q, z in ((x0, w), (x1, w), (y0, h), (y1, h))]; u8 = np.clip(pic, 0, 255).astype('uint8'); from_ = cv2.warpAffine(u8, np.float32([[1, 0, -ax * w], [0, 1, -ay * h]]), (w, h), borderMode=cv2.BORDER_REFLECT_101); m = np.zeros((h, w), 'uint8'); m[y0:y1, x0:x1] = 255
            pic = cv2.seamlessClone(from_, u8, m, ((x0 + x1) // 2, (y0 + y1) // 2), cv2.NORMAL_CLONE)
        for box, good in TONE.get(v, []):
            px = lambda b: [round(q * z) for q, z in zip(b, (W - 2 * dx, H - 2 * dy) * 2)]; bar = (cv2.cvtColor(model, cv2.COLOR_BGR2GRAY)[dy:H - dy, dx:W - dx] > 135).astype('float32'); x0, y0, x1, y1 = px(good); t = bar[y0:y1, x0:x1] > 0; want = np.median(pic[y0:y1, x0:x1][t], 0); x0, y0, x1, y1 = px(box); b = pic[y0:y1, x0:x1].astype('float32'); t = bar[y0:y1, x0:x1]
            for r in range(y1 - y0):
                q = t[r] > 0
                if q.sum() > 4: now = np.median(b[max(0, r - 6):r + 7][t[max(0, r - 6):r + 7] > 0], 0); b[r] += (want - now) * cv2.GaussianBlur(t[r][None], (3, 1), 0)[0][:, None]
            pic = pic.astype('float32').copy(); pic[y0:y1, x0:x1] = np.clip(b, 0, 255)
        for box in CORDS.get(v, []): pic = cord(pic, model, box, cv2, np)
        for box in LINES.get(v, []):
            full = np.clip(cv2.copyMakeBorder(pic, dy, dy, dx, dx, cv2.BORDER_REFLECT_101), 0, 255).astype('uint8'); x0, y0, x1, y1 = [round(q * z + o) for q, z, o in zip(box, (W - 2 * dx, H - 2 * dy) * 2, (dx, dy) * 2)]
            x0, x1, y0, y1 = x0 - x0 % 2, x1 - x1 % 2, y0 - y0 % 2, y1 - y1 % 2; m = np.zeros((H, W), 'uint8'); m[y0:y1, x0:x1] = 255; pic = cv2.seamlessClone(cv2.morphologyEx(model, cv2.MORPH_OPEN, np.ones((7, 7), 'uint8')), full, m, ((x0 + x1) // 2, (y0 + y1) // 2), cv2.NORMAL_CLONE)[dy:H - dy, dx:W - dx]
        for box in SCREENS.get(v, []):  # a television that is off shows no second room: the model's own plain dark screen
            x0, y0, x1, y1 = crop_of(box, W, H); g = cv2.cvtColor(model[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY); n, lab, st, _ = cv2.connectedComponentsWithStats((g < 70).astype('uint8')); k = 1 + int(np.argmax(st[1:, 4])); hull = cv2.convexHull(cv2.findNonZero((lab == k).astype('uint8'))); m = np.zeros(g.shape, 'uint8'); cv2.fillConvexPoly(m, hull, 1)
            m = cv2.GaussianBlur(cv2.erode(m, np.ones((5, 5))).astype('float32'), (0, 0), 1.2)[..., None]; full = cv2.copyMakeBorder(pic, dy, dy, dx, dx, cv2.BORDER_REFLECT_101).astype('float32'); full[y0:y1, x0:x1] = model[y0:y1, x0:x1].astype('float32') * .8 * m + full[y0:y1, x0:x1] * (1 - m); pic = full[dy:H - dy, dx:W - dx]
        cv2.imwrite(f'{out}/{v}.png', np.clip(pic, 0, 255).astype('uint8'))
    json.dump(rows, open(f'{out}/rows.json', 'w'), indent=1)

def match(p, c, cv2, np, z=1, k=.8):  # p takes the broad light and wall colour of c and keeps its own fine texture. z: how much p is enlarged
    blur = lambda a: cv2.GaussianBlur(a, (0, 0), 30 * z); lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).astype('float32'); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - .055)
    p, c = p.astype('float32') / 255, c.astype('float32') / 255; P, C, g = lin(p), lin(c), cv2.cvtColor(p, cv2.COLOR_BGR2GRAY); d = np.log(C + .02) - np.log(P + .02); light = d.mean(2); mg = blur(g); md = blur(light); e = (blur(g * light) - mg * md) / (blur(g * g) - mg * mg + .01)
    low = (blur(e) * g + blur(md - e * mg))[..., None]  # brightness: an edge-keeping blur, guided by the picture
    # colour: only from surfaces that are near white or wood in the model, so a blue sky or green lawn does not tint the wall beside it
    room = ((c[..., 0] < c[..., 2] + .03) & (c[..., 1] < c[..., 2] + .03)).astype('float32'); wide = lambda a: cv2.GaussianBlur(a, (0, 0), 70 * z); near = wide(room) + 1e-3; soft = cv2.GaussianBlur(cv2.erode(room, np.ones((3, 3))), (0, 0), 2)
    low = low + np.dstack([wide((d[..., i] - light) * room) / near for i in range(3)]) * soft[..., None]
    return np.round(np.clip(srgb(P * np.exp(np.clip(k * low, -.45, .45))), 0, 1) * 255).astype('uint8')

def place(src, app, *passed):
    import cv2
    rows = {r['v']: r for r in json.load(open(f'{src}/rows.json'))}
    for slug in VIEWS:
        f = f'{app}/{slug}.json'; have = {p['src']: p for p in json.load(open(f))['pictures']}
        for v in passed:  # a name with a minus in front takes the picture out
            if v.startswith('-' + slug): name = v[len(slug) + 2:] + '.jpg'; have.pop(f'{slug}/{name}', None); os.path.exists(f'{app}/{slug}/{name}') and os.remove(f'{app}/{slug}/{name}'); continue
            if not v.startswith(slug): continue
            r = rows[v]; name = v[len(slug) + 1:] + '.jpg'; os.makedirs(f'{app}/{slug}', exist_ok=True)
            cv2.imwrite(f'{app}/{slug}/{name}', cv2.imread(f'{src}/{v}.png'), [cv2.IMWRITE_JPEG_QUALITY, 84, cv2.IMWRITE_JPEG_PROGRESSIVE, 1, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
            have[f'{slug}/{name}'] = {'view': r['view'], 'src': f'{slug}/{name}', 'aspect': r['aspect'], 'fov': r['fov']}
        json.dump({'how': 'Made on a computer of ours with the open image model FLUX.2 klein, from the stored 3D picture at this exact camera, then checked against it.', 'pictures': [have[k] for k in sorted(have)]}, open(f, 'w'), indent=1)

SHADES = {'buildtec-erina-4-wide': [((.5735, .3885), (.5868, .3885), (.5878, .396), (.5878, .4215), (.5695, .4215), (.5725, .392))]}  # half hidden, so named by hand

def lamps(cond, app, kind='wide'):
    """The lamps are lit in the 3D home but came out dull, and faded into the wall. Lights up the shades only, where the model has them. Run once on fresh pictures."""
    import cv2, numpy as np, glob
    from PIL import Image
    for f in sorted(glob.glob(f'{app}/*/*-{kind}.jpg')):
        slug, name = f[:-4].split('/')[-2:]; src = Image.open(f); p = np.asarray(src.convert('RGB')) / 255.; H, W, _ = p.shape
        m = cv2.imread(f'{cond}/{slug}-{name}.png'); h, w, _ = m.shape; x, y = round(w * .0175), round(h * .0175); m = cv2.resize(m[y:h - y, x:w - x], (W, H), interpolation=cv2.INTER_AREA)
        soft = cv2.GaussianBlur(p.astype('float32'), (0, 0), 1); edge = np.sqrt(sum(cv2.Sobel(soft, cv2.CV_32F, *o, ksize=3) ** 2 for o in ((1, 0), (0, 1))).max(2)) / 8
        n, l, st, _ = cv2.connectedComponentsWithStats(((m.min(2) > 245) & (m.max(2) > 253)).astype('uint8')); glow = np.zeros((H, W), 'float32'); got = 0
        for k in range(1, n):
            bx, by, bw, bh, area = st[k]; one = l == k
            if area < 60 or by + bh > H * .62 or not .55 < bh / bw < 1.5 or not .68 < area / (bw * bh) < .95: continue
            rows = one[by:by + bh].sum(1); t, b = rows[max(1, bh // 8)], rows[-max(2, bh // 8)]
            if not 1.12 < b / max(t, 1) < 2.6: continue  # a shade is narrow at the top and wide at the foot
            mid = [np.where(one[by + r])[0].mean() for r in (max(1, bh // 8), bh - max(2, bh // 8))]
            if abs(mid[0] - mid[1]) > bw * .07: continue  # and even on both sides; a sunlit cupboard door is not
            got += 1; hull = cv2.convexHull(np.argwhere(one)[:, ::-1].astype('int32'))[:, 0].astype('float32'); mid = hull.mean(0)
            ring = np.concatenate([a + (b - a) * np.linspace(0, 1, 24, endpoint=False)[:, None] for a, b in zip(hull, np.roll(hull, -1, 0)) if np.hypot(*(b - a)) > 3]); r = max(2, round(bw * .09)); best = (-1,)
            for sx in np.arange(.92, 1.13, .04):  # the painted shade sits a few pixels off the model's: find the outline where the picture itself changes
                for sy in np.arange(.92, 1.13, .04):
                    q = (ring - mid) * (sx, sy) + mid
                    for ox in range(-r, r + 1):
                        for oy in range(-r, r + 1):
                            u = np.round(q + (ox, oy)).astype(int); u[:, 0] = u[:, 0].clip(0, W - 1); u[:, 1] = u[:, 1].clip(0, H - 1); v = np.minimum(edge[u[:, 1], u[:, 0]], .12).mean() - .0006 * (abs(ox) + abs(oy)) - .02 * (abs(sx - 1) + abs(sy - 1))
                            if v > best[0]: best = (v, sx, sy, ox, oy)
            own = (hull - mid) * best[1:3] + mid + best[3:]; full = np.zeros((H, W), 'uint8'); cv2.fillConvexPoly(full, np.round(own).astype('int32'), 1); by, bh = int(own[:, 1].min()), int(np.ptp(own[:, 1]))
            core = cv2.GaussianBlur(cv2.erode(full, np.ones((3, 3), 'uint8')).astype('float32'), (0, 0), .9) * full
            fall = np.clip(.62 + .38 * (np.arange(H) - by) / bh, 0, 1)[:, None]; glow = np.maximum(glow, core * fall)  # a little stronger toward the foot, where the bulb hangs
        for poly in SHADES.get(f'{slug}-{name}', []):
            got += 1; full = np.zeros((H, W), 'uint8'); cv2.fillConvexPoly(full, np.round(np.float32(poly) * (W, H)).astype('int32'), 1); glow = np.maximum(glow, cv2.GaussianBlur(full.astype('float32'), (0, 0), .7) * full * .9)
        if not got: print(slug, name, 'no lamp'); continue
        lit = 1 - (1 - p) * (1 - glow[..., None] * np.array([.86, .80, .66])); Image.fromarray((lit * 255).round().astype('uint8')).save(f, qtables=src.quantization, subsampling=2, optimize=True, progressive=True); print(slug, name, 'lamps', got)

def balance(cond, app, kind='wide'):
    """White balance only: one gain per colour channel, so the white walls of each picture have the tint they have in the 3D home. Running it again changes nothing."""
    import cv2, numpy as np, glob
    from PIL import Image
    lin = lambda q: np.where(q <= .04045, q / 12.92, ((q + .055) / 1.055) ** 2.4); back = lambda q: np.where(q <= .0031308, q * 12.92, 1.055 * np.clip(q, 0, None) ** (1 / 2.4) - .055)
    lab = lambda q: cv2.cvtColor(q.astype('float32'), cv2.COLOR_RGB2LAB)
    for f in sorted(glob.glob(f'{app}/*/*-{kind}.jpg')):
        slug, name = f[:-4].split('/')[-2:]; src = Image.open(f); p = np.asarray(src.convert('RGB')) / 255.; H, W, _ = p.shape
        m = cv2.imread(f'{cond}/{slug}-{name}.png')[..., ::-1]; h, w, _ = m.shape; x, y = round(w * .0175), round(h * .0175); m = cv2.resize(m[y:h - y, x:w - x], (W, H), interpolation=cv2.INTER_AREA) / 255.
        P, M = lab(p), lab(m); white = (abs(M[..., 1]) < 6) & (M[..., 2] > -2) & (M[..., 2] < 16) & (M[..., 0] > 62) & (M[..., 0] < 97) & (P[..., 0] < 98)
        d = np.median(M[white], 0) - np.median(P[white], 0); d[1:] = np.clip(d[1:], -3, 3)
        if 'Alfresco' in VIEWS[slug][int(name[0])]: continue  # outside: its white walls stand in the shade, so they say nothing about the light
        if abs(d[1:]).max() < .4: print(slug, name, 'already matches'); continue
        c = np.median(P[white], 0); rgb = lambda v: lin(cv2.cvtColor(np.float32([[v]]), cv2.COLOR_LAB2RGB)[0, 0].astype(float)); g = rgb(c + [0, d[1], d[2]]) / rgb(c)
        out = np.clip(back(lin(p) * g), 0, 1); Image.fromarray((out * 255).round().astype('uint8')).save(f, qtables=src.quantization, subsampling=2, optimize=True, progressive=True); print(slug, name, 'tint', d[1:].round(1), 'gain', g.round(3))

if __name__ == '__main__': {'render': render, 'balance': balance, 'lamps': lamps, 'align': align, 'detail': detail, 'join': join, 'place': place}[sys.argv[1]](*sys.argv[2:])
