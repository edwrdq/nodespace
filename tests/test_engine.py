#!/usr/bin/env python3
"""Tests of engine.ws: the file itself, and programs whose output must equal node's.

Every program runs under a time and a memory limit, on our runner (compiled, and interpreted with floor division and an error for
reading a heap cell that was never written)
and on the third-party interpreter. wsc runs with -e big: its default mode damages its own heap when a 64-bit
overflow makes it change to big integers (see DECISIONS.md). FizzBuzz must also work in the default mode."""
import os, sys, glob, resource, subprocess, concurrent.futures as cf
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
RUN, WSC, E = 'build/wsrun', 'third_party/whitespace-rs/target/release/wsc', 'engine.ws'
resource.setrlimit(resource.RLIMIT_CORE, (0, resource.getrlimit(resource.RLIMIT_CORE)[1]))      # writing a core takes minutes and would look like a timeout
MODES = {'runner': [RUN, '--time', '30', '--mem', '400', E], 'strict, floor division': [RUN, '--strict', '--floor', '--time', '80', '--mem', '400', E],
         'third-party': [WSC, '-e', 'big', E], 'third-party, default mode': [WSC, E]}
# the runner reserves address space and has its own memory limit
def limits(): resource.setrlimit(resource.RLIMIT_AS, (8 << 30, 8 << 30)); resource.setrlimit(resource.RLIMIT_CPU, (90, 90))
def run(cmd, data):
    try: r = subprocess.run(cmd, input=data, capture_output=True, timeout=100, preexec_fn=limits if cmd[0] == WSC else None)
    except subprocess.TimeoutExpired: return b'TIMEOUT'
    if r.returncode < 0 or b'internal crash' in r.stderr:
        os.makedirs('build/crashes', exist_ok=True); open('build/crashes/test_engine_%d.txt' % os.getpid(), 'ab').write(repr((cmd, r.returncode, r.stderr, data[:300])).encode() + b'\n')
    return r.stdout if r.returncode == 0 else r.stdout + b'\nexit code %d: ' % r.returncode + r.stderr[-300:]
WANT = {}      # node's answers, asked for before the machine is busy: node's timers follow the real clock
def answer(f):
    # a stored answer is for what depends on how the local node was compiled
    t = f[:-3] + '.txt'
    return open(t, 'rb').read() if os.path.exists(t) else run(['node', f], b'')

def program(f, mode):
    src = open(f, 'rb').read()
    want = WANT[f]; got = run(MODES[mode], src + b'\0')
    if got == want: return '%s on %s' % (f, mode), None
    a, b = want.decode(errors='replace').split('\n'), got.decode(errors='replace').split('\n')
    k = next((i for i in range(min(len(a), len(b))) if a[i] != b[i]), min(len(a), len(b)))
    return '%s on %s' % (f, mode), 'line %d\n    node:   %s\n    engine: %s' % (k + 1, (a + [''])[k][:300], (b + [''])[k][:300])
def only_whitespace():
    b = open(E, 'rb').read(); bad = set(b) - set(b' \t\n')
    return 'engine.ws contains only spaces, tabs and newlines (%d bytes)' % len(b), 'other bytes: %r' % sorted(bad) if bad or not b else None
def protected():
    a = subprocess.run(['git', 'check-attr', 'text', 'whitespace', '--', E], capture_output=True, text=True).stdout
    ok = 'text: unset' in a and 'whitespace: unset' in a and '[*.ws]\ntrim_trailing_whitespace = false\ninsert_final_newline = false' in open('.editorconfig').read()
    return 'git and editors leave engine.ws alone', None if ok else a
def reproducible():
    src = subprocess.run(['make', '-pn', 'engine.ws'], capture_output=True, text=True).stdout
    files = next(l for l in src.split('\n') if l.startswith('ENGINE =')) and subprocess.run(['make', '-s', 'sources'], capture_output=True, text=True).stdout.split()
    r = subprocess.run([sys.executable, 'lang/blank.py', '-o', 'build/again.ws', '-m', 'build/again.map'] + files, capture_output=True)
    return 'engine.ws is what the sources compile to', None if r.returncode == 0 and open('build/again.ws', 'rb').read() == open(E, 'rb').read() else 'differs: run make'
def main():
    files = ['tests/fizzbuzz.js'] + sorted(glob.glob('tests/js/*.js'))
    with cf.ThreadPoolExecutor(4) as ex: WANT.update(zip(files, ex.map(answer, files)))
    jobs = [(only_whitespace,), (protected,), (reproducible,)] + [(program, 'tests/fizzbuzz.js', m) for m in MODES]
    for f in sorted(glob.glob('tests/js/*.js')):
        jobs += [(program, f, 'runner'), (program, f, 'strict, floor division')]
        if not f.endswith('gc.js'): jobs.append((program, f, 'third-party'))     # too much work for its slow mode
    bad = 0
    with cf.ThreadPoolExecutor(max(2, os.cpu_count() // 2)) as ex:
        for name, err in ex.map(lambda j: j[0](*j[1:]), jobs):
            bad += err is not None
            print('ok   ' + name if err is None else 'FAIL %s: %s' % (name, err))
    print('engine: %d of %d tests pass' % (len(jobs) - bad, len(jobs)))
    sys.exit(bad != 0)
main()
