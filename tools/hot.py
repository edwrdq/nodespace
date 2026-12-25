#!/usr/bin/env python3
"""Where does a JavaScript program spend its time? tools/hot.py file.js  (needs build/engine.map)
Adds up the runner's per-instruction counts for each function of the engine."""
import sys, subprocess, bisect, collections, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
marks = []
for l in open(R + '/build/engine.map'):
    p = l.split()
    if len(p) >= 2 and p[0].isdigit(): marks.append((int(p[0]), p[1]))
marks.sort(); keys = [m[0] for m in marks]
src = b''.join(open(f, 'rb').read() for f in sys.argv[1:]) + b'\0'
r = subprocess.run([R + '/build/wsrun', '--profile', '--nul', '--time', '25', '--mem', '3000', R + '/engine.ws'], input=src, capture_output=True)
c = collections.Counter(); tot = 0
for l in r.stderr.decode(errors='replace').splitlines():
    p = l.split()
    if len(p) >= 2 and p[0].isdigit() and p[1].isdigit():
        i, n = int(p[0]), int(p[1]); k = bisect.bisect_right(keys, i) - 1
        c[marks[k][1] if k >= 0 else '?'] += n; tot += n
for k, n in c.most_common(30): print('%6.2f%% %12d %s' % (100 * n / max(tot, 1), n, k))
