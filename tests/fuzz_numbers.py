#!/usr/bin/env python3
"""Random arithmetic, conversions and formatting: the engine must agree with node on every digit.
  tests/fuzz_numbers.py [lines] [seed]"""
import os, sys, random, struct, subprocess, concurrent.futures as cf
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
def num(r):
    k = r.random()
    if k < .3: return repr(r.randint(-1000, 1000))
    if k < .5: return repr(round(r.uniform(-1000, 1000), r.randint(0, 6)))
    if k < .6: return repr(r.randint(-2**53, 2**53))
    if k < .65: return r.choice(['0', '-0', 'NaN', 'Infinity', '-Infinity', '5e-324', '1.7976931348623157e308', '2.2250738585072014e-308', '9007199254740991', '4294967296'])
    if k < .8: return '%.*e' % (r.randint(0, 17), r.uniform(-1, 1) * 10.0 ** r.randint(-30, 30))
    while True:
        x = struct.unpack('<d', struct.pack('<Q', r.getrandbits(64)))[0]
        if x == x and abs(x) != float('inf'): return repr(x)
def line(r):
    a, b = '(%s)' % num(r), '(%s)' % num(r); k = r.random()
    if k < .5: return '%s%s%s' % (a, r.choice('+-*/%'), b)
    if k < .58: return '%s%s%s' % (a, r.choice(['&', '|', '^', '<<', '>>', '>>>']), b)
    if k < .66: return '%s%s%s' % (a, r.choice(['<', '<=', '>', '>=', '==', '!=']), b)
    if k < .72: return 'Math.sqrt(Math.abs%s)' % a
    if k < .78: return 'Math.%s%s' % (r.choice(['floor', 'ceil', 'round', 'trunc', 'fround', 'sign']), a)
    if k < .84: return '%s.toFixed(%d)' % (a, r.randint(0, 20))
    if k < .9: return '%s.toPrecision(%d)' % (a, r.randint(1, 21))
    if k < .94: return '%s.toExponential(%d)' % (a, r.randint(0, 20))
    if k < .97: return "Number('%s')" % a[1:-1]
    return 'BigInt(Math.trunc(%s))*%dn%s%dn' % (a if 'N' not in a and 'I' not in a else '(1)', r.randint(-10**20, 10**20), r.choice('+-/%'), r.randint(1, 10**15))
def part(a):
    seed, n = a; r = random.Random(seed); ls = [line(r) for _ in range(n)]
    src = '\n'.join('console.log(%s);' % l for l in ls).encode()
    x = subprocess.run(['node', '-'], input=src, capture_output=True, timeout=60).stdout.decode().split('\n')
    y = subprocess.run(['build/wsrun', '--time', '60', '--mem', '1000', 'engine.ws'], input=src + b'\0', capture_output=True).stdout.decode().split('\n')
    return [(l, x[i], y[i] if i < len(y) else '(nothing)') for i, l in enumerate(ls) if i >= len(y) or x[i] != y[i]]
n, seed = int(sys.argv[1]) if len(sys.argv) > 1 else 40000, int(sys.argv[2]) if len(sys.argv) > 2 else 1
with cf.ThreadPoolExecutor(max(2, os.cpu_count() // 2)) as ex: bad = [b for p in ex.map(part, [(seed * 1000 + i, 2000) for i in range(max(1, n // 2000))]) for b in p]
for b in bad[:10]: print('MISMATCH %s\n    node:   %s\n    engine: %s' % b)
print('numbers: %d expressions, %d differ from node' % (n, len(bad)))
sys.exit(bool(bad))
