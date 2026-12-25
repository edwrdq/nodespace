#!/usr/bin/env python3
"""Run test262 on engine.ws.

  tools/test262.py [options] [path prefix or text...]     default: everything
    -j N       parallel tests (default: number of cores)
    -t SEC     time limit for one run (default 10)
    -l         list the failures with their output
    --log      append the result to results/history.txt and PROGRESS-style summary

Every .js file under test262/test except the _FIXTURE helpers counts. Nothing is skipped: a test for a feature
the engine lacks is a failure. A test without mode flags runs twice, sloppy and strict, and passes only if both
runs pass, as test262's INTERPRETING.md asks.

The engine sees one stream: scripts separated by control characters at the start of a line.
  U+0001           the next script
  U+0002 name      source text of a module, stored under its name
  U+0003 name      the same, and it is the module to run
  U+0004 name      a binary module, in hexadecimal
  U+0005           a script as hexadecimal UTF-16 code units, for sources with a NUL character
  U+0006           a setting of the host: cannot block
"""
import os, re, sys, subprocess, threading, time, json, collections, tempfile, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T262 = os.path.join(ROOT, 'test262')
SPEC = re.compile(r'''(?:from|import|import\.\w+)\s*\(?\s*(['"])((?:\.{1,2}/)[^'"\n]+)\1|(['"])(\./[^'"\n]*\.(?:js|json|txt|bin))\3''')

def read(p):
    with open(p, encoding='utf-8', errors='surrogateescape', newline='') as f: return f.read()

def meta(src):
    m = re.search(r'/\*---(.*?)---\*/', src, re.S)
    d = {'flags': [], 'includes': [], 'features': [], 'negative': None}
    if not m: return d
    y = m.group(1).replace('\r\n', '\n').replace('\r', '\n')
    for k in ('flags', 'includes', 'features'):
        q = re.search(r'^%s:\s*\[(.*?)\]' % k, y, re.M | re.S)
        if q: d[k] = [x.strip() for x in q.group(1).split(',') if x.strip()]
        else:
            q = re.search(r'^%s:\s*\n((?:\s+-\s*.*\n?)+)' % k, y, re.M)
            if q: d[k] = [x.strip()[1:].strip() for x in q.group(1).strip().split('\n')]
    q = re.search(r'^negative:\s*\n((?:[ \t]+.*\n?)+)', y, re.M)
    if q:
        n = q.group(1)
        d['negative'] = (re.search(r'phase:\s*(\w+)', n).group(1), re.search(r'type:\s*(\w+)', n).group(1))
    return d

def modules(path, src, seen):
    """Files a module graph may ask for, relative to the test."""
    for m in SPEC.finditer(src):
        p = os.path.normpath(os.path.join(os.path.dirname(path), m.group(2) or m.group(4)))
        if p not in seen and os.path.isfile(p):
            s = read(p); seen[p] = s
            if p.endswith('.js'): modules(p, s, seen)

class Run:
    __slots__ = ('test', 'mode', 'infiles', 'out', 'ok', 'text', 'ms', 'meta')

def main():
    args = sys.argv[1:]
    jobs, limit, listing, log, filters = os.cpu_count() or 4, 10.0, False, False, []
    engine = os.path.join(ROOT, 'engine.ws')
    while args:
        a = args.pop(0)
        if a == '-j': jobs = int(args.pop(0))
        elif a == '-t': limit = float(args.pop(0))
        elif a == '-l': listing = True
        elif a == '--log': log = True
        elif a == '-e': engine = args.pop(0)
        else: filters.append(a)
    tests = []
    for d, _, fs in os.walk(os.path.join(T262, 'test')):
        for f in fs:
            if f.endswith('.js') and '_FIXTURE' not in f:
                p = os.path.join(d, f); r = os.path.relpath(p, os.path.join(T262, 'test'))
                if not filters or any(x in r for x in filters): tests.append((r, p))
    tests.sort()
    tmp = tempfile.mkdtemp(prefix='t262-', dir='/dev/shm' if os.path.isdir('/dev/shm') else None)
    try: run(tests, tmp, jobs, limit, listing, log, engine, bool(filters))
    finally: shutil.rmtree(tmp, ignore_errors=True)

