#!/usr/bin/env python3
"""Compares random JavaScript programs (tests/fuzz_js.js) with node, each in a process of its own. fuzz_js.py [count] [seed] [-k] [ordering|classy|naming|driven]
-k keeps the programs that differ in build/fuzz_js. A program node refuses as a syntax error must be one here too."""
import concurrent.futures as cf, json, os, re, subprocess, sys
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
args = [a for a in sys.argv[1:] if a[0].isdigit()]; only = [a for a in sys.argv[1:] if a.isalpha()]; count, seed = (args + ['400', '1'][len(args):])[:2]; keep = '-k' in sys.argv; limit = 1000 if keep else 10
progs = json.loads(subprocess.run(['node', 'tests/fuzz_js.js', seed, count, *only], capture_output=True, check=True).stdout)
# all programs in one node process, each in a context of its own
RUN = r'''
const vm = require('vm'), progs = JSON.parse(require('fs').readFileSync(0, 'utf8'));
process.on('unhandledRejection', () => {});
(async () => { const res = [];
  for (const p of progs) { const out = []; const c = vm.createContext(Object.defineProperty({}, 'console', { value: { log: (...a) => out.push(a.join(' ')) } }));
    try { vm.runInContext(p, c, { timeout: 3000 }); } catch (e) { out.push(e && e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? 'TIMEOUT' : 'Uncaught ' + (e && e.name)); }
    await new Promise(r => setImmediate(r)); res.push(out.join('\n')); }
  process.stdout.write(JSON.stringify(res)); })();
'''
want = json.loads(subprocess.run(['node', '-e', RUN], input=json.dumps(progs).encode(), capture_output=True, check=True, env=dict(os.environ, TZ='UTC')).stdout)
def run(p):
    r = subprocess.run(['build/wsrun', '--time', '20', '--mem', '2000', os.environ.get('ENGINE', 'engine.ws')], input=p.encode('utf-8', 'surrogatepass') + b'\0', capture_output=True)
    out = re.split(r'^\(in promise\)', r.stdout.decode('utf-8', 'replace'), maxsplit=1, flags=re.M)[0].rstrip('\n');     # reports of unhandled rejections come last
    err = r.stderr.decode('utf-8', 'replace')
    return out, err
bad = timeouts = refused = 0
with cf.ThreadPoolExecutor(int(os.environ.get('JOBS', os.cpu_count()))) as ex:
    for i, (p, w, (o, e)) in enumerate(zip(progs, want, ex.map(run, progs))):
        if 'TIMEOUT' in w: timeouts += 1; continue
        if w.startswith('Uncaught SyntaxError'): refused += 1
        w = re.sub('[\ud800-\udfff]', '\ufffd', w).rstrip('\n')
        lines = [('Uncaught ' + x.split()[1].rstrip(':')) if x.startswith('Uncaught ') else x for x in (o.split('\n') if o else [])]
        if lines == (w.split('\n') if w else []) and not e.strip(): continue
        bad += 1
        if 'wsrun:' in e: os.makedirs('build/crashes', exist_ok=True); open(f'build/crashes/{"".join(only[-1:])}_{seed}_{i}.txt', 'w', errors='replace').write(e + '\n' + p)     # the runner's whole report
        if keep: os.makedirs('build/fuzz_js', exist_ok=True); open(f'build/fuzz_js/{seed}_{i}.js', 'w', errors='replace').write(p)
        if bad <= limit:
            a, b = w.split('\n'), lines; k = next((j for j in range(max(len(a), len(b))) if a[j:j + 1] != b[j:j + 1]), 0)
            print(f'{seed}_{i} line {k}\n  node   {"".join(a[k:k + 1])[:300]}\n  engine {"".join(b[k:k + 1])[:300]} {e[:200]}')
print(f'fuzz_js: {len(progs)} programs, {refused} refused by node, {timeouts} too slow, {bad} mismatches'); sys.exit(bool(bad))
