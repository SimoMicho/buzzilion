"""Pull the extra pools for the Dec 2026 update from QBReader.
  raw/trash.json   Pop Culture HS tossups (2012+), mixed into the bank at packet rate
  raw/bonus.json   very hard tossups (college difficulty 7-9, 2016+) for the hidden Daily bonus question
  raw/more.json    extra HS tossups 2018+ (all categories, Fine Arts heavy) so the Daily never runs dry
  raw/freq/*.json  QBReader answer frequency lists (tossups + bonuses) per category, for Frequency mode
Usage: python3 build_extra.py RAWDIR [trash|bonus|freq ...]"""
import json, sys, time, random, re, urllib.request, urllib.parse, os
OUT = sys.argv[1]; WHAT = set(sys.argv[2:]) or {'trash', 'bonus', 'freq', 'more'}
WS = re.compile(r'\s+')
def fetch(url):
    for _ in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return json.load(r)
        except Exception: time.sleep(2)
    return None
def tossups(params):
    d = fetch('https://www.qbreader.org/api/random-tossup?' + urllib.parse.urlencode(params))
    return d['tossups'] if d else []
def clean(t, maxw=165):
    q = re.sub(r'\s*\[[^\]]*\]', '', t['question_sanitized']); q = WS.sub(' ', q).strip()
    if q.count('(*)') != 1: return None
    n = len(q.split(' '))
    if n > maxw or n < 50: return None
    if len(t['answer_sanitized']) > 260 or '<' in q or 'Description acceptable' in q: return None
    return {'id': t['_id'], 'q': q, 'a': t['answer'], 'c': t['category'], 's': t['subcategory'],
            'd': t['difficulty'], 'set': t['set']['name'], 'y': t['set']['year']}
def pull(cat, want, diffs, y0, y1, maxw, got):
    have = {}; tries = 0
    while len(have) < want and tries < want // 10 + 20:
        tries += 1
        for t in tossups({'difficulties': diffs, 'categories': cat, 'number': 50, 'powermarkOnly': 'true',
                          'standardOnly': 'true', 'minYear': y0, 'maxYear': y1}):
            c = clean(t, maxw)
            if c and c['id'] not in got and c['id'] not in have: have[c['id']] = c
        time.sleep(0.25)
    print(cat, diffs, len(have), 'tries', tries, flush=True)
    got.update(have)
if 'trash' in WHAT:
    got = {}
    pull('Pop Culture', 140, '2,3,4,5', 2020, 2026, 165, got)
    pull('Pop Culture', 80, '2,3,4,5', 2012, 2019, 165, got)
    json.dump(list(got.values()), open(f'{OUT}/trash.json', 'w'), ensure_ascii=False); print('trash', len(got))
if 'bonus' in WHAT:
    W = {'Literature': 90, 'History': 90, 'Science': 90, 'Fine Arts': 70, 'Religion': 22, 'Mythology': 22,
         'Philosophy': 20, 'Social Science': 22, 'Geography': 16, 'Other Academic': 8, 'Pop Culture': 30}
    got = {}
    for cat, n in W.items(): pull(cat, n, '7,8,9', 2016, 2026, 230, got)
    json.dump(list(got.values()), open(f'{OUT}/bonus.json', 'w'), ensure_ascii=False); print('bonus', len(got))
if 'more' in WHAT:
    have_ids = set()
    for f in ['recent', 'classic', 'trash', 'bonus']:
        if os.path.exists(f'{OUT}/{f}.json'): have_ids |= {t['id'] for t in json.load(open(f'{OUT}/{f}.json'))}
    W = {'Fine Arts': 450, 'Literature': 250, 'History': 250, 'Science': 300, 'Religion': 120, 'Mythology': 120,
         'Philosophy': 120, 'Social Science': 120, 'Geography': 60, 'Pop Culture': 120}
    got = {i: None for i in have_ids}
    for cat, n in W.items(): pull(cat, n, '2,3,4,5', 2018, 2026, 165, got)
    more = [v for v in got.values() if v]
    json.dump(more, open(f'{OUT}/more.json', 'w'), ensure_ascii=False); print('more', len(more))
if 'freq' in WHAT:
    os.makedirs(f'{OUT}/freq', exist_ok=True)
    for cat in ['Literature', 'History', 'Science', 'Fine Arts', 'Religion', 'Mythology', 'Philosophy',
                'Social Science', 'Current Events', 'Geography', 'Other Academic', 'Pop Culture']:
        d = fetch('https://www.qbreader.org/api/frequency-list?' + urllib.parse.urlencode({'category': cat, 'limit': 200000}))
        L = [[x['answer_normalized'], x['count']] for x in d['frequencyList']]
        json.dump(L, open(f'{OUT}/freq/{cat}.json', 'w'), ensure_ascii=False); print('freq', cat, len(L), flush=True)
        time.sleep(0.5)
