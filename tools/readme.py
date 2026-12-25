#!/usr/bin/env python3
"""Put the newest test262 result and benchmark table (build/bench.md) into README.md."""
import os, re
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
last = [l for l in open('TEST262.md') if re.match(r'\| \d', l)][-1].split('|')
p, t, r = (x.strip() for x in last[2:5]); f = lambda n: format(int(n), ',')
s = open('README.md').read()
s = re.sub(r'passes \*\*\S+ of', 'passes **%s of' % r, s)
s = re.sub(r'suite: \S+ of \S+ tests', 'suite: %s of %s tests' % (f(p), f(t)), s)
if os.path.exists('build/bench.md'):
    b = open('build/bench.md').read().strip()
    s = s.replace('@BENCH@', b); s = re.sub(r'\| program \|.*?\n\n', lambda m: b + '\n\n', s, flags=re.S)
open('README.md', 'w').write(s)
