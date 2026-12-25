#!/usr/bin/env python3
"""Runs the programs in tests/npm, which use real, unmodified npm packages, on the engine and compares with node.
The packages are fetched once with: python3 tests/npm.py --install. Usage: npm.py [names...] [-v]"""
import concurrent.futures as cf, glob, os, shutil, subprocess, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
DIR = 'build/npm'; OUT = DIR + '/out'
if '--install' in sys.argv or not os.path.isdir(DIR + '/node_modules'):
    os.makedirs(DIR, exist_ok=True); shutil.copy('tests/npm/package.json', DIR)
    if os.path.exists('tests/npm/package-lock.json'): shutil.copy('tests/npm/package-lock.json', DIR)
    subprocess.run(['npm', 'install', '--ignore-scripts', '--no-audit', '--no-fund'], cwd=DIR, check=True)
os.makedirs(OUT, exist_ok=True)
names = [a for a in sys.argv[1:] if a[0] != '-'] or sorted(os.path.basename(f) for f in glob.glob('tests/npm/*.*js'))
def one(n):
    b, e = f'{OUT}/{n}.js', f'{OUT}/{n}.expected'
    f = f'tests/npm/{n}' if n.endswith('js') else f'tests/npm/{n}.js'
    r = subprocess.run(['node', '--no-warnings', '--experimental-vm-modules', 'tools/npm_bundle.js', f, b, e], capture_output=True, timeout=60, env=dict(os.environ, TZ='UTC'))   # the engine has no local time zone
    if r.returncode: return n, 0, 'node: ' + r.stderr.decode(errors='replace')[-600:]
    want = open(e, 'rb').read(); t = time.time()
    if '--node' in sys.argv: return n, 0, None if want else 'prints nothing'
    r = subprocess.run(['build/wsrun', '--time', '60', '--mem', '3000', '--nul', 'engine.ws', b], capture_output=True)
    open(f'{OUT}/{n}.actual', 'wb').write(r.stdout + r.stderr); t = time.time() - t
    if r.stdout == want and not r.returncode: return n, t, None
    a, w = (r.stdout + r.stderr).decode(errors='replace').split('\n'), want.decode().split('\n')
    k = next((i for i in range(min(len(a), len(w))) if a[i] != w[i]), min(len(a), len(w)))
    return n, t, f'line {k + 1} of {len(w)}\n    node   {w[k][:300] if k < len(w) else "(end)"}\n    engine {a[k][:300] if k < len(a) else "(end)"}'
bad = 0
with cf.ThreadPoolExecutor(int(os.environ.get('JOBS', '8'))) as ex:
    for n, t, e in ex.map(one, names):
        bad += e is not None
        if e or '-v' in sys.argv: print(f'{"FAIL" if e else "ok  "} {n} {t:.2f}s{": " + e if e else ""}')
print(f'npm: {len(names) - bad} of {len(names)} programs print what node prints')
sys.exit(bad > 0)
