#!/usr/bin/env python3
"""Random calls of the built-in functions (fuzz_api.js) in node and in the engine. Usage: fuzz_api.py [COUNT [SEED [PARTS]]] [-v] [Temporal|Intl]
Only functions that both have are called: the engine follows test262, which already covers proposals that node lacks."""
import os, sys, json, subprocess, concurrent.futures as cf
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
kind = ''.join(a for a in sys.argv[1:] if a in ('Temporal', 'Intl')); args = [a for a in sys.argv[1:] if a.isdigit()]; verbose = '-v' in sys.argv
count, seed, parts = (int(a) for a in args + ['8000', '1', '4'][len(args):])
src = 'globalThis.KIND = "%s";' % kind + open('tests/fuzz_api.js').read(); env = dict(os.environ, TZ='UTC')
def node(s): return subprocess.run(['node', '-'], input=s.encode(), capture_output=True, timeout=120, env=env)
def engine(s): return subprocess.run(['build/wsrun', '--time', '100', '--mem', '1500', 'engine.ws'], input=s.encode() + b'\0', capture_output=True)
def lines(r): return r.stdout.decode(errors='replace').split('\n')[:-1]
ask = 'let COUNT = 0, SEED = 1; globalThis.ONLY = 1;' + src
have = set(lines(engine(ask))); names = [n for n in lines(node(ask)) if n in have]
def one(k):
    s = 'let COUNT = %d, SEED = %d; globalThis.LIST = %s;' % (count // parts, seed + k, json.dumps(names)) + src
    a, b = node(s), engine(s)
    if a.returncode: print('node:', a.stderr.decode()[-600:])
    if b.returncode or b.stderr: print('engine:', b.stderr.decode()[-300:])
    return lines(a), lines(b)
total = bad = 0
with cf.ThreadPoolExecutor(parts) as ex:
    for a, b in ex.map(one, range(parts)):
        total += len(a); b += [''] * (len(a) - len(b))
        for x, y in zip(a, b):
            if x != y:
                bad += 1
                if verbose or bad <= 5: print('  node  ', x[:3000 if verbose else 300]); print('  engine', y[:3000 if verbose else 300])
print('fuzz_api%s: %d calls of %d functions, %d mismatches' % (kind and ' ' + kind, total, len(names), bad))
sys.exit(bad > 0)
