"""Build data/freq.js for Frequency mode.
Counts how many QBReader tossups and bonuses mention each listed answer, as the answer or in a clue
(RAWDIR/clues.json from fetch_clue_counts.py; falls back to answerline counts from RAWDIR/freq/),
drops answers that never appear, and schedules Daily Frequency rounds (today's prompts are kept).
Usage: python3 make_freq.py tools/freq_prompts.txt RAWDIR data/freq.js"""
import json, sys, re, random, unicodedata, datetime, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_clue_counts import pattern, names
CLUES = {}
SRC, RAW, OUT = sys.argv[1:4]
if os.path.exists(f'{RAW}/clues.json'): CLUES = json.load(open(f'{RAW}/clues.json'))
PER_DAY, DAYS, MIN_VALID = 7, 420, 8
def norm(s):
    s = unicodedata.normalize('NFD', s); s = ''.join(c for c in s if unicodedata.category(c) != 'Mn').lower()
    s = s.replace('&', ' and ').replace('’', "'")
    s = re.sub(r"'s\b", 's', s); s = re.sub(r"[^a-z0-9 ]+", ' ', s)
    s = re.sub(r'\b(the|a|an)\b', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()
def core(s, strip):
    s = ' ' + norm(s) + ' '
    for w in strip: s = s.replace(' ' + w + ' ', ' ')
    return re.sub(r'\s+', ' ', s).strip()
prompts = []
cur = None
for line in open(SRC, encoding='utf-8'):
    line = line.strip()
    if not line or line.startswith('# '): continue
    if line.startswith('## '):
        text, cats, strip = [x.strip() for x in (line[3:].split('|') + ['', ''])[:3]]
        # multi-word strip phrases: keep "kingdom of" style pairs together
        toks = strip.split(); phrases = []
        i = 0
        while i < len(toks):
            if i + 1 < len(toks) and toks[i + 1] in ('of', 'to'): phrases.append(norm(toks[i] + ' ' + toks[i + 1])); i += 2
            elif toks[i] in ('of', 'to') and phrases: phrases[-1] += ' ' + toks[i]; i += 1
            else: phrases.append(norm(toks[i])); i += 1
        phrases.sort(key=len, reverse=True)
        cur = {'text': text, 'cats': [c.strip() for c in cats.split(',') if c.strip()], 'strip': [p for p in phrases if p], 'answers': []}
        prompts.append(cur); continue
    for a in line.split(';'):
        al = [x.strip() for x in a.split('/') if x.strip()]
        if al: cur['answers'].append(al)
freq = {}
def load(cat):
    if cat not in freq: freq[cat] = json.load(open(f'{RAW}/freq/{cat}.json', encoding='utf-8'))
    return freq[cat]
out, dropped, groups, nambig = [], [], [], []
AMBIG = {
 'book of the Bible': {'Samuel', 'John', 'James', 'Peter', 'Mark', 'Job', 'Acts', 'Numbers', 'Judges', 'Kings', 'Ruth', 'Lamentations', 'Revelation'},
 'Toni Morrison': {'Love', 'Home', 'Paradise', 'The Road', 'Jazz', 'Sula', 'A Mercy', 'Sanctuary'},
 'Pixar': {'Up', 'Cars', 'Soul', 'Brave', 'Coco', 'Luca', 'Onward', 'Elemental', 'Inside Out'},
 'musical': {'Gypsy', 'Six', 'Company', 'Hair', 'Chicago', 'Cats', 'Rent', 'Annie', 'Oklahoma!', 'Follies', 'Wicked', 'Hamilton', 'Grease'},
 'Mesopotamian': {'Anu', 'Sin', 'El', 'Ea'}, 'Egyptian god': {'Set', 'Ra', 'Nut', 'Geb', 'Shu', 'Ptah', 'Min'},
 'subatomic': {'J', 'Muon', 'Tau'}, 'unit of measurement': {'Pascal', 'Second', 'Bar', 'Mole', 'Newton', 'Maxwell', 'Kelvin', 'Gauss', 'Fermi', 'Stokes', 'Coulomb', 'Ampere', 'Atmosphere', 'Henry', 'Tesla', 'Watt', 'Joule', 'Ohm', 'Volt', 'Curie', 'Debye', 'Foot', 'Pound', 'Mile', 'Bushel', 'Gram', 'Meter', 'Liter', 'Hour', 'Day', 'Year', 'Light-year', 'Candela'},
 'computer scientist': {'C', 'Go', 'BASIC', 'Python', 'Java', 'Rust', 'Swift', 'Ruby', 'Lisp', 'Pascal', 'Ada', 'R'},
 'mathematical constant': {'E', 'Pi', 'Imaginary unit', 'Sine', 'Cosine', 'Logarithm', 'Golden ratio'},
 'Louvre': {'Dance', 'Flag', 'The Dance', 'Water Lilies', 'Hope II'}, 'Baroque or Classical': {'Spring', 'Requiem', 'Messiah', 'Jephtha', 'Winter', 'Summer', 'Autumn'},
 '20th-century classical': {'In C', 'Lulu', 'Jazz', 'Gruppen', 'Arcana', 'Amériques', 'Ameriques', 'Atmosphères', 'Atmospheres'},
 'Best Picture': {'The Artist', 'Wings', 'Chicago', 'Moonlight', 'Amadeus', 'Gandhi', 'Platoon', 'Crash', 'Rocky', 'Patton', 'Marty', 'Gigi', 'Oliver!', 'Rebecca', 'Hamlet', 'Gladiator', 'Titanic', 'Braveheart', 'Spotlight', 'Parasite', 'Argo', 'Unforgiven', 'Tom Jones', 'Ben-Hur', 'Cimarron', 'Cavalcade', 'Oppenheimer', 'Anora', 'Nomadland', 'Green Book', 'Birdman', 'CODA', 'Casablanca', 'Gone with the Wind', 'Mutiny on the Bounty', 'Driving Miss Daisy'},
 'famous movie': {'8 1/2', 'Moonlight', 'Psycho', 'Vertigo', 'Jaws', 'Alien', 'Rocky', 'Titanic', 'Parasite', 'Anora', 'Metropolis', 'Breathless', 'Persona', 'Up'},
 'Taylor Swift': {'Red', 'Power', '4', 'Lemonade', 'Renaissance', 'Yeezus', 'Graduation', 'Formation', 'Halo', 'Lover', 'Folklore', 'Evermore', 'Midnights', 'Reputation', 'Fearless', '1989', 'Speak Now', 'Stronger', 'Heartless', 'Gold Digger', 'Runaway', 'Crazy in Love', 'Single Ladies', 'Shake It Off', 'Blank Space', 'Love Story', 'Cowboy Carter', 'Donda', 'Ye', 'Jesus Is King', 'The Life of Pablo', 'Dangerously in Love', 'B\'Day', 'I Am... Sasha Fierce', 'Beyonce', 'Anti-Hero', 'Cruel Summer', 'We Are Never Ever Getting Back Together', 'All Too Well', 'Cardigan', 'Style', 'Bad Blood'},
 'famous ship': {'Victory', 'Merrimack', 'Constitution', 'Liberty', 'Terror', 'Maine', 'Missouri', 'Alabama', 'Endeavour', 'Beagle', 'Bounty', 'Erebus', 'Monitor', 'Arizona', 'Bismarck', 'Yamato', 'Discovery', 'Endurance', 'Argo', 'Golden Hind', 'Mayflower', 'Santa Maria', 'Victoria', 'Amistad', 'Potemkin', 'Lusitania', 'Titanic', 'Mary Rose', 'Vasa', 'Enterprise', 'Hornet', 'Nautilus', 'Pequod', 'Kon-Tiki', 'Cutty Sark', 'Fram', 'Essex', 'Clermont', 'Dreadnought', 'Rainbow Warrior', 'Edmund Fitzgerald', 'Andrea Doria', 'Indianapolis', 'Lexington', 'Yorktown', 'Hood', 'Prince of Wales', 'Repulse', 'Great Eastern', 'Turtle', 'Hunley', 'Pueblo', 'Liberty', 'Wilhelm Gustloff', 'Exxon Valdez', 'Amoco Cadiz', 'Beagle'},
 'Greek tragedy or comedy': {'Peace', 'Helen', 'Birds', 'The Birds', 'Frogs', 'The Frogs', 'Wasps', 'The Wasps', 'Clouds', 'The Clouds', 'Knights', 'The Knights', 'Wealth', 'Ion', 'Electra', 'Medea', 'Orestes', 'Ajax', 'The Persians', 'The Suppliants', 'Alcestis', 'Hecuba', 'Andromache', 'Antigone', 'Philoctetes', 'Cyclops', 'Rhesus'},
 'Dostoevsky': {'Childhood', 'Youth', 'The Idiot', 'Demons', 'The Gambler', 'The Double', 'Resurrection', 'The Cossacks', 'Poor Folk', 'The Raid'},
 'British writer of the 20th': {'Money', 'Atonement', 'Saturday', 'Possession', 'Rebecca', 'Loving', 'Party Going', 'Nostromo', 'Howards End'},
 'Shakespeare character': {'Hero', 'Edgar', 'Hamlet', 'Puck', 'Bottom', 'Ariel', 'Duncan', 'Banquo', 'Portia', 'Viola', 'Paris', 'Julia', 'Juliet', 'Edmund', 'Kent', 'Cordelia'},
 'TV drama': {'Lost', 'House', 'Dallas', 'Succession', 'Friends', 'ER', 'Scandal', 'Homeland', 'Yellowstone', 'Euphoria', 'Severance', 'Westworld', 'Fringe', 'Heroes', 'Dexter', '24', 'The Wire', 'Mad Men'},
 'Cold War': {'START', 'SALT', 'Sputnik', 'Domino theory', 'Glasnost', 'Perestroika', 'Detente', 'Containment'},
 'toy, board game': {'Go', 'Risk', 'Life', 'Clue', 'Sorry!', 'Trouble', 'Operation', 'Monopoly', 'Chess', 'Checkers', 'Hula hoop', 'Bridge', 'Poker', 'Hearts', 'Spades', 'Uno', 'Rummy', 'Solitaire', 'Yo-yo', 'Slinky', 'Jacks', 'Marbles', 'Kite', 'Mahjong', 'Backgammon', 'Mancala', 'Scrabble', 'Twister', 'Battleship', 'Candy Land', 'Stratego', 'Diplomacy', 'Catan'},
 'Melville': {'Pierre', 'Typee', 'Omoo', 'Mardi', 'Redburn', 'Clarel', 'The Confidence-Man'},
 'Shakespeare sonnet': {'London', 'Michael', 'Darkness', 'The Tyger', 'Mutability', 'Ozymandias', 'Lamia', 'Endymion', 'To Autumn', 'Holy Sonnets'},
 'treaty': {'Rome', 'London', 'Paris', 'Versailles', 'Utrecht', 'Ghent', 'Tordesillas', 'Westphalia', 'Nanking', 'Brest-Litovsk', 'Lausanne', 'Trianon', 'Sevres', 'Nerchinsk', 'Verdun', 'Amiens', 'Vienna', 'Berlin', 'Madrid', 'Kanagawa', 'Shimonoseki', 'Portsmouth', 'Waitangi', 'Guadalupe Hidalgo', 'Adams-Onis', 'Fort Laramie', 'Greenville', 'Ryswick', 'Aix-la-Chapelle', 'Rastatt', 'Nijmegen', 'Pressburg', 'Tilsit', 'Campo Formio', 'Luneville', 'Frankfurt', 'Karlowitz', 'Passarowitz', 'Kuchuk Kainarji', 'Jassy', 'Bucharest', 'San Stefano', 'Lisbon', 'Maastricht', 'Ghent'},
 'battle (any era)': {'Orleans', 'Constantinople', 'Vienna', 'Berlin', 'Stalingrad', 'Leningrad', 'Moscow', 'Britain', 'France', 'Troy', 'Carthage', 'Jerusalem', 'Rome', 'Baghdad', 'Midway', 'Okinawa', 'Verdun', 'Paris'},
 'battle of World War II': {'Berlin', 'Britain', 'Stalingrad', 'Moscow', 'Leningrad', 'France', 'Midway', 'Okinawa', 'Crete', 'Singapore', 'Manila', 'Warsaw', 'Kiev', 'Dunkirk'},
 'Arthurian': {'Mark', 'Arthur', 'Kay', 'Gareth', 'Elaine', 'Pellinore', 'Percival'},
 'Romanov': {'Elizabeth', 'Anna', 'Catherine', 'Paul', 'Peter', 'Nicholas', 'Alexander', 'Michael', 'Alexis', 'Sophia'},
 'Chinese dynasty': {'Song', 'Ming', 'Han', 'Tang', 'Qin', 'Jin', 'Yuan', 'Shang', 'Zhou', 'Sui', 'Qing', 'Xia', 'Liang', 'Wei', 'Wu', 'Chen'},
 'Joyce': {'The Dead', 'Araby', 'Eveline', 'Orlando', 'The Waves', 'Ulysses', 'Dubliners', 'Exiles', 'Chamber Music', 'Flush', 'Night and Day', 'Jacob\'s Room', 'The Years', 'Between the Acts', 'The Voyage Out', 'Cats', 'Four Quartets', 'The Hollow Men', 'The Rock'},
 'Kafka or Albert Camus': {'The Fall', 'The Trial', 'The Castle', 'The Plague', 'The Stranger', 'The Rebel', 'The Just Assassins', 'Amerika', 'The Burrow', 'The Judgment', 'The Hunger Artist', 'A Hunger Artist', 'The Guest', 'The First Man', 'Caligula'},
 'Native American': {'Creek', 'Crow', 'Fox', 'Blackfoot', 'Mohawk', 'Huron'},
 'currency': {'Won', 'Real', 'Rand', 'Dollar', 'Pound', 'Mark', 'Crown', 'Lira', 'Franc', 'Peso', 'Yen', 'Euro', 'Ruble', 'Rupee', 'Dinar', 'Florin', 'Ducat', 'Shilling', 'Penny', 'Taler', 'Thaler', 'Escudo'},
 'bone of the human body': {'Radius', 'Axis', 'Atlas', 'Hammer', 'Anvil', 'Stirrup', 'Rib', 'Pelvis', 'Temporal', 'Frontal', 'Nasal', 'Palatine'},
 'constellation': {'Cancer', 'Leo', 'Aries', 'Virgo', 'Libra', 'Lyra', 'Crux', 'Ara', 'Hydra', 'Phoenix', 'Pegasus', 'Perseus', 'Orion', 'Hercules', 'Andromeda', 'Cassiopeia', 'Cepheus', 'Gemini', 'Taurus', 'Scorpius', 'Sagittarius', 'Pisces', 'Aquarius', 'Cetus', 'Draco', 'Columba', 'Lupus', 'Norma', 'Indus', 'Corvus', 'Aquila', 'Cygnus', 'Centaurus', 'Auriga', 'Eridanus', 'Phoenix', 'Mensa', 'Pavo'},
 'Hebrew Bible': {'Job', 'Mark', 'Ruth', 'Esther', 'Abel', 'Adam', 'Eve'},
 'book by Plato or Aristotle': {'Laws', 'Republic', 'Metaphysics', 'Physics', 'Politics', 'Rhetoric', 'Poetics', 'Ethics', 'Topics', 'Categories', 'Symposium', 'Apology', 'Statesman', 'Sophist', 'On the Soul', 'Prior Analytics', 'Posterior Analytics', 'Meteorology'},
 'branch of philosophy': {'Ethics', 'Logic', 'Metaphysics', 'Aesthetics', 'Epistemology'},
 'sculptor or a famous sculpture': {'David (Michelangelo)', 'Fountain', 'The Thinker', 'The Kiss', 'Pieta', 'Moses', 'Bird in Space', 'Spiral Jetty', 'Cloud Gate', 'Maman'},
 'U.S. city': {'Chicago', 'Phoenix', 'Mobile', 'Buffalo', 'Columbus', 'Lowell', 'Reading', 'Independence', 'Concord', 'Lincoln', 'Jackson', 'Madison', 'Austin', 'Houston', 'Dallas', 'Denver', 'Portland', 'Orlando', 'Charlotte', 'Memphis', 'Nashville', 'Savannah', 'Hartford', 'Providence'},
 'Olympic host city': {'Rome', 'London', 'Paris', 'Athens', 'Berlin', 'Moscow', 'Tokyo', 'Beijing', 'Mexico City', 'St. Louis', 'Stockholm', 'Antwerp', 'Amsterdam', 'Helsinki', 'Melbourne', 'Munich', 'Montreal', 'Seoul', 'Barcelona', 'Atlanta', 'Sydney', 'Rio de Janeiro', 'Los Angeles'},
 'European capital': {'Rome', 'London', 'Paris', 'Athens', 'Berlin', 'Moscow', 'Vienna'},
 'world religion, sect': {'Islam', 'Christianity', 'Judaism', 'Buddhism'},
 'language or language family': {'English', 'French', 'German', 'Russian', 'Spanish', 'Italian', 'Chinese', 'Japanese', 'Latin', 'Greek', 'Arabic', 'Hebrew', 'Persian', 'Portuguese', 'Dutch', 'Polish', 'Turkish', 'Korean', 'Hindi', 'Irish', 'Welsh'},
 'British monarch': {'John', 'Anne', 'Victoria', 'Stephen', 'Matilda', 'Mary I', 'Elizabeth I', 'Edward I', 'Henry I'},
 'French king or ruler': {'Napoleon', 'Clovis', 'Charlemagne', 'Pepin the Short'},
 'a river': {'Don', 'Ohio', 'Mississippi', 'Missouri', 'Platte', 'Snake', 'Red', 'Thames', 'Niger', 'Congo', 'Amazon', 'Orange', 'Jordan', 'Indus', 'Ganges', 'Volga', 'Elbe', 'Rhine', 'Rhone', 'Seine', 'Loire', 'Po', 'Tiber', 'Ural', 'Ob', 'Lena', 'Amur', 'Yellow', 'Charles', 'James', 'Hudson', 'Columbia', 'Colorado', 'Rio Grande', 'Delaware', 'Potomac', 'Tennessee', 'Arkansas', 'Yukon', 'Mackenzie', 'Nile'},
 'planet, dwarf planet': {'Earth', 'Moon', 'Mercury', 'Mars', 'Venus', 'Titan', 'Io', 'Europa', 'Callisto', 'Ganymede', 'Triton', 'Charon', 'Phoebe', 'Rhea', 'Tethys', 'Dione', 'Mimas', 'Pan', 'Hyperion', 'Iapetus', 'Puck', 'Ariel', 'Oberon', 'Miranda', 'Umbriel', 'Titania', 'Nereid', 'Proteus', 'Ceres', 'Pluto', 'Eris', 'Sedna', 'Makemake', 'Haumea', 'Neptune', 'Uranus', 'Saturn', 'Jupiter'},
 'Greek or Trojan hero of the Trojan War': {'Paris', 'Ajax'},
 'U.S. constitutional amendment': {'First Amendment', 'Second Amendment'},
 'computer scientist, programming': {'C', 'Go', 'BASIC'},
 'Islamic figure': {'Ali', 'Muhammad'},
 'artwork in the Louvre': {'Dance', 'Flag'},
 'Taylor': {'Red', 'Power', '4'},
}
GROUP = {'Literature': 'Lit', 'History': 'Hist', 'Science': 'Sci', 'Fine Arts': 'FA', 'Religion': 'RMPSS', 'Mythology': 'RMPSS',
         'Philosophy': 'RMPSS', 'Social Science': 'RMPSS', 'Geography': 'Geo', 'Current Events': 'Geo', 'Pop Culture': 'Pop'}
def group(p):   # the Daily Buzz slot a prompt fills, from its first listed category
    if p['cats'][:2] == ['Science', 'Other Academic'] and 'Greek letter' not in p['text']: return 'MathCS'
    return GROUP.get(p['cats'][0], 'Sci')
for p in prompts:
    amap = {}
    for k, al in enumerate(p['answers']):
        for a in al:
            c = core(a, p['strip'])
            if c and c not in amap: amap[c] = k
    counts = [0] * len(p['answers'])
    for cat in p['cats']:
        for ans, n in load(cat):
            e = norm(ans)
            parts = {e} | {x.strip() for x in re.split(r'\bor\b|\band\b(?= [a-z]+ (?:empire|kingdom))', e) if x.strip()}
            hit = None
            for part in parts:
                c = core(part, p['strip'])
                if c in amap: hit = amap[c]; break
            if hit is not None: counts[hit] += n
    amb = next((v for t, v in AMBIG.items() if t in p['text']), set())
    for k, al in enumerate(p['answers']):
        if al[0] in amb:   # an everyday word: a text search would count unrelated mentions, so keep the answerline count
            if counts[k] == 0 and CLUES.get(','.join(p['cats']) + '|' + '|'.join(pattern(n) for n in names(al))): counts[k] = 2; nambig.append(al[0])
            continue
        key = ','.join(p['cats']) + '|' + '|'.join(pattern(n) for n in names(al))
        if CLUES.get(key) is not None: counts[k] = max(counts[k], CLUES[key])
    ans = []
    seen = set()
    for k, al in enumerate(p['answers']):
        if counts[k] <= 0 or al[0] in seen: continue
        seen.add(al[0])
        aliases = sorted({core(a, p['strip']) for a in al} | {norm(a) for a in al})
        ans.append([al[0], counts[k], aliases])
    ans.sort(key=lambda x: -x[1])
    if len(ans) < MIN_VALID: dropped.append(p['text']); continue
    out.append([p['text'], p['strip'], ans]); groups.append(group(p))
    print(f"{len(ans):3d}/{len(p['answers']):3d}  top {ans[0][0]} {ans[0][1]}  rare {ans[-1][0]} {ans[-1][1]}  | {p['text']}")
print('ambiguous with no answerline (set to 2):', nambig)
print('prompts', len(out), 'dropped', dropped)
rng = random.Random(20261219)
# Same shape as a Daily Buzz: Literature, History, Science, Fine Arts, a rotating Religion/Myth/Phil/SocSci or Math/CS slot,
# one wild slot weighted like the Daily Buzz wild card (pop culture most often), and a 7th "any category" slot
# standing in for the hidden bonus. Each category has its own shuffled deck so repeats are spread out.
WILD = {'Lit': 5, 'Hist': 5, 'Sci': 5, 'FA': 2, 'Geo': 3, 'RMPSS': 2, 'Pop': 11, 'MathCS': 3}
ANY = {'Lit': 4, 'Hist': 4, 'Sci': 4, 'FA': 4, 'RMPSS': 3, 'Geo': 1, 'Pop': 1, 'MathCS': 1}
decks = {}
def draw(g, day):
    pool = [i for i, x in enumerate(groups) if x == g]
    for _ in range(2):
        d = decks.setdefault(g, [])
        if not d: d.extend(pool); rng.shuffle(d)
        for j in range(len(d) - 1, -1, -1):
            if d[j] not in day: return d.pop(j)
        d.clear()
    return None
def pick(w):
    r = rng.random() * sum(w.values())
    for g, x in w.items():
        r -= x
        if r < 0: return g
    return g
daily = []
old_day0 = []
if os.path.exists(OUT):   # keep today's prompts (by text) so a round in progress still lines up
    t = open(OUT, encoding='utf-8').read(); old = json.loads(t[t.index('=') + 1:t.rindex(';')])
    pos = {q[0]: k for k, q in enumerate(out)}
    old_day0 = [pos[old['prompts'][i][0]] for i in old['daily'][0] if old['prompts'][i][0] in pos]
for d in range(DAYS):
    if d == 0: daily.append(list(old_day0)[:PER_DAY]); continue
    slots = ['Lit', 'Hist', 'Sci', 'FA', 'MathCS' if d % 5 == 4 else 'RMPSS', pick(WILD), pick(ANY)]
    day = []
    for g in slots:
        x = draw(g, day)
        if x is None: x = draw('Sci', day)
        day.append(x)
    rng.shuffle(day)
    daily.append(day)
# One in a Buzzilion: from tomorrow, each Daily Frequency hides one secret answer in one of its prompts.
# It's a genuinely rare answer (one of the 4 least-mentioned on that prompt's list); naming it pays a bonus.
bonus = [None]
for d in range(1, DAYS):
    slot = rng.randrange(PER_DAY); P = out[daily[d][slot]][2]
    k = len(P) - 1 - rng.randrange(min(4, len(P)))
    bonus.append([slot, P[k][0]])
from collections import Counter
mix = Counter(groups[x] for day in daily[1:] for x in day); tot = sum(mix.values())
print('group sizes', dict(Counter(groups)))
print('daily mix', {g: f'{100 * n / tot:.1f}%' for g, n in mix.most_common()},
      'pop days', f"{100 * sum(any(groups[x] == 'Pop' for x in day) for day in daily[1:]) / (DAYS - 1):.0f}%")
js = 'window.BUZZ_FREQ=' + json.dumps({'epoch': '2026-12-18', 'prompts': out, 'daily': daily, 'bonus': bonus}, ensure_ascii=False, separators=(',', ':')) + ';'
open(OUT, 'w', encoding='utf-8').write(js); print('bytes', len(js.encode()))
