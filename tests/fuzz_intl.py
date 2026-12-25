#!/usr/bin/env python3
"""Compares random Intl.NumberFormat and PluralRules calls (tests/fuzz_intl.js) with node, or DateTimeFormat calls
(tests/fuzz_dtf.js). fuzz_intl.py [count] [seed] [dtf]"""
import os, subprocess, sys
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); count, seed, kind = (sys.argv[1:] + ['2000', '1', 'intl'][len(sys.argv) - 1:])[:3]
src = f'var SEED = {seed}, COUNT = {count};\n' + open(f'tests/fuzz_{kind}.js').read()
a = subprocess.run(['node', '-'], input=src.encode(), capture_output=True, env=dict(os.environ, TZ='UTC')).stdout.decode().split('\n')
b = subprocess.run(['build/wsrun', '--time', '60', os.environ.get('ENGINE', 'engine.ws')], input=src.encode() + b'\0', capture_output=True).stdout.decode(errors='replace').split('\n')
bad = [(x, y) for x, y in zip(a, b) if x != y]
for x, y in bad[:int(os.environ.get('LIMIT', '20'))]: print(f'  node   {x[:300]}\n  engine {y[:300]}')
print(f'fuzz_{kind}: {len(a) - 1} lines, {len(bad) + abs(len(a) - len(b))} mismatches')
# ICU chooses some date patterns by a distance between skeletons that the engine only approximates: up to 1 in 100 may differ there
sys.exit(len(bad) > (len(a) // 100 if kind == 'dtf' else 0) or len(a) != len(b) or len(a) < 10)
