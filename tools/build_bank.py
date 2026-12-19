"""Pull HS power-marked tossups from QBReader into raw pools.
Usage: python3 build_bank.py OUTDIR"""
import json, sys, time, random, re, urllib.request, urllib.parse
OUT = sys.argv[1]
API = "https://www.qbreader.org/api/random-tossup"
TARGET = {  # per pool
  'Literature': 1.0, 'History': 1.0, 'Science': 1.0, 'Fine Arts': 0.78,
  'Religion': 0.22, 'Mythology': 0.22, 'Philosophy': 0.18, 'Social Science': 0.22,
  'Geography': 0.24, 'Current Events': 0.1, 'Other Academic': 0.08}
POOLS = {'recent': (2020, 2026, 520), 'classic': (2012, 2019, 300)}
WS = re.compile(r'\s+')

def get(params):
    url = API + '?' + urllib.parse.urlencode(params)
    for _ in range(4):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                return json.load(r)['tossups']
        except Exception as e:
            time.sleep(2)
    return []

def clean(t):
    q = t['question_sanitized']
    q = re.sub(r'\s*\[[^\]]*\]', '', q)          # pronunciation guides
    q = WS.sub(' ', q).strip()
    if q.count('(*)') != 1: return None
    words = q.split(' ')
    if len(words) > 165 or len(words) < 50: return None
    a = t['answer']
    if len(t['answer_sanitized']) > 260: return None
    if '<' in q or 'Description acceptable' in q: return None
    return {'id': t['_id'], 'q': q, 'a': a, 'c': t['category'], 's': t['subcategory'],
            'd': t['difficulty'], 'set': t['set']['name'], 'y': t['set']['year']}

for pool, (y0, y1, base) in POOLS.items():
    got = {}
    for cat, w in TARGET.items():
        want = int(base * w); have = {}
        tries = 0
        while len(have) < want and tries < want // 12 + 15:
            tries += 1
            r = random.random()
            diffs = '3,4' if r < 0.78 else ('2' if r < 0.89 else '5')
            ts = get({'difficulties': diffs, 'categories': cat, 'number': 50, 'powermarkOnly': 'true',
                      'standardOnly': 'true', 'minYear': y0, 'maxYear': y1})
            for t in ts:
                c = clean(t)
                if c and c['id'] not in got and c['id'] not in have: have[c['id']] = c
            time.sleep(0.25)
        print(pool, cat, len(have), 'tries', tries, flush=True)
        got.update(have)
    json.dump(list(got.values()), open(f'{OUT}/{pool}.json', 'w'), ensure_ascii=False)
    print(pool, 'total', len(got))
