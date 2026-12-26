#!/usr/bin/env python3
"""Random Whitespace programs must behave the same in our compiler, our exact
interpreter and the third-party interpreter."""
import multiprocessing, random, subprocess, sys, os, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUN = ROOT + '/build/wsrun'
WSC = ROOT + '/third_party/whitespace-rs/target/release/wsc'

def num(n):
    return ('\t' if n < 0 else ' ') + ''.join(' \t'[int(b)] for b in bin(abs(n))[2:]) + '\n'
def lab(n): return num(n)[1:]
OPS = {'dup': ' \n ', 'swap': ' \n\t', 'drop': ' \n\n', 'add': '\t   ', 'sub': '\t  \t', 'mul': '\t  \n',
       'div': '\t \t ', 'mod': '\t \t\t', 'store': '\t\t ', 'load': '\t\t\t', 'ret': '\n\t\n', 'end': '\n\n\n',
       'putc': '\t\n  ', 'putn': '\t\n \t'}

def gen(rng):
    out, nlab, depth = [], [1], 0
    size = lambda: rng.choice([rng.randint(-9, 9), rng.randint(0, 40), rng.randint(-2**31, 2**31), 2**rng.randint(0, 61),
                               -2**rng.randint(0, 61), rng.randint(-2**62, 2**62), 2**62 - rng.randint(-1, 2), rng.randint(-2**70, 2**70) if rng.random() < .3 else 7])
    e = out.append
    def push(n): e('  ' + num(n))
    for a in range(28): push(a); push(rng.randint(-50, 50)); e(OPS['store'])
    def label():
        nlab[0] += 1
        return lab(nlab[0] - 1)
    def cell(a): push(a); e(OPS['load'])
    def effect():
        """Something small that changes a cell, at a constant or a computed address."""
        k = rng.random()
        if k < .5: push(rng.randrange(24)); cell(rng.randrange(24)); push(rng.randint(-3, 9)); e(OPS[rng.choice(['add', 'sub'])]); e(OPS['store'])
        elif k < .8: cell(rng.randrange(24)); push(8); e(OPS['mod']); push(12); e(OPS['add']); push(rng.randint(-5, 20)); e(OPS['store'])
        else: cell(rng.randrange(24)); e(OPS['putn']); push(32); e(OPS['putc'])
    def switch(level):
        """A loop around a chain of tests of one cell, as compilers write a switch: a search tree or a list."""
        top, end, dflt, c, cnt = label(), label(), label(), rng.randrange(24), 24 + level
        vals = sorted(rng.sample(range(-3, 30), rng.randint(3, 20)))
        if rng.random() < .3: vals = [v * rng.choice([1, 40, 1000]) for v in vals]
        cases = [(v, label()) for v in vals]
        def test(v, op, l):
            cell(c)
            if v or rng.random() < .5: push(v); e(OPS['sub'])
            e({'jz': '\n\t ', 'jn': '\n\t\t'}[op] + l)
        def tree(cs):
            if len(cs) < 3:
                for v, l in cs: test(v, 'jz', l)
                e('\n \n' + dflt); return
            m, less = rng.randrange(1, len(cs)), label()
            test(cs[m][0], 'jn', less); tree(cs[m:]); e('\n  ' + less); tree(cs[:m])
        push(cnt); push(rng.randint(2, 12)); e(OPS['store'])
        e('\n  ' + top)
        push(cnt); cell(cnt); push(1); e(OPS['sub']); e(OPS['store']); cell(cnt); e('\n\t\t' + end)
        for _ in range(rng.randrange(3)): effect()
        if rng.random() < .8: push(c); cell(rng.randrange(24)); push(rng.choice([8, 16, 31, 2**63])); e(OPS['mod']); e(OPS['store'])
        if rng.random() < .3: cell(rng.randrange(24)); push(c); e(OPS['swap']); e(OPS['store'])
        if rng.random() < .7: tree(cases)
        else:
            rng.shuffle(cases)
            for v, l in cases: test(v, 'jz', l)
            if rng.random() < .5: e('\n \n' + dflt)
        for v, l in cases:
            e('\n  ' + l)
            for _ in range(rng.randrange(4)): effect()
            if rng.random() < .85: e('\n \n' + (top if rng.random() < .8 else end))
        e('\n  ' + dflt); effect(); e('\n \n' + top); e('\n  ' + end)
    def body(depth, n, level):
        for _ in range(n):
            r = rng.random()
            if depth < 2 or r < .28: push(size()); depth += 1
            elif r < .34: e(OPS['dup']); depth += 1
            elif r < .40: k = rng.randrange(depth); e(' \t ' + num(k)); depth += 1
            elif r < .46: e(OPS['swap'])
            elif r < .49: e(OPS['drop']); depth -= 1
            elif r < .52: k = rng.randrange(depth); e(' \t\n' + num(k) if k else ''); depth -= k  # the third-party tool crashes on slide 0
            elif r < .66: e(OPS[rng.choice(['add', 'sub', 'add', 'sub', 'mul'])]); depth -= 1
            elif r < .74:
                k = rng.choice([1, 2, 4, 8, 64, 1024, 3, 7, 10, -3, -8, 2**20, 2**40, 2**65, 12345678901])
                push(k); e(OPS[rng.choice(['div', 'mod'])])
            elif r < .80: push(rng.randrange(24)); e(OPS['load']); depth += 1
            elif r < .84: push(rng.randrange(24)); e(OPS['swap']); e(OPS['store']); depth -= 1
            elif r < .855 and level < 3: switch(level)
            elif r < .862: push(8); e(OPS['mod']); push(12); e(OPS['add']); e(OPS['swap']); e(OPS['store']); depth -= 2
            elif r < .885:
                push(8); e(OPS['mod']); push(12); e(OPS['add']); e(OPS['load'])
            elif r < .90: e(OPS['dup']); e(OPS['putn']); push(10); e(OPS['putc'])
            elif level < 3:
                a, b = nlab[0], nlab[0] + 1
                nlab[0] += 2
                kind = rng.random()
                if kind < .5: push(rng.choice([0, 5, -5, 2])); e(OPS['sub'])
                elif kind < .6: push(rng.choice([2, 4, 32])); e(OPS['mod'])
                e(rng.choice(['\n\t ', '\n\t\t']) + lab(a)); depth -= 1
                d1 = body(depth, rng.randint(0, 6), level + 1)
                if d1 < depth:
                    for _ in range(depth - d1): push(1)
                for _ in range(max(0, d1 - depth)): e(OPS['drop'])
                e('\n \n' + lab(b)); e('\n  ' + lab(a))
                d2 = body(depth, rng.randint(0, 6), level + 1)
                if d2 < depth:
                    for _ in range(depth - d2): push(2)
                for _ in range(max(0, d2 - depth)): e(OPS['drop'])
                e('\n  ' + lab(b))
        return depth
    d = body(0, rng.randint(10, 120), 0)
    for _ in range(d): e(OPS['putn']); push(32); e(OPS['putc'])
    for a in range(24): push(a); e(OPS['load']); e(OPS['putn']); push(32); e(OPS['putc'])
    e(OPS['end'])
    return ''.join(out)

