"""Look up QBReader alternate subcategories (Math, Computer Science, Earth Science...) for 'Other Science' items.
Usage: python3 fetch_altsub.py RAWDIR   -> writes RAWDIR/altsub.json {id: alternate_subcategory}"""
import json, sys, time, urllib.request, os
from concurrent.futures import ThreadPoolExecutor
RAW = sys.argv[1]; path = f'{RAW}/altsub.json'
known = json.load(open(path)) if os.path.exists(path) else {}
ids = []
for f in ['recent', 'classic', 'trash', 'bonus', 'more']:
    if os.path.exists(f'{RAW}/{f}.json'):
        ids += [t['id'] for t in json.load(open(f'{RAW}/{f}.json')) if t['s'] == 'Other Science' and t['id'] not in known]
def get(i):
    for _ in range(4):
        try:
            with urllib.request.urlopen(f'https://www.qbreader.org/api/tossup-by-id?id={i}', timeout=30) as r:
                return i, json.load(r)['tossup'].get('alternate_subcategory') or ''
        except Exception: time.sleep(1.5)
    return i, None
with ThreadPoolExecutor(6) as ex:
    for i, a in ex.map(get, ids):
        if a is not None: known[i] = a
json.dump(known, open(path, 'w')); print('altsub', len(known))
