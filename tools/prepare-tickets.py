#!/usr/bin/env python3
"""Prepares files in 票券預約/ for tools/build-tickets.mjs. Output goes to 票券預約/.rendered/ (git-ignored with the rest).

  python3 -m venv .venv && .venv/bin/pip install pymupdf opencv-python-headless segno
  .venv/bin/python tools/prepare-tickets.py

1. PDF pages -> PNG (white margins trimmed), named <pdf name>-<page>.png. Identical pages are written once
   and the others listed in pages.json, so shared small print is not stored per passenger.
2. For every ticket in tickets.json with "qr": {"file", "rect"}: reads the code off the image and redraws it
   crisp as qr/<id>.png. The redrawn code is kept only if every module equals the one on the ticket and it
   reads back as the same text. Some issuers fill the spare bits their own way, so a fresh code never matches
   theirs; then the ticket's own modules are copied, if each one is plainly dark or light. Failing that, the
   build falls back to cutting the code out of the image.
"""
import glob, hashlib, json, os, sys
import cv2, numpy as np, pymupdf, segno

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '票券預約')
out = os.path.join(root, '.rendered'); os.makedirs(os.path.join(out, 'qr'), exist_ok=True)

def trim(img, pad=28):
    ys, xs = np.where(img.min(axis=2) < 245)
    if not len(ys): return img
    y0, y1 = max(0, ys.min() - pad), min(img.shape[0], ys.max() + pad)
    return img[y0:y1]

pages, seen = {}, {}
for pdf in sorted(glob.glob(os.path.join(root, '**', '*.pdf'), recursive=True)):
    doc = pymupdf.open(pdf); base = os.path.splitext(os.path.basename(pdf))[0]
    for i, page in enumerate(doc):
        pm = page.get_pixmap(dpi=150)
        img = np.frombuffer(pm.samples, np.uint8).reshape(pm.height, pm.width, pm.n)[:, :, :3][:, :, ::-1]
        # drop the "Page n" footer and the print time, which differ per file, before comparing or trimming
        body = trim(img[: int(pm.height * .955)].copy())
        key = hashlib.sha1(body.tobytes()).hexdigest()
        name = f'{base}-{i + 1}.png'
        if key not in seen:
            seen[key] = name; cv2.imencode('.png', body)[1].tofile(os.path.join(out, name))
        pages[name] = seen[key]
json.dump(pages, open(os.path.join(out, 'pages.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'PDF: {len(pages)} pages, {len(seen)} distinct')

def copy_modules(img, n):
    """The ticket's own modules as an n x n array, or None if any module is not plainly dark or light."""
    dark = img.max(axis=2) < 128
    ys, xs = np.where(dark)
    top, left = ys.min(), xs.min()
    sy, sx = (ys.max() + 1 - top) / n, (xs.max() + 1 - left) / n
    m = np.zeros((n, n), np.uint8)
    for r in range(n):
        for c in range(n):
            # the middle of the module: its edges may be blurred, its centre must be one colour
            core = dark[round(top + (r + .3) * sy):round(top + (r + .7) * sy), round(left + (c + .3) * sx):round(left + (c + .7) * sx)]
            if not core.size or core.min() != core.max(): return None
            m[r, c] = core[0, 0]
    return m

det = cv2.QRCodeDetector()
man = json.load(open(os.path.join(root, 'tickets.json'), encoding='utf-8'))
for it in man['items']:
    q = it.get('qr')
    if not q: continue
    x, y, w, h = q['rect']
    img = cv2.imdecode(np.fromfile(os.path.join(root, q['file']), np.uint8), cv2.IMREAD_COLOR)[y:y + h, x:x + w]
    val, _, straight = det.detectAndDecode(cv2.resize(img, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC))
    target = os.path.join(out, 'qr', it['id'] + '.png')
    if os.path.exists(target): os.remove(target)
    if not val or (it.get('code') and val != it['code']):
        print(it['id'], 'QR 讀不出來或和票號不符，改用原圖裁切'); continue
    read = (straight < 128).astype(np.uint8); ver = (read.shape[0] - 17) // 4; hit = None
    for err in 'LMQH':
        for mask in range(8):
            try: code = segno.make(val, version=ver, error=err, mask=mask, micro=False, boost_error=False)
            except Exception: continue
            m = np.array([[1 if c else 0 for c in row] for row in code.matrix], np.uint8)
            if m.shape == read.shape and (m == read).all(): hit = code; break
        if hit: break
    if hit:
        hit.save(target, scale=12, border=4, dark='#000', light='#fff'); how = '重畫完成，與票面逐格相同'
    else:
        m = copy_modules(img, read.shape[0])
        if m is None: print(it['id'], '重畫的 QR 與票面不完全相同，改用原圖裁切'); continue
        big = np.kron(np.pad(1 - m, 4, constant_values=1) * 255, np.ones((12, 12), np.uint8)).astype(np.uint8)
        cv2.imencode('.png', big)[1].tofile(target); how = '照票面逐格複製完成'
    back, _, _ = det.detectAndDecode(cv2.imdecode(np.fromfile(target, np.uint8), cv2.IMREAD_COLOR))
    if back != val: os.remove(target); print(it['id'], '重畫的 QR 讀回不同，改用原圖裁切'); continue
    print(it['id'], f'QR v{ver} {how}')