def run(tests, tmp, jobs, limit, listing, log, engine, partial):
    def put(name, text):
        p = os.path.join(tmp, name)
        with open(p, 'w', encoding='utf-8', errors='surrogateescape', newline='') as f: f.write(text)
        return p
    sep, strict = put('sep', '\n\x01'), put('strict', '"use strict";\n')
    block = put('block', '\n\x06cannot block\n\x01')     # the flag CanBlockIsFalse asks for a host like this
    H = lambda n: os.path.join(T262, 'harness', n)
    runs, nmod = [], 0
    for r, p in tests:
        src = read(p); m = meta(src); fl = m['flags']
        pre = []
        if 'raw' not in fl:
            inc = ['assert.js', 'sta.js'] + (['doneprintHandle.js'] if 'async' in fl else []) + m['includes']
            for i in inc: pre += [H(i), sep]
        extra = []
        if 'module' in fl or 'import' in src:
            seen = {p: src} if 'module' in fl else {}
            modules(p, src, seen)
            for q, s in seen.items():
                nmod += 1
                if q == p and 'module' in fl: continue
                rel = os.path.relpath(q, os.path.dirname(p))
                if q.endswith(('.bin', '.png')): extra.append(put('m%d' % nmod, '\n\x04' + rel + '\n' + open(q, 'rb').read().hex()))
                else: extra += [put('m%d' % nmod, '\n\x02' + rel + '\n'), q]
            if extra: extra.append(sep)
        modes = ['module'] if 'module' in fl else ['raw'] if 'raw' in fl else ['strict'] if 'onlyStrict' in fl else ['sloppy'] if 'noStrict' in fl else ['sloppy', 'strict']
        for mode in modes:
            x = Run(); x.test, x.mode, x.meta, x.ok, x.text, x.ms = r, mode, m, False, '', 0
            if mode == 'module':
                nmod += 1
                x.infiles = pre + extra[:-1] + [put('m%d' % nmod, '\n\x03' + os.path.basename(p) + '\n'), p]
                if pre and not extra: x.infiles = pre[:-1] + x.infiles[len(pre):]
            else: x.infiles = pre + extra + ([strict] if mode == 'strict' else []) + [p]
            if '\0' in src and mode != 'module':
                # NUL ends the input, so this source goes in as hexadecimal code units
                nmod += 1
                x.infiles = (pre + extra)[:-1] + [put('m%d' % nmod, '\n\x05' + (('"use strict";\n' if mode == 'strict' else '') + src).encode('utf-16-be', 'surrogatepass').hex())]
            if 'CanBlockIsFalse' in fl: x.infiles = [block] + x.infiles
            runs.append(x)
    t0 = time.time()
    # several servers, so that starting processes is not the bottleneck
    ns = max(1, min(4, jobs // 4))
    def serve(k):
        mine = runs[k::ns]
        pr = subprocess.Popen([os.path.join(ROOT, 'build', 'wsrun'), '--nul', '--time', str(limit), '--mem', '1500', '--batch', str(max(1, jobs // ns)), engine],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        def feed():
            for i, x in enumerate(mine):
                x.out = os.path.join(tmp, 'o%d_%d' % (k, i))
                pr.stdin.write('\t'.join([str(i), x.out] + x.infiles) + '\n')
            pr.stdin.close()
        th = threading.Thread(target=feed, daemon=True); th.start()
        for line in pr.stdout:
            i, st, ms = line.split('\t')[:3]
            x = mine[int(i)]; x.ms = float(ms); judge(x, int(st))
            os.unlink(x.out)
        pr.wait()
    ts = [threading.Thread(target=serve, args=(k,)) for k in range(ns)]
    for t in ts: t.start()
    for t in ts: t.join()
    by = collections.OrderedDict()
    for x in runs: by.setdefault(x.test, []).append(x)
    ok = sum(all(x.ok for x in v) for v in by.values())
    dirs = collections.defaultdict(lambda: [0, 0])
    for t, v in by.items():
        parts = t.split('/')
        for d in {parts[0], '/'.join(parts[:2]) if len(parts) > 2 else parts[0], '/'.join(parts[:3]) if len(parts) > 3 else parts[0]}:
            dirs[d][1] += 1; dirs[d][0] += all(x.ok for x in v)
    os.makedirs(os.path.join(ROOT, 'results'), exist_ok=True)
    name = 'partial' if partial else 'full'
    with open(os.path.join(ROOT, 'results', name + '-failures.txt'), 'w') as f:
        for t, v in by.items():
            for x in v:
                if not x.ok: f.write('%s\t%s\t%s\n' % (t, x.mode, x.text.replace('\n', ' | ')[:300]))
    with open(os.path.join(ROOT, 'results', name + '-dirs.txt'), 'w') as f:
        for d in sorted(dirs): f.write('%6d %6d %6.1f%%  %s\n' % (dirs[d][0], dirs[d][1], 100 * dirs[d][0] / dirs[d][1], d))
    if listing:
        for t, v in by.items():
            for x in v:
                if not x.ok: print('%s [%s] %s' % (t, x.mode, x.text.strip().replace('\n', ' | ')[:240])); break
    for d in sorted(dirs):
        if '/' not in d: print('  %-12s %6d / %-6d %5.1f%%' % (d, dirs[d][0], dirs[d][1], 100 * dirs[d][0] / dirs[d][1]))
    res = 'test262: %d of %d tests pass (%.2f%%), %d runs in %.0f s' % (ok, len(by), 100 * ok / max(1, len(by)), len(runs), time.time() - t0)
    print(res)
    slow = sorted(runs, key=lambda x: -x.ms)
    with open(os.path.join(ROOT, 'results', name + '-slow.txt'), 'w') as f: f.writelines('%8.0f ms  %s [%s]\n' % (x.ms, x.test, x.mode) for x in slow[:400])
    print('run time: %.0f s in total, median %.1f ms, slowest 1%% take %.0f s' % (sum(x.ms for x in runs) / 1000, slow[len(slow) // 2].ms, sum(x.ms for x in slow[:len(slow) // 100 + 1]) / 1000))
    if log and not partial:
        with open(os.path.join(ROOT, 'TEST262.md'), 'a') as f:
            f.write('| %s | %d | %d | %.2f%% |\n' % (time.strftime('%Y-%m-%d %H:%M'), ok, len(by), 100 * ok / len(by)))

def judge(x, st):
    try: t = open(x.out, encoding='utf-8', errors='replace').read()
    except OSError: t = ''
    neg = x.meta['negative']
    m = re.search(r'^Uncaught (.*)', t, re.M)          # unhandled rejections are reported as "(in promise) Uncaught"; hosts do not fail on them
    if st: x.ok = False; x.text = {124: 'TIMEOUT ', 5: 'MEMORY '}.get(st, 'EXIT %d ' % st) + t[-200:]
    elif neg: x.ok = bool(m) and re.match(re.escape(neg[1]) + r'\b', m.group(1)) is not None; x.text = 'expected %s, got: ' % neg[1] + t
    elif m: x.text = t[max(0, m.start() - 100):]
    elif 'async' in x.meta['flags']: x.ok = 'Test262:AsyncTestComplete' in t and 'Test262:AsyncTestFailure' not in t; x.text = 'async: ' + t
    else: x.ok = True
if __name__ == '__main__': main()
