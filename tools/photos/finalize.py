# usage: finalize.py <wm dir> <out dir> '<json {sid: "cat:row:idx"}>'
import json, sys, io, re, time, urllib.request
from PIL import Image, ImageOps
WM, OUT, PICKS = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
UA = {'User-Agent': 'PromptLiveCatalog/1.0 (practice app)'}
def thumb(url, w=960):
    m = re.match(r'(https://upload\.wikimedia\.org/wikipedia/commons)/(\w)/(\w\w)/([^?]+)', url)
    return f'{m.group(1)}/thumb/{m.group(2)}/{m.group(3)}/{m.group(4)}/{w}px-{m.group(4)}'
credits = {}
try: credits = json.load(open(f'{OUT}/credits.json'))
except Exception: pass
for sid, ref in PICKS.items():
    cat, row, idx = ref.split(':')
    c = json.load(open(f'{WM}/cands_{cat}.json'))[f'{cat}:{row}'][int(idx)]
    for a in range(4):
        try:
            data = urllib.request.urlopen(urllib.request.Request(thumb(c['url']) if c['w'] > 960 else c['url'], headers=UA), timeout=40).read(); break
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(20 * (a + 1)); continue
            raise
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
    im = ImageOps.fit(im, (600, 600), Image.LANCZOS, centering=(0.5, 0.5))
    im.save(f'{OUT}/{sid}.jpg', quality=80, optimize=True, progressive=True)
    who = c['artist'] or 'ไม่ระบุชื่อ'
    credits[sid] = f"{who} · {c['license']} · Wikimedia Commons ({c['page']})"
    print(sid, c['license'], who[:40], flush=True)
    time.sleep(1)
json.dump(credits, open(f'{OUT}/credits.json', 'w'), ensure_ascii=False, indent=1)
