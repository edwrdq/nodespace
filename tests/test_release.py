#!/usr/bin/env python3
"""Tests of a finished program (tests/test_release.py PATH/TO/nodespace [--slow]) on any system: --slow gives programs more time.

The programs of tests/js must print what node prints; node 26 must be installed."""
import concurrent.futures as cf, glob, os, shutil, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXE = os.path.abspath(sys.argv[1])
SLOW = '--slow' in sys.argv
LIMIT = '240' if SLOW else '60'
ENV = dict(os.environ, TZ='UTC')
fails = 0
def check(name, ok, info=''):
    global fails
    fails += not ok
    print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else ': ' + repr(info)[:1500]), flush=True)
def run(*args, inp=b'', exe=EXE, **kw):
    p = subprocess.run([exe, *args], input=inp, capture_output=True, timeout=300, **kw)
    return p.returncode, p.stdout, p.stderr
def node(f):
    stored = f[:-3] + '.txt'
    return open(stored, 'rb').read() if os.path.exists(stored) else subprocess.run(['node', f], capture_output=True, env=ENV, cwd=ROOT).stdout
def same(f, want):
    code, out, err = run('--time', LIMIT, '--mem', '1000', f, cwd=ROOT)
    a, b = want.split(b'\n'), out.split(b'\n')
    k = next((i for i in range(min(len(a), len(b))) if a[i] != b[i]), min(len(a), len(b)))
    return code == 0 and out == want, (code, err, 'line %d' % (k + 1), a[k:k + 1], b[k:k + 1])

r = run('--version'); check('version ' + r[1].decode().strip(), r[0] == 0 and r[1].startswith(b'nodespace '), r)
r = run(inp='console.log("h\u00e9llo \U0001f600", 1 + 1)'.encode()); check('program from standard input', r[:2] == (0, 'h\u00e9llo \U0001f600 2\n'.encode()), r)
with tempfile.TemporaryDirectory() as d:
    f = os.path.join(d, 'a b \u00e9\u4e16.js')
    open(f, 'wb').write(b'console.log("file");\r\nconsole.log(`x\r\ny`.length)\r\n')
    r = run(f); check('name with spaces and other letters, CRLF', r[:2] == (0, b'file\n3\n'), r)
    r = run(os.path.join(d, 'none.js')); check('missing file', r[0] == 3 and b'cannot open' in r[2], r)
    if os.name != 'nt':
        os.symlink(EXE, d + '/link'); r = run('--version', exe=d + '/link'); r2 = run(inp=b'console.log(3)', exe=d + '/link')
        check('through a link', r2[:2] == (0, b'3\n'), r2)
r = run('--time', '1', inp=b'console.log("a"); for (;;);'); check('time limit', r[0] == 124 and r[1] == b'a\n', r)
r = run('--mem', '200', '--time', LIMIT, inp=b'let a = []; for (;;) a.push([1, 2, 3])'); check('memory limit', r[0] == 5 and b'memory limit' in r[2], r)
r = run('--time', LIMIT, inp=b'let n = 0; function f() { n++; f() } try { f() } catch (e) { console.log(e.name, n > 1000) }'); check('endless recursion', r[:2] == (0, b'RangeError true\n'), r)
r = run('--time', LIMIT, inp=b'let a = []; for (let i = 0; i < 3000000; i++) a.push(i); console.log(a.length, a[2999999]); console.log("x".repeat(3000000).length)'); check('much memory', r[:2] == (0, b'3000000 2999999\n3000000\n'), r)
r = run('--time', LIMIT, inp=b'let x = 3n ** 20000n, s = 0n; for (let i = 0; i < 300; i++) s += x * BigInt(i) / 7n; console.log(String(s % (10n ** 30n)))')
check('large integers', r[:2] == (0, str(sum(3**20000 * i // 7 for i in range(300)) % 10**30).encode() + b'\n'), r)
files = [os.path.join('tests', 'fizzbuzz.js')] + sorted(os.path.relpath(f, ROOT) for f in glob.glob(ROOT + '/tests/js/*.js'))
os.chdir(ROOT)
if shutil.which('node') is None: check('node is installed', False)
else:
    want = {f: node(f) for f in files}
    with cf.ThreadPoolExecutor(3) as ex:
        for f, (ok, info) in zip(files, ex.map(lambda f: same(f, want[f]), files)): check(f + ' as node', ok, info)
print('release: %d failures' % fails)
sys.exit(fails != 0)
