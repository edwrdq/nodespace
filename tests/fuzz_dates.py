#!/usr/bin/env python3
"""Compare Date.parse on random strings with node: fuzz_dates.py [count] [seed]"""
import json, os, random, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
n, seed = int(sys.argv[1]) if len(sys.argv) > 1 else 6000, int(sys.argv[2]) if len(sys.argv) > 2 else 1
R = random.Random(seed)
MON = 'Jan Feb March April may JUN July Aug Sept oct November Dec'.split()
def num():
    return R.choice([str(R.randint(0, 12)), '%02d' % R.randint(0, 31), str(R.randint(0, 70)), str(R.randint(1900, 2100)), str(R.randint(0, 999)), str(R.randint(0, 99999))])
def two(hi): return ('%02d' if R.random() < .8 else '%d') % R.randint(0, hi)
def time(): return two(25) + ':' + two(61) + R.choice(['', ':' + two(61), ':' + two(59) + '.' + str(R.randint(0, 99999)), ':' + two(59)]) + R.choice(['', '', ' am', ' PM', 'pm'])
def zone(): return R.choice(['', '', 'Z', ' Z', ' GMT', ' UTC', ' EST', ' PDT', ' cst', ' MDT', 'GMT+0100', ' GMT-5', '+02:00', '-0730', ' +05:30', ' GMT+01:00', '+7', '+', '-123', ' (x y)', ' (a (b) c)'])
def one():
    k = R.randrange(8)
    if k == 0: return '%s-%s-%s' % (R.choice(['%04d' % R.randint(0, 9999), '+%06d' % R.randint(0, 270000), '-%06d' % R.randint(0, 270000)]), two(13), two(28)) + R.choice(['', 'T' + time() + zone(), ' ' + time() + zone(), 'T'])
    if k == 1: return R.choice(['Tue ', 'Friday, ', '', 'x ', 'at ']) + R.choice(MON) + R.choice([' ', '-', '. ']) + num() + R.choice([', ', ' ', '-']) + num() + ' ' + time() + zone()
    if k == 2: return num() + R.choice([' ', '-', '']) + R.choice(MON) + R.choice([' ', '-', '']) + num() + R.choice(['', ' ' + time() + zone()])
    if k == 3: s = R.choice('/-. '); return num() + s + num() + s + num() + R.choice(['', ' ' + time() + zone()])
    if k == 4: return R.choice(MON) + ' ' + num() + R.choice(['', zone()])
    if k == 5: return num() + R.choice(['', '/' + num(), '-' + num(), ' ' + time()]) + zone()
    if k == 6: return time() + ' ' + num() + ' ' + R.choice(MON) + ' ' + num() + zone()
    return ''.join(R.choice([num(), R.choice(MON), time(), zone(), ' ', '-', '/', ':', ',', '(', ')', 'T', 'foo', '.']) for _ in range(R.randint(1, 6)))
# the engine rejects days that do not exist in the standard format, as the standard says; V8 moves on to the next month
prog = 'var L = %s;\nconsole.log(L.map(s => String(Date.parse(s))).join("\\n"));\n' % json.dumps([one() for _ in range(n)])
L = json.loads(prog[8:prog.index(';\nconsole')])
a = subprocess.run(['node', '-'], input=prog, capture_output=True, text=True, env=dict(os.environ, TZ='UTC')).stdout.split('\n')
b = subprocess.run([ROOT + '/build/wsrun', '--nul', '--time', '60', ROOT + '/engine.ws'], input=prog + '\0', capture_output=True, text=True).stdout.split('\n')
bad = [(s, x, y) for s, x, y in zip(L, a, b) if x != y] if len(a) == len(b) else [('', len(a), len(b))]
for s, x, y in bad[:25]: print('%r  node %s  engine %s' % (s, x, y))
print('dates: %d strings, %d mismatches' % (n, len(bad)))
sys.exit(bool(bad))
