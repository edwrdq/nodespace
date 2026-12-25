#!/usr/bin/env python3
"""Benchmarks: the same programs on node and on engine.ws. Prints a Markdown table.
Times are whole-process wall-clock medians of 5 runs one at a time. wsc is far slower: one run each,
four programs side by side, stopped after 30 seconds. A wrong answer is an error, not a time."""
import os, glob, concurrent.futures as cf, subprocess, statistics, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
W = 'third_party/whitespace-rs/target/release/wsc'
COLS = [('node', ['node'], 5), ('node, no JIT', ['node', '--jitless'], 5), ('nodespace on wsrun', ['build/wsrun', '--time', '60', '--mem', '2000', 'engine.ws'], 5)]
WSC = [W, '-e', 'big', 'engine.ws']
def one(cmd, f, src, want):
    node = cmd[0] == 'node'; t = time.perf_counter()
    try: r = subprocess.run(cmd + [f] if node else cmd, input=b'' if node else src, capture_output=True, timeout=30)
    except subprocess.TimeoutExpired: return None
    t = time.perf_counter() - t
    assert r.returncode == 0 and (want is None or r.stdout == want), (cmd, f, r.stdout[-200:], r.stderr[-200:])
    return t, r.stdout
def show(t): return '> 30 s' if t is None else '%.0f ms' % (t * 1000) if t < 1 else '%.2f s' % t
files = sorted(glob.glob('bench/*.js'), key=lambda f: (f != 'bench/hello.js', f)); srcs = {f: open(f, 'rb').read() + b'\0' for f in files}; table = {}
for f in files:
    want = one(['node'], f, srcs[f], None)[1]; table[f] = [want]
    for name, cmd, n in COLS: table[f].append(statistics.median(one(cmd, f, srcs[f], want)[0] for _ in range(n)))
with cf.ThreadPoolExecutor(4) as ex:
    for f, r in zip(files, ex.map(lambda f: one(WSC, f, srcs[f], table[f][0]), files)): table[f].append(r and r[0])
print('| program | ' + ' | '.join(c[0] for c in COLS) + ' | nodespace on wsc | wsrun / node |\n|---|' + '---:|' * (len(COLS) + 2))
for f in files: print('| %s | %s | %.1fx |' % (os.path.basename(f)[:-3], ' | '.join(map(show, table[f][1:])), table[f][3] / table[f][1]))
