#!/usr/bin/env python3
"""Where does a JavaScript program spend its time? tools/hot.py file.js  (needs build/engine.map)
Adds up the runner's per-instruction counts for each function of the engine; with -s first, the time spent in each,
and with -l first, also in each case of its switches (for run, the bytecodes)."""
import sys, subprocess, bisect, collections, os
mode = sys.argv.pop(1) if sys.argv[1][:1] == '-' else ''
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
t = open(R + '/engine/compile.bl').read(); t = t[t.index('OP_CONST'):]
names = [x.strip() for x in t[:t.index('}')].replace('= 1', '').split(',')]
marks = []
for l in open(R + '/build/engine.map'):
    p = l.split()
    if len(p) == 2 and p[0].isdigit(): marks.append((int(p[0]), p[1]))
    elif len(p) > 3 and p[2] == 'case' and mode == '-l': marks.append((int(p[0]), p[1] + ' ' + (names[int(p[3]) - 1] if p[1] == 'run' and int(p[3]) <= len(names) else ' '.join(p[3:]))))
marks.sort(); keys = [m[0] for m in marks]
src = b''.join(open(f, 'rb').read() for f in sys.argv[1:]) + b'\0'
r = subprocess.run([R + '/build/wsrun', '--sample' if mode else '--profile', '--nul', '--time', '25', '--mem', '3000', R + '/engine.ws'], input=src, capture_output=True)
c = collections.Counter(); tot = 0
for l in r.stderr.decode(errors='replace').splitlines():
    p = l.split()
    if len(p) >= 2 and p[0].isdigit() and p[1].isdigit():
        i, n = int(p[0]), int(p[1]); k = bisect.bisect_right(keys, i) - 1
        c[marks[k][1] if k >= 0 else '?'] += n; tot += n
if mode: c['(the runner itself)'] = c.pop(marks[-1][1], 0)     # what is not compiled code counts as the last function
for k, n in c.most_common(30): print('%6.2f%% %12d %s' % (100 * n / max(tot, 1), n, k))
