#!/usr/bin/env python3
"""Errors, limits, input and batch mode of the runner."""
import os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fuzz_runner import OPS, RUN, WSC, num, lab
P = lambda n: '  ' + num(n)
L, CALL, JMP, JZ, JN = (lambda n: '\n  ' + lab(n)), (lambda n: '\n \t' + lab(n)), (lambda n: '\n \n' + lab(n)), (lambda n: '\n\t ' + lab(n)), (lambda n: '\n\t\t' + lab(n))
GETC, GETN = '\t\n\t ', '\t\n\t\t'
o = OPS
fails = 0
def check(name, cond, info=''):
    global fails
    if not cond: fails += 1
    print(('ok   ' if cond else 'FAIL ') + name, '' if cond else info)
d = tempfile.mkdtemp()
def run(src, *opts, inp=b'', files=(), tool=RUN):
    f = d + '/t.ws'
    open(f, 'w', newline='').write(src)
    p = subprocess.run([tool, *opts, f, *files], input=inp, capture_output=True, timeout=20)
    return p.returncode, p.stdout, p.stderr.decode()
for mode in ([], ['--interp'], ['--quick']):
    m = ' '.join(mode) or 'jit'
    r = run(P(1) + o['add'] + o['putn'] + o['end'], *mode); check(m + ' stack underflow', r[0] == 4 and 'stack underflow' in r[2], r)
    r = run(o['ret'], *mode); check(m + ' empty return', r[0] == 4 and 'empty call stack' in r[2], r)
    r = run(L(1) + CALL(1), *mode); check(m + ' call stack overflow', r[0] == 4 and 'call stack overflow' in r[2], r)
    r = run(L(1) + P(1) + JMP(1), *mode); check(m + ' stack overflow', r[0] == 4 and 'stack overflow' in r[2], r)
    r = run(P(5) + P(0) + o['div'], *mode); check(m + ' division by zero', r[0] == 4 and 'division by zero' in r[2], r)
    r = run(P(7) + o['putn'] + L(1) + JMP(1), '--time', '0.3', *mode); check(m + ' time limit', r[:2] == (124, b'7'), r)
    grow = P(0) + L(1) + o['dup'] + o['dup'] + o['store'] + P(1) + o['add'] + JMP(1)
    r = run(grow, '--mem', '64', *mode); check(m + ' heap limit', r[0] == 5, r)
    big = P(3) + L(1) + o['dup'] + o['mul'] + JMP(1)
    r = run(big, '--mem', '64', '--time', '15', *mode); check(m + ' bignum limit', r[0] in (5, 124), r)
    # churn: square, reduce, repeat; garbage bignums must be collected
    churn = P(3) + P(100000) + L(1) + o['swap'] + o['dup'] + o['mul'] + P(10**400 + 7) + o['mod'] + o['swap'] + P(1) + o['sub'] + o['dup'] + JZ(2) + JMP(1) + L(2) + o['drop'] + o['putn'] + o['end']
    r = run(churn, '--mem', '100', *mode); v = 3
    if mode == []:
        for _ in range(100000): v = v * v % (10**400 + 7)
        sys.set_int_max_str_digits(0); want = str(v).encode()
    check(m + ' bignum collection', r[0] == 0 and r[1] == want, r[0])
    cat = L(1) + P(0) + GETC + P(0) + o['load'] + o['dup'] + JZ(2) + o['putc'] + JMP(1) + L(2) + o['end']
    r = run(cat, *mode, inp=b'a\xff\x01z\0rest'); check(m + ' bytes in and out', r[:2] == (0, b'a\xff\x01z'), r)
    r = run(cat, *mode, inp=b'abc'); check(m + ' end of input is an error', r[0] == 3 and r[1] == b'abc', r)
    r = run(cat, '--nul', *mode, inp=b'abc'); check(m + ' --nul', r[:2] == (0, b'abc'), r)
    r = run(P(0) + GETN + P(0) + o['load'] + P(1) + o['add'] + o['putn'], *mode, inp=b'-123456789012345678901234567890\n'); check(m + ' read number', r[1] == b'-123456789012345678901234567889', r)
    for i in range(4): open(d + '/in%d' % i, 'w').write('file%d' % i)
    jobs = ''.join('%d\t%s/out%d\t%s/in%d\t%s/in0\n' % (i, d, i, d, i, d) for i in range(4)).encode()
    r = run(P(88) + o['putc'] + cat, '--batch', '2', *mode, inp=jobs)
    outs = [open(d + '/out%d' % i).read() for i in range(4)]
    check(m + ' batch', outs == ['file%dfile0' % i for i in range(4)] and r[1].count(b'\t0\t') == 4, (r, outs))
# a dispatcher that jumps far: eight places 20000 instructions apart, reached from a chain of tests and from each other
far = ''.join(P(i) + CALL(1) for i in (0, 5, 3, 7, 0, 9, 5)) + o['end'] + L(1) + P(0) + o['swap'] + o['store']
far += ''.join(P(0) + o['load'] + P(i) + o['sub'] + JZ(10 + i) for i in range(8)) + P(88) + o['putc'] + o['ret']
far += ''.join(L(10 + i) + P(65 + i) + o['putc'] + (JMP(20 + i) if i % 2 else o['ret']) + (P(1) + o['drop']) * 10000 + L(20 + i) + P(97 + i) + o['putc'] + (JMP(10 + i - 1) if i % 2 else o['ret']) for i in range(8))
for mode in ([], ['--interp'], ['--quick']): r = run(far, *mode); check('far jumps ' + ' '.join(mode), r[:2] == (0, b'AFfEDdCHhGAXFfE'), r)
r = run(P(5) + o['load'] + o['putn']); check('unwritten cell reads 0', r[:2] == (0, b'0'), r)
r = run(P(5) + o['load'] + o['putn'], '--strict'); check('--strict unwritten cell', r[0] == 4 and 'unwritten' in r[2], r)
r = run(P(5) + P(7) + o['store'] + P(5) + o['load'] + o['putn'], '--strict'); check('--strict written cell', r[:2] == (0, b'7'), r)
r = run(JMP(9)); check('missing label', r[0] == 2)
r = run(' \t\t'); check('bad program', r[0] == 2)
print('runner: %d failures' % fails)
sys.exit(fails != 0)
