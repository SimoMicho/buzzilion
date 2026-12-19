"""Combine raw pools into bank.js with a pre-scheduled year+ of Daily Buzz rounds.
Usage: python3 make_bank.py RAWDIR OUT.js
Item flag (last field): 0 = QBReader HS, 1 = Illinois packet (no power mark), 2 = hidden Daily bonus question.
Day 0 (2026-12-18) is frozen: its item ids are kept from the existing OUT.js when it exists."""
import json, sys, random, re, datetime, os
RAW, OUT = sys.argv[1], sys.argv[2]
old_day0 = None
if os.path.exists(OUT):
    t = open(OUT, encoding='utf-8').read(); old = json.loads(t[t.index('=') + 1:t.rindex(';')])
    old_day0 = (old['daily'][0], [old['items'][i] for i in old['daily'][0]])
alt = json.load(open(f'{RAW}/altsub.json')) if os.path.exists(f'{RAW}/altsub.json') else {}
trash = json.load(open(f'{RAW}/trash.json')) if os.path.exists(f'{RAW}/trash.json') else []
bonus = json.load(open(f'{RAW}/bonus.json')) if os.path.exists(f'{RAW}/bonus.json') else []
more = json.load(open(f'{RAW}/more.json')) if os.path.exists(f'{RAW}/more.json') else []
DAILY_MIN_YEAR = 2018   # Daily Buzz pulls from the last ~8 years of HS sets
MATHCS = {'Math', 'Computer Science'}
def sub_of(t): return alt.get(t['id']) if alt.get(t.get('id')) in MATHCS else t['s']
rec = json.load(open(f'{RAW}/recent.json')); cla = json.load(open(f'{RAW}/classic.json'))
il = json.load(open(f'{RAW}/illinois_a.json')) + json.load(open(f'{RAW}/illinois_b.json'))
MYTH = {'Seth', 'Susanoo', 'Daedalus', 'centaurs'}; REL = {'Easter', 'funeral'}
SOC = {'Erik Erikson', 'inflation', 'Phillips curve'}; GEO = {'California', 'Oregon', 'Detroit'}
def ilcat(c, a):
    if any(a.startswith(m) for m in MYTH): return 'Mythology', 'Mythology'
    if c == 'Li': return 'Literature', 'Literature'
    if c == 'Sc': return 'Science', 'Science'
    if c == 'Fi': return 'Fine Arts', 'Fine Arts'
    if any(a.startswith(m) for m in REL): return 'Religion', 'Religion'
    if any(a.startswith(m) for m in SOC): return 'Social Science', 'Social Science'
    if any(a.startswith(m) for m in GEO): return 'Geography', 'Geography'
    return 'History', 'Social Studies'
def tidy_ans(a):
    a = re.sub(r'<(?!/?(b|u)>)[^>]+>', '', a)
    return a.strip()
items = []
for t in rec + cla:
    items.append([t['q'], tidy_ans(t['a']), t['c'], sub_of(t), t['d'], t['set'], t['y'], 0])
for s, rnd, c, q, a in il:
    yr = int(s[:4]); full = s.replace(' M ', ' Illinois Masonic ').replace(' Sec', ' Sectionals')
    cat, sub = ilcat(c, a)
    items.append([q, a, cat, sub, 3 if 'State' in s else 2, f'{full} (Rd {rnd})', yr, 1])
# appended after the original pools so existing item ids never move
for t in trash: items.append([t['q'], tidy_ans(t['a']), t['c'], t['s'], t['d'], t['set'], t['y'], 0])
for t in bonus: items.append([t['q'], tidy_ans(t['a']), t['c'], sub_of(t), t['d'], t['set'], t['y'], 2])
for t in more: items.append([t['q'], tidy_ans(t['a']), t['c'], sub_of(t), t['d'], t['set'], t['y'], 0])
# de-dupe by question opening
seen = set(); uniq = []
for it in items:
    k = re.sub(r'\W', '', it[0].lower())[:60]
    if k in seen: continue
    seen.add(k); uniq.append(it)
