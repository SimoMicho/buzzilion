"""Count how many QBReader tossups and bonuses mention each Frequency answer anywhere (answerline OR clues),
using QBReader's search (searchType=all, whole-word, accent-insensitive), limited to the prompt's categories.
Usage: python3 fetch_clue_counts.py tools/freq_prompts.txt RAWDIR   -> RAWDIR/clues.json {"cats|pattern": count}"""
import json, sys, os, re, time, unicodedata, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
SRC, RAW = sys.argv[1:3]; path = f'{RAW}/clues.json'
cache = json.load(open(path)) if os.path.exists(path) else {}
ACC = {'a': 'aáàâäãåā', 'e': 'eéèêëē', 'i': 'iíìîïī', 'o': 'oóòôöõøō', 'u': 'uúùûüū', 'c': 'cçč', 'n': 'nñń', 's': 'sšś', 'z': 'zžź', 'r': 'rř', 'y': 'yý', 'g': 'gğ', 'l': 'lł'}
def pattern(name):
    s = unicodedata.normalize('NFD', name); s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    out = ''
    for ch in s:
        lo = ch.lower()
        if lo in ACC: out += '[' + ACC[lo] + ACC[lo].upper() + ']'
        elif ch in "'’": out += "['’]"
        elif ch.isalnum(): out += ch
        elif ch == ' ': out += '[ -]'
        else: out += re.escape(ch)
    return r'\b' + out + r'\b'
def names(al):
    """display name plus aliases that are not a bare surname of a multi-word name"""
    first = al[0]; keep = [first]
    for a in al[1:]:
        if ' ' not in a and ' ' in first and first.split()[-1].lower() == a.lower(): continue
        keep.append(a)
    return keep
jobs = set()
prompts = []
for line in open(SRC, encoding='utf-8'):
    line = line.strip()
    if line.startswith('## '): cats = [c.strip() for c in line[3:].split('|')[1].split(',') if c.strip()]; prompts.append(cats); continue
    if not line or line.startswith('#') or not prompts: continue
    for a in line.split(';'):
        al = [x.strip() for x in a.split('/') if x.strip()]
        if al: jobs.add(','.join(prompts[-1]) + '|' + '|'.join(pattern(n) for n in names(al)))
todo = [j for j in jobs if j not in cache]
print('jobs', len(jobs), 'todo', len(todo), flush=True)
def get(job):
    cats, pats = job.split('|', 1)
    q = '(?:' + '|'.join(p[2:-2] for p in pats.split('|')) + ')'
    params = {'queryString': r'\b' + q + r'\b', 'regex': 'true', 'searchType': 'all', 'questionType': 'all',
              'maxReturnLength': 1, 'categories': cats}
    for _ in range(5):
        try:
            with urllib.request.urlopen('https://www.qbreader.org/api/query?' + urllib.parse.urlencode(params), timeout=40) as r:
                d = json.load(r); return job, d['tossups']['count'] + d['bonuses']['count']
        except Exception: time.sleep(2)
    return job, None
done = 0
with ThreadPoolExecutor(8) as ex:
    for job, n in ex.map(get, todo):
        if n is not None: cache[job] = n
        done += 1
        if done % 500 == 0: print(done, flush=True); json.dump(cache, open(path, 'w'))
json.dump(cache, open(path, 'w')); print('cached', len(cache))
