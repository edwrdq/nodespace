#!/usr/bin/env python3
"""Compares which mutated pieces of JavaScript are valid syntax here and in node. fuzz_syntax.py [count] [seed]"""
import os, subprocess, sys
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); count, seed = (sys.argv[1:] + ['6000', '1'][len(sys.argv) - 1:])[:2]
src = f'var SEED = {seed}, COUNT = {count};\n' + open('tests/fuzz_syntax.js').read()
a = subprocess.run(['node', '-'], input=src.encode(), capture_output=True, env=dict(os.environ, TZ='UTC')).stdout.decode().split('\n')
b = subprocess.run(['build/wsrun', '--time', '60', os.environ.get('ENGINE', 'engine.ws')], input=src.encode() + b'\0', capture_output=True).stdout.decode(errors='replace').split('\n')
bad = [(x, y) for x, y in zip(a, b) if x != y]
for x, y in bad[:20]: print(f'  node   {x[:300]}\n  engine {y[:300]}')
print(f'fuzz_syntax: {len(a) - 1} lines, {len(bad) + abs(len(a) - len(b))} mismatches'); sys.exit(bool(bad) or len(a) != len(b) or len(a) < 10)