def run(cmd):
    p = subprocess.run(cmd, capture_output=True, timeout=10, stdin=subprocess.DEVNULL)
    return p.returncode, p.stdout

def check(job):
    seed, i = job
    bad = []
    with tempfile.TemporaryDirectory() as d:
        f = d + '/p.ws'
        text = gen(random.Random(seed * 1000003 + i))
        with open(f, 'w', newline='') as h: h.write(text)
        want = run([WSC, f, '-e', 'big'])
        if run([RUN, f]) != want: bad.append('jit')
        if run([RUN, '--interp', f]) != want: bad.append('interp')
        if run([RUN, '--quick', f]) != want: bad.append('quick')
        floor = run([RUN, '--floor', '--interp', f])
        if run([RUN, '--floor', f]) != floor: bad.append('floor')
        if run([RUN, '--floor', '--quick', f]) != floor: bad.append('quick floor')
        if bad:
            with open(ROOT + '/build/fuzz_%d.ws' % i, 'w', newline='') as h: h.write(text)
    return i, bad

def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    with multiprocessing.Pool(max(1, (os.cpu_count() or 2) * 3 // 4)) as pool:
        fails = [r for r in pool.imap_unordered(check, [(seed, i) for i in range(n)], 16) if r[1]]
    for i, b in sorted(fails)[:10]: print('MISMATCH build/fuzz_%d.ws' % i, *b)
    print('fuzz: %d programs, %d mismatches' % (n, len(fails)))
    sys.exit(bool(fails))
if __name__ == '__main__': main()
