# Download licence-checked candidate photos from Wikimedia Commons into contact sheets.
# usage: python fetch.py <work dir>   (needs Pillow; reads queries.py next to this file)
import json, sys, io, time, re, urllib.request, urllib.parse
from PIL import Image, ImageDraw
OUT = sys.argv[1]
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'queries.py')).read())  # defines Q
UA = {'User-Agent': 'PromptLiveCatalog/1.0 (practice app)'}
OK = re.compile(r'^(cc0|public domain|pd|cc by( |-)?(sa )?\d)', re.I)
BRANDS = re.compile(r'dior|mac |chanel|loreal|l.or.al|maybelline|nivea|apple|airpods|samsung|xiaomi|sony|bose|jbl|nike|adidas|converse|vans|gucci|prada|louis|lv |hermes|rolex|casio|ray-?ban|oakley|dyson|philips|pampers|huggies|nestle|whiskas|royal canin|starbucks|nescafe|oreo|garmin|fitbit|anker|clinique|estee|lancome|revlon|shiseido|cetaphil|neutrogena|dove|ikea|tefal', re.I)
def get(url, tries=4):
    for a in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(20 * (a + 1)); continue
            raise
    raise RuntimeError('429')
api = lambda **p: json.loads(get('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode({'format': 'json', **p})))
strip = lambda h: re.sub('<[^>]+>', '', h or '').strip()
def thumb(url, w=500):
    m = re.match(r'(https://upload\.wikimedia\.org/wikipedia/commons)/(\w)/(\w\w)/([^?]+)', url)
    return f'{m.group(1)}/thumb/{m.group(2)}/{m.group(3)}/{m.group(4)}/{w}px-{m.group(4)}' if m else url
cands = {}
for cat, qs in Q.items():
    sheet = Image.new('RGB', (8*200, len(qs)*220), 'white'); d = ImageDraw.Draw(sheet)
    for row, q in enumerate(qs):
        titles = [r['title'] for r in api(action='query', list='search', srsearch=f'{q} filetype:bitmap', srnamespace=6, srlimit=40)['query']['search']]
        titles = [t for t in titles if not BRANDS.search(t)]
        time.sleep(1.5)
        info = api(action='query', titles='|'.join(titles[:40]), prop='imageinfo', iiprop='url|extmetadata|size|mime').get('query', {}).get('pages', {}) if titles else {}
        order = {t: i for i, t in enumerate(titles)}
        picked = []
        for pg in sorted(info.values(), key=lambda x: order.get(x['title'], 99)):
            if len(picked) == 8: break
            ii = (pg.get('imageinfo') or [{}])[0]; md = ii.get('extmetadata', {})
            lic = strip(md.get('LicenseShortName', {}).get('value'))
            if not OK.match(lic) or ii.get('mime') not in ('image/jpeg', 'image/png') or (ii.get('width') or 0) < 600: continue
            try: im = Image.open(io.BytesIO(get(thumb(ii['url'])))).convert('RGB')
            except Exception as e: print('thumb fail', e, flush=True); continue
            t = im.copy(); t.thumbnail((196, 196)); i = len(picked)
            sheet.paste(t, (i*200 + 2, row*220 + 2)); d.text((i*200 + 4, row*220 + 202), f'{row}{i} {lic[:16]}', fill='black')
            picked.append({'title': pg['title'], 'url': ii['url'].split('?')[0], 'page': ii.get('descriptionurl'), 'license': lic, 'artist': strip(md.get('Artist', {}).get('value'))[:80], 'w': ii.get('width'), 'h': ii.get('height')})
            time.sleep(1.0)
        cands[f'{cat}:{row}'] = picked
        print(cat, row, q, len(picked), flush=True)
        time.sleep(2)
    sheet.save(f'{OUT}/{cat}.jpg', quality=82)
    json.dump(cands, open(f'{OUT}/cands_{cat}.json', 'w'), ensure_ascii=False, indent=1)
