"""Door frame corners came out of the light bake black: the side pieces and the head piece shared the same corner (fixed in walkgen.py).
This fills only those dark texels in a stored light picture, from the same face beside them. Run: trimcorners.py <walk data dir of a home>"""
import base64, json, sys
import cv2, numpy as np
from PIL import Image

def fix(d, dry=False):
    room = json.loads(open(d + '/room.js').read().split('=', 1)[1].rstrip().rstrip(';')); g = room['groups']['ARCH']; f = d + '/' + g['atlas']
    src = Image.open(f); im = np.asarray(src.convert('RGB')).copy(); H, W, _ = im.shape; before = im.copy(); faces = 0
    t = np.frombuffer(base64.b64decode(g['mesh']), '<f4').reshape(-1, 3, 5); e = np.ptp(t[:, :, :3], axis=1); top = t[:, :, 1].max(1)
    wide = np.maximum(e[:, 0], e[:, 2]); side = (abs(wide - .07) < .012) & (e[:, 1] > 1.9) & (top > 2.0) & (top < 2.6); head = (abs(e[:, 1] - .07) < .012) & (wide > .6) & (top > 2.0) & (top < 2.6)
    for q in t[side | head]:
        p = np.stack([q[:, 3] * W, (1 - q[:, 4]) * H], 1); m = np.zeros((H, W), 'uint8'); cv2.fillConvexPoly(m, np.round(p).astype('int32'), 255); m = cv2.dilate(m, np.ones((5, 5), 'uint8')) > 0
        ys, xs = np.where(m); v = im[ys, xs].astype(int).sum(1); light = np.median(v)
        if light < 200: continue  # a dark frame or an unseen back: not white trim
        bad = v < light * .55
        if not bad.any() or bad.mean() > .3: continue
        good = np.median(im[ys[~bad], xs[~bad]], axis=0); im[ys[bad], xs[bad]] = good; faces += 1
    n = int((im != before).any(2).sum()); print(d.split('/')[-1], 'trim triangles', int((side | head).sum()), 'mended', faces, 'texels', n)
    if n and not dry: Image.fromarray(im).save(f, qtables=src.quantization, subsampling=0 if src.layer[0][1] == 1 else 2, optimize=True, progressive=bool(src.info.get('progressive')))

if __name__ == '__main__': [fix(d, '--dry' in sys.argv) for d in sys.argv[1:] if d != '--dry']