items = uniq
print('items', len(items))
rng = random.Random(20261219)
def key(it): return 'MathCS' if it[3] in MATHCS else it[2]   # math/CS never fills the Science slot
daily_pool = [i for i, it in enumerate(items) if it[6] >= DAILY_MIN_YEAR and it[7] != 2]
by_cat = {}
for i in daily_pool: by_cat.setdefault(key(items[i]), []).append(i)
for v in by_cat.values(): rng.shuffle(v)
bonus_pool = [i for i, it in enumerate(items) if it[7] == 2]; rng.shuffle(bonus_pool)
used = set()
day0 = None
if old_day0:   # find the frozen day-0 items in the new item list (by text)
    pos = {it[0]: k for k, it in enumerate(items)}
    day0 = [pos[it[0]] for it in old_day0[1]]
    assert day0 == old_day0[0], 'day 0 item ids moved'
    used.update(day0)
# weekday tilt: preferred difficulties (Mon=0)
TILT = {0: [2, 3], 1: [3], 2: [3], 3: [3, 4], 4: [4], 5: [4, 5], 6: [3, 4]}
ROT = ['Religion', 'Mythology', 'Philosophy', 'Social Science', 'MathCS']
# Pop Culture shows up at roughly packet rate (about 1 tossup in 20; only one wild slot a day now)
WILD = ['Literature'] * 5 + ['History'] * 5 + ['Science'] * 5 + ['Fine Arts'] * 2 + ['Geography'] * 2 + ['Current Events'] + ['Religion', 'Mythology'] + ['Pop Culture'] * 11 + ['MathCS'] * 3
epoch = datetime.date(2026, 12, 18)
def take(cat, diffs, subs, want_il, pool=None):
    pool = by_cat.get(cat, []) if pool is None else pool
    best = None
    for i in pool:
        if i in used: continue
        it = items[i]
        if it[3] in subs: continue
        score = (it[4] in diffs) * 2 + (it[7] == want_il)
        if best is None or score > best[0]:
            best = (score, i)
            if score == 3: break
    if best is None: return None
    used.add(best[1]); return best[1]
daily = [day0] if day0 else []
recent_bonus = []
for day in range(len(daily), 420):
    wd = (epoch + datetime.timedelta(days=day)).weekday()
    diffs = TILT[wd]
    cats = ['Literature', 'History', 'Science', 'Fine Arts', ROT[day % len(ROT)], rng.choice(WILD), rng.choice(WILD)]
    il_slot = rng.randrange(5) if day % 3 == 0 else -1
    subs = set(); ids = []
    for k, c in enumerate(cats[:6]):
        i = take(c, diffs, subs, 1 if k == il_slot else 0)
        if i is None: i = take('History', diffs, subs, 0) or take('Literature', diffs, subs, 0)
        if i is None: break
        ids.append(i); subs.add(items[i][3])
    # slot 7: the hidden bonus question (very hard, any category)
    recent = {items[x][2] for x in recent_bonus[-4:]}   # vary the bonus category day to day
    fresh = [x for x in bonus_pool if items[x][2] not in recent]
    b = take(None, [8, 9], subs, 2, fresh) or take(None, [8, 9], subs, 2, bonus_pool) or take(None, [7, 8, 9], set(), 2, bonus_pool)
    if b is not None: recent_bonus.append(b)
    if b is None or len(ids) < 6: break
    ids.append(b)
    rng.shuffle(ids)
    daily.append(ids)
print('daily rounds', len(daily), 'il used', sum(items[i][7] == 1 for d in daily for i in d),
      'pop', sum(items[i][2] == 'Pop Culture' for d in daily for i in d), 'mathcs', sum(items[i][3] in MATHCS for d in daily[1:] for i in d if items[i][7] != 2))
js = 'window.BUZZ_BANK=' + json.dumps({'epoch': epoch.isoformat(), 'items': items, 'daily': daily}, ensure_ascii=False, separators=(',', ':')) + ';'
open(OUT, 'w').write(js)
print('bytes', len(js.encode()))
