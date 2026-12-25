#!/usr/bin/env python3
"""Blank: a small language that compiles to Whitespace.

usage: blank.py -o out.ws [-m out.map] file.bl...

Everything is an integer. Variables live at fixed heap addresses; a function
that can call itself saves the locals it still needs on a shadow stack around
the calls that may re-enter it. See lang/README.md for the language.
"""
import os, re, sys, time

class Err(Exception): pass

TOK = re.compile(r'''
  (?P<ws>[ \t\r\n]+|//[^\n]*|/\*.*?\*/)
 |(?P<num>0x[0-9a-fA-F_]+|[0-9][0-9_]*)
 |(?P<id>[A-Za-z_$][A-Za-z0-9_$]*)
 |(?P<chr>'(?:\\x[0-9a-fA-F]{2}|\\.|[^\\'])')
 |(?P<str>"(?:\\.|[^\\"])*")
 |(?P<op>[-+*/]\.(?![0-9])|<=|>=|==|!=|&&|\|\||\+=|-=|\*=|/=|%=|\+\+|--|[-+*/%<>=!&?:;,.(){}\[\]])
''', re.X | re.S)
ESC = {'n': 10, 't': 9, 'r': 13, '0': 0, 'b': 8, 'f': 12, 'v': 11, '\\': 92, "'": 39, '"': 34}
KEYWORDS = {'const', 'data', 'enum', 'fields', 'var', 'array', 'macro', 'fn', 'hot', 'if', 'else', 'while', 'for', 'do', 'break',
            'continue', 'return', 'switch', 'case', 'default', 'throw', 'try', 'catch'}

def lex(src, fname):
    out, i, line = [], 0, 1
    while i < len(src):
        m = TOK.match(src, i)
        if not m: raise Err('%s:%d: bad character %r' % (fname, line, src[i]))
        k, t = m.lastgroup, m.group()
        if k == 'num': out.append(('num', int(t.replace('_', ''), 0), (fname, line)))
        elif k == 'chr':
            b = t[1:-1]
            out.append(('num', int(b[2:], 16) if b[:2] == '\\x' else ESC[b[1]] if b[0] == '\\' else ord(b), (fname, line)))
        elif k == 'str':
            out.append(('str', re.sub(r'\\(x[0-9a-fA-F]{2}|.)', lambda q: chr(int(q.group(1)[1:], 16) if len(q.group(1)) > 1 else ESC[q.group(1)]), t[1:-1], flags=re.S), (fname, line)))
        elif k == 'id': out.append(('kw' if t in KEYWORDS else 'id', t, (fname, line)))
        elif k == 'op': out.append(('op', t, (fname, line)))
        line += t.count('\n')
        i = m.end()
    out.append(('eof', '', (fname, line)))
    return out

FLOAT = {'+.': 'numadd', '-.': 'numsub', '*.': 'nummul', '/.': 'numdiv'}     # arithmetic on JavaScript numbers
PREC = {'+.': 5, '-.': 5, '*.': 6, '/.': 6, '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6}
BUILTIN = {'putc': 1, 'putn': 1, 'readc': 0, 'readn': 0, 'halt': 0}

class Fn:
    def __init__(s, name, params, body, pos, hot):
        s.name, s.params, s.body, s.pos, s.hot = name, params, body, pos, hot
        s.calls = set()       # (callee, inside try)
        s.icalls = set()      # (arity, inside try)
        s.throws = False

class Program:
    def __init__(s):
        s.consts, s.fields, s.globals, s.arrays, s.macros, s.fns = {}, {}, {}, [], {}, {}
        s.inits, s.strings, s.addrtaken, s.data = [], {}, [], {}

class Parser:
    def __init__(s, prog, toks):
        s.p, s.t, s.i = prog, toks, 0
    def err(s, msg, pos=None):
        f, l = pos or s.t[s.i][2]
        raise Err('%s:%d: %s' % (f, l, msg))
    def peek(s, v): return s.t[s.i][1] == v and s.t[s.i][0] in ('op', 'kw')
    def eat(s, v):
        if s.peek(v): s.i += 1; return True
        return False
    def need(s, v):
        if not s.eat(v): s.err('expected %r, found %r' % (v, s.t[s.i][1]))
    def ident(s):
        k, v, _ = s.t[s.i]
        if k != 'id': s.err('expected a name, found %r' % (v,))
        s.i += 1
        return v
    def define(s, name):
        p = s.p
        if name in p.consts or name in p.globals or name in p.fns or name in p.macros or name in BUILTIN: s.err('%s is already defined' % name)
        return name
    def constexpr(s):
        e = s.p_fold(s.expr())
        if e[0] != 'num': s.err('constant expression expected')
        return e[1]
    def p_fold(s, e):
        if e[0] == 'bin':
            a, b = s.p_fold(e[2]), s.p_fold(e[3])
            return fold(e[1], a, b)
        if e[0] == 'name' and e[1] in s.p.consts and isinstance(s.p.consts[e[1]], int): return ('num', s.p.consts[e[1]])
        return e
    def top(s):
        p = s.p
        while s.t[s.i][0] != 'eof':
            if s.eat('const'):
                n = s.define(s.ident()); s.need('='); p.consts[n] = s.constexpr(); s.need(';')
            elif s.eat('enum'):
                v = 0; s.need('{')
                while not s.eat('}'):
                    n = s.define(s.ident())
                    if s.eat('='): v = s.constexpr()
                    p.consts[n] = v; v += 1
                    if not s.eat(','): s.need('}'); break
                s.eat(';')
            elif s.eat('fields'):
                v = s.constexpr(); s.need('{')
                while not s.eat('}'):
                    n = s.ident()
                    if p.fields.get(n, v) != v: s.err('field %s has two offsets' % n)
                    p.fields[n] = v; v += 1
                    if not s.eat(','): s.need('}'); break
                s.eat(';')
            elif s.eat('var'):
                while True:
                    n = s.define(s.ident()); p.globals.setdefault(n, len(p.globals))
                    if s.eat('='): p.inits.append((n, s.constexpr()))
                    if not s.eat(','): break
                s.need(';')
            elif s.eat('array'):
                n = s.define(s.ident()); s.need('['); size = s.constexpr(); s.need(']'); s.need(';')
                p.arrays.append((n, size)); p.consts[n] = ('array', n)
            elif s.eat('data'):
                # data f { numbers }: f(p) writes the numbers to p[0], p[1], ... and returns the address after them
                pos = s.t[s.i][2]; n = s.define(s.ident()); s.need('{'); v = []
                while not s.eat('}'):
                    v.append(s.constexpr())
                    if not 0 <= v[-1] < 1 << 20: s.err('data must be in 0..2^20-1')
                    if not s.eat(','): s.need('}'); break
                p.data[n] = v
                p.fns[n] = Fn(n, ['p'], None, pos, False)
                p.fns[n].body = Parser(p, lex('{ return p; }', pos[0])).block()
            elif s.eat('macro'):
                n = s.define(s.ident()); ps = s.params(); s.need('='); p.macros[n] = (ps, s.expr()); s.need(';')
            else:
                hot = s.eat('hot')
                s.need('fn'); pos = s.t[s.i][2]; n = s.define(s.ident())
                p.fns[n] = Fn(n, s.params(), None, pos, hot)
                p.fns[n].body = s.block()
    def params(s):
        r = []; s.need('(')
        while not s.eat(')'):
            r.append(s.ident())
            if not s.eat(','): s.need(')'); break
        return r
    def block(s):
        s.need('{'); r = []
        while not s.eat('}'): r.append(s.stmt())
        return ('block', r)
    def vardecl(s):
        r = []
        while True:
            n = s.ident()
            r.append(('assign', ('local', n), s.expr() if s.eat('=') else ('num', 0)))
            if not s.eat(','): break
        return ('vars', r)
    def simple(s):
        if s.eat('var'): return s.vardecl()
        return ('expr', s.expr())
    def stmt(s):
        pos = s.t[s.i][2]
        if s.peek('{'): return s.block()
        if s.eat(';'): return ('block', [])
        if s.eat('if'):
            s.need('('); c = s.expr(); s.need(')'); a = s.stmt()
            return ('if', c, a, s.stmt() if s.eat('else') else None)
        if s.eat('while'):
            s.need('('); c = s.expr(); s.need(')')
            return ('for', None, c, None, s.stmt())
        if s.eat('do'):
            b = s.stmt(); s.need('while'); s.need('('); c = s.expr(); s.need(')'); s.need(';')
            return ('do', b, c)
        if s.eat('for'):
            s.need('('); a = None if s.peek(';') else s.simple(); s.need(';')
            c = None if s.peek(';') else s.expr(); s.need(';')
            st = None if s.peek(')') else s.simple(); s.need(')')
            return ('for', a, c, st, s.stmt())
        if s.eat('break'): s.need(';'); return ('break', pos)
        if s.eat('continue'): s.need(';'); return ('continue', pos)
        if s.eat('return'):
            e = ('num', 0) if s.peek(';') else s.expr(); s.need(';')
            return ('return', e)
        if s.eat('throw'): e = s.expr(); s.need(';'); return ('throw', e)
        if s.eat('try'):
            b = s.block(); s.need('catch'); n = None
            if s.eat('('): n = s.ident(); s.need(')')
            return ('try', b, n, s.block())
        if s.eat('switch'):
            s.need('('); e = s.expr(); s.need(')'); s.need('{'); cases, default = [], None
            while not s.eat('}'):
                vals, w = [], 25 if s.eat('hot') else 1
                if s.eat('default'): s.need(':')
                else:
                    s.need('case')
                    while True:
                        vals.append(s.ternary_nocolon())
                        if not s.eat(','): break
                    s.need(':')
                body = []
                while not (s.peek('case') or s.peek('hot') or s.peek('default') or s.peek('}')): body.append(s.stmt())
                if vals: cases.append((vals, ('block', body), w))
                else: default = ('block', body)
            return ('switch', e, cases, default, pos)
        r = s.simple(); s.need(';')
        return r
    def ternary_nocolon(s): return s.binary(1)
    def expr(s):
        a = s.ternary(); pos = s.t[s.i][2]
        for op in ('=', '+=', '-=', '*=', '/=', '%='):
            if s.eat(op):
                if a[0] not in ('name', 'index'): s.err('cannot assign to this')
                b = s.expr()
                return ('assign', a, b) if op == '=' else ('update', op[0], a, b, pos)
        return a
    def ternary(s):
        c = s.binary(1)
        if s.eat('?'):
            a = s.expr(); s.need(':'); b = s.expr()
            return ('cond', c, a, b)
        return c
    def binary(s, lv):
        a = s.unary()
        while True:
            k, op, pos = s.t[s.i]
            p = PREC.get(op, 0) if k == 'op' else 0
            if p < lv: return a
            s.i += 1
            b = s.binary(p + 1)
            a = ('call', FLOAT[op], [a, b], pos) if op in FLOAT else ('and' if op == '&&' else 'or', a, b) if p < 3 else ('bin', op, a, b)
    def unary(s):
        if s.eat('!'): return ('not', s.unary())
        if s.eat('-'):
            e = s.unary()
            return ('num', -e[1]) if e[0] == 'num' else ('bin', '-', ('num', 0), e)
        if s.eat('&'): pos = s.t[s.i][2]; return ('addr', s.ident(), pos)
        return s.postfix()
    def args(s):
        r = []
        while not s.eat(')'):
            r.append(s.expr())
            if not s.eat(','): s.need(')'); break
        return r
    def postfix(s):
        k, v, pos = s.t[s.i]
        s.i += 1
        if k == 'num': e = ('num', v)
        elif k == 'str': e = ('str', v)
        elif k == 'op' and v == '(': e = s.expr(); s.need(')')
        elif k == 'id':
            if s.eat('('): e = ('call', v, s.args(), pos)
            else: e = ('name', v, pos)
        else: s.i -= 1; s.err('unexpected %r' % (v,))
        while True:
            if s.eat('['):
                i = s.expr(); s.need(']'); e = ('index', e, i)
            elif s.eat('.'):
                n = s.ident()
                if n not in s.p.fields: s.err('unknown field %s' % n)
                e = ('index', e, ('num', s.p.fields[n]))
            elif s.eat('++'): return ('update', '+', e, ('num', 1), pos)
            elif s.eat('--'): return ('update', '-', e, ('num', 1), pos)
            else: return e

def fold(op, a, b):
    if a[0] == 'num' and b[0] == 'num':
        x, y = a[1], b[1]
        if op == '+': return ('num', x + y)
        if op == '-': return ('num', x - y)
        if op == '*': return ('num', x * y)
        if op in '/%' and y and x >= 0 and y > 0: return ('num', x // y if op == '/' else x % y)
        if op in ('==', '!=', '<', '>', '<=', '>='):
            return ('num', int({'==': x == y, '!=': x != y, '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y}[op]))
    if op in '+-' and b == ('num', 0): return a
    if op == '+' and a == ('num', 0): return b
    if op in '+-' and b[0] == 'num' and a[0] == 'bin' and a[1] in '+-' and a[3][0] == 'num':
        k = (a[3][1] if a[1] == '+' else -a[3][1]) + (b[1] if op == '+' else -b[1])
        return fold('+', a[2], ('num', k))
    if op == '*' and b == ('num', 1): return a
    if op == '/' and b == ('num', 1): return a
    return ('bin', op, a, b)

def is_simple(e): return e[0] in ('num', 'local', 'str')

class Compiler:
    """Resolves names, analyses the call graph and generates code."""
    def __init__(s, p):
        s.p = p
        s.nlabel = 0
        s.tmpn = 0

    # ---- pass 1: resolve names and expand macros, collecting calls ----
    def err(s, msg, pos): raise Err('%s:%d: %s' % (pos[0], pos[1], msg))
    def collect_locals(s, st, out):
        if st is None: return
        k = st[0]
        if k == 'vars':
            for a in st[1]: out.add(a[1][1])
        elif k == 'block':
            for x in st[1]: s.collect_locals(x, out)
        elif k == 'if': s.collect_locals(st[2], out); s.collect_locals(st[3], out)
        elif k == 'for': s.collect_locals(st[1], out); s.collect_locals(st[3], out); s.collect_locals(st[4], out)
        elif k == 'do': s.collect_locals(st[1], out)
        elif k == 'try':
            s.collect_locals(st[1], out); s.collect_locals(st[3], out)
            if st[2]: out.add(st[2])
        elif k == 'switch':
            for _, b, _ in st[2]: s.collect_locals(b, out)
            s.collect_locals(st[3], out)
    def newtmp(s):
        s.tmpn += 1
        n = '$%d' % s.tmpn
        s.locals.add(n)
        return n
    def rx(s, e, sub=None):
        """Resolve an expression. sub maps macro parameters to expressions."""
        p, k = s.p, e[0]
        if k in ('num', 'local'): return e
        if k == 'str':
            p.strings.setdefault(e[1], len(p.strings))
            return e
        if k == 'name':
            n = e[1]
            if sub is not None and n in sub: return sub[n]
            if sub is None and n in s.locals: return ('local', n)
            if n in p.consts:
                v = p.consts[n]
                return ('num', v) if isinstance(v, int) else v
            if n in p.globals: return ('global', n)
            s.err('unknown name %s' % n, e[2])
        if k == 'bin': return fold(e[1], s.rx(e[2], sub), s.rx(e[3], sub))
        if k in ('and', 'or'):
            a = s.rx(e[1], sub)
            if a[0] == 'num':
                if bool(a[1]) == (k == 'or'): return ('num', int(bool(a[1])))
                return ('not', ('not', s.rx(e[2], sub)))
            return (k, a, s.rx(e[2], sub))
        if k == 'not':
            a = s.rx(e[1], sub)
            return ('num', int(not a[1])) if a[0] == 'num' else ('not', a)
        if k == 'cond':
            c = s.rx(e[1], sub)
            if c[0] == 'num': return s.rx(e[2] if c[1] else e[3], sub)
            return ('cond', c, s.rx(e[2], sub), s.rx(e[3], sub))
        if k == 'index': return ('load', fold('+', s.rx(e[1], sub), s.rx(e[2], sub)))
        if k == 'assign': return ('assign', s.rx(e[1], sub), s.rx(e[2], sub))
        if k == 'update':
            t = s.rx(e[2], sub)
            if t[0] == 'load' and not s.pure_addr(t[1]):
                n = s.newtmp()
                return ('let', n, t[1], ('assign', ('load', ('local', n)), fold(e[1], ('load', ('local', n)), s.rx(e[3], sub))))
            return ('assign', t, fold(e[1], t, s.rx(e[3], sub)))
        if k == 'addr':
            if e[1] in p.globals: return ('gaddr', e[1])
            if e[1] not in p.fns: s.err('unknown function %s' % e[1], e[2])
            if e[1] not in p.addrtaken: p.addrtaken.append(e[1])
            return ('addr', e[1])
        if k == 'call':
            n, args, pos = e[1], [s.rx(a, sub) for a in e[2]], e[3]
            if n in p.macros:
                ps, body = p.macros[n]
                if len(ps) != len(args): s.err('macro %s takes %d arguments' % (n, len(ps)), pos)
                m, lets = {}, []
                for q, a in zip(ps, args):
                    if is_simple(a) or s.uses(body, q) <= 1 and len(ps) == 1: m[q] = a
                    else:
                        t = s.newtmp(); lets.append((t, a)); m[q] = ('local', t)
                r = s.rx(body, m)
                for t, a in reversed(lets): r = ('let', t, a, r)
                return r
            if n == 'icall':
                s.fn.icalls.add((len(args) - 1, s.intry > 0))
                return ('icall', args)
            if n in BUILTIN:
                if len(args) != BUILTIN[n]: s.err('%s takes %d arguments' % (n, BUILTIN[n]), pos)
                return ('builtin', n, args)
            if n not in p.fns: s.err('unknown function %s' % n, pos)
            if len(p.fns[n].params) != len(args): s.err('%s takes %d arguments, got %d' % (n, len(p.fns[n].params), len(args)), pos)
            s.fn.calls.add((n, s.intry > 0))
            return ('call', n, args)
        raise Err('internal: ' + str(e))
    def uses(s, e, n):
        if isinstance(e, tuple):
            if e[0] == 'name': return int(e[1] == n)
            return sum(s.uses(x, n) for x in e[1:])
        if isinstance(e, list): return sum(s.uses(x, n) for x in e)
        return 0
    def pure_addr(s, e):
        return e[0] in ('num', 'local', 'global', 'array', 'gaddr') or e[0] == 'bin' and s.pure_addr(e[2]) and s.pure_addr(e[3])
    def rs(s, st):
        if st is None: return None
        k = st[0]
        if k == 'block': return ('block', [s.rs(x) for x in st[1]])
        if k == 'vars': return ('block', [('expr', s.rx(x)) for x in st[1]])
        if k == 'expr': return ('expr', s.rx(st[1]))
        if k == 'if':
            c = s.rx(st[1])
            if c[0] == 'num': return s.rs(st[2]) if c[1] else s.rs(st[3]) or ('block', [])
            return ('if', c, s.rs(st[2]), s.rs(st[3]))
        if k == 'for':
            return ('for', s.rs(st[1]), s.rx(st[2]) if st[2] else None, s.rs(st[3]), s.rs(st[4]))
        if k == 'do': return ('do', s.rs(st[1]), s.rx(st[2]))
        if k == 'return': return ('return', s.rx(st[1]))
        if k == 'throw':
            if not s.intry: s.fn.throws = True
            return ('throw', s.rx(st[1]))
        if k == 'try':
            s.intry += 1; b = s.rs(st[1]); s.intry -= 1
            return ('try', b, st[2], s.rs(st[3]))
        if k == 'switch':
            seen, cases = set(), []
            for vals, b, w in st[2]:
                vs = []
                for v in vals:
                    v = s.rx(v)
                    if v[0] != 'num': s.err('case must be constant', st[4])
                    if v[1] in seen: s.err('duplicate case %d' % v[1], st[4])
                    seen.add(v[1]); vs.append(v[1])
                cases.append((vs, s.rs(b), w))
            return ('switch', s.rx(st[1]), cases, s.rs(st[3]))
        return st

    def analyse(s):
        p = s.p
        todo, done = ['main'], set()
        if 'main' not in p.fns: raise Err('no main function')
        for r in ('__str', 'gc'):
            if r in p.fns: todo.append(r)
        s.pending_ic = set()
        while todo:
            n = todo.pop()
            if n in done: continue
            done.add(n)
            f = s.fn = p.fns[n]
            s.locals, s.intry, s.tmpn = set(f.params), 0, 0
            s.collect_locals(f.body, s.locals)
            f.body = s.rs(f.body)
            f.locals = s.locals
            f.ntmp = s.tmpn
            todo += [c for c, _ in f.calls]
            todo += p.addrtaken
        s.live = [n for n in p.fns if n in done]
        s.dead = [n for n in p.fns if n not in done]
        s.targets = {}
        for n in p.addrtaken: s.targets.setdefault(len(p.fns[n].params), []).append(n)
        s.fid, k = {}, 1
        for ar in sorted(s.targets):
            for n in s.targets[ar]: s.fid[n] = k; k += 1
        succ = {}
        for n in s.live:
            f = p.fns[n]
            succ[n] = {c for c, _ in f.calls}
            for ar, _ in f.icalls: succ[n] |= set(s.targets.get(ar, ()))
        s.succ = succ
        # may throw
        thr = {n for n in s.live if p.fns[n].throws}
        while True:
            more = set()
            for n in s.live:
                if n in thr: continue
                f = p.fns[n]
                if any(not t and c in thr for c, t in f.calls) or any(not t and any(x in thr for x in s.targets.get(a, ())) for a, t in f.icalls): more.add(n)
            if not more: break
            thr |= more
        s.thr = thr
        # may collect garbage
        pred = {n: [] for n in s.live}
        for n in s.live:
            for c in succ[n]: pred[c].append(n)
        s.mgc, st = set(), ['gc'] if 'gc' in done else []
        while st:
            n = st.pop()
            if n in s.mgc: continue
            s.mgc.add(n); st += pred[n]
        s.scc()

    def scc(s):
        idx, low, onst, st, comp, c = {}, {}, set(), [], {}, 0
        for root in s.live:
            if root in idx: continue
            work = [(root, iter(sorted(s.succ[root])))]
            idx[root] = low[root] = len(idx); st.append(root); onst.add(root)
            while work:
                n, it = work[-1]
                for m in it:
                    if m not in idx:
                        idx[m] = low[m] = len(idx); st.append(m); onst.add(m)
                        work.append((m, iter(sorted(s.succ[m]))))
                        break
                    if m in onst: low[n] = min(low[n], idx[m])
                else:
                    work.pop()
                    if work: low[work[-1][0]] = min(low[work[-1][0]], low[n])
                    if low[n] == idx[n]:
                        c += 1
                        while True:
                            m = st.pop(); onst.discard(m); comp[m] = c
                            if m == n: break
        s.comp = comp

    # ---- pass 2: code generation to a simple list of instructions ----
    def lab(s): s.nlabel += 1; return s.nlabel
    def o(s, *x): s.code.append(x)
    def gctmp(s):
        if s.tfree: return s.tfree.pop()
        return s.newtmp()
    def has_gc(s, e):
        if isinstance(e, tuple):
            if e and e[0] == 'call' and e[1] in s.mgc: return True
            if e and e[0] == 'icall' and any(t in s.mgc for t in s.targets.get(len(e[1]) - 1, ())): return True
            return any(s.has_gc(x) for x in e if isinstance(x, (tuple, list)))
        return any(s.has_gc(x) for x in e if isinstance(x, (tuple, list)))
    def assigns(s, e, n):
        if isinstance(e, tuple):
            if e and e[0] == 'assign' and e[1] == ('local', n): return True
            if e and e[0] == 'let' and e[1] == n: return True
        return any(s.assigns(x, n) for x in e if isinstance(x, (tuple, list)))
    def exprs(s, es):
        """Push several values. None may sit only on the data stack across a collection."""
        last = -1
        for i, e in enumerate(es):
            if i and s.has_gc(e): last = i
        if last < 0:
            for e in es: s.x(e); s.d += 1
            s.d -= len(es)
            return
        seq, tmps = [], []
        for i, e in enumerate(es[:last + 1]):
            if e[0] in ('num', 'str', 'addr', 'gaddr', 'array') or e[0] == 'local' and not any(s.assigns(x, e[1]) for x in es[i + 1:last + 1]): seq.append(e)
            else:
                s.x(e); t = s.gctmp(); tmps.append(t); s.o('setl', t); seq.append(('local', t))
        for e in seq + es[last + 1:]: s.x(e); s.d += 1
        s.d -= len(es)
        s.tfree += tmps
    def check(s):
        """After a call that may throw; its result is on the stack."""
        s.o('push', ('g', '__thrown')); s.o('load'); s.o('jn', s.landing(s.d + 1))
    def landing(s, depth):
        h = s.handlers[-1]
        return h.setdefault(depth, s.lab())
    def flush_landings(s, h, target):
        """Emit the code that drops temporaries and continues at target."""
        if not h: return
        for d in range(max(h), -1, -1):
            if d in h: s.o('label', h[d])
            if d: s.o('drop')
        if target is None: s.o('push', 0); s.o('ret')
        else: s.o('jmp', target)
    def x(s, e):
        k = e[0]
        if k == 'num': s.o('push', e[1])
        elif k == 'local': s.o('getl', e[1])
        elif k == 'global': s.o('push', ('g', e[1])); s.o('load')
        elif k == 'array': s.o('push', ('a', e[1]))
        elif k == 'str': s.o('push', ('s', s.p.strings[e[1]])); s.o('load')
        elif k == 'addr': s.o('push', s.fid[e[1]])
        elif k == 'gaddr': s.o('push', ('g', e[1]))
        elif k == 'load': s.x(e[1]); s.o('load')
        elif k == 'let':
            s.x(e[2]); s.o('setl', e[1]); s.x(e[3])
        elif k == 'assign': s.assign(e, True)
        elif k == 'bin' and e[1] in '+-*/%':
            s.exprs([e[2], e[3]])
            s.o({'+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'mod'}[e[1]])
        elif k in ('bin', 'and', 'or', 'not'):
            t, f, end = s.lab(), s.lab(), s.lab()
            s.cond(e, t, f, t)
            s.o('label', t); s.o('push', 1); s.o('jmp', end)
            s.o('label', f); s.o('push', 0); s.o('label', end)
        elif k == 'cond':
            t, f, end = s.lab(), s.lab(), s.lab()
            s.cond(e[1], t, f, t)
            s.o('label', t); s.x(e[2]); s.o('jmp', end)
            s.o('label', f); s.x(e[3]); s.o('label', end)
        elif k == 'call':
            s.exprs(e[2]); s.o('call', e[1])
            if e[1] in s.thr and not s.tail: s.check()
        elif k == 'icall':
            ar = len(e[1]) - 1
            if ar not in s.targets: raise Err('icall with %d arguments has no targets' % ar)
            s.exprs(e[1][1:] + e[1][:1]); s.o('call', '__icall%d' % ar)
            if any(t in s.thr for t in s.targets[ar]) and not s.tail: s.check()
        elif k == 'builtin':
            n = e[1]
            if n in ('putc', 'putn'): s.x(e[2][0]); s.o(n); s.o('push', 0)
            elif n == 'halt': s.o('end'); s.o('push', 0)
            else: s.o('push', ('g', '__scratch')); s.o('getc' if n == 'readc' else 'getn'); s.o('push', ('g', '__scratch')); s.o('load')
        else: raise Err('internal: cannot generate %r' % (e,))
    def assign(s, e, want):
        t, v = e[1], e[2]
        if t[0] == 'local':
            s.x(v)
            if want: s.o('dup')
            s.o('setl', t[1])
        elif t[0] in ('global', 'load'):
            a = None if t[0] == 'global' else t[1]
            if want or s.has_call(v):
                # value first, so that the address is computed after any call
                if a and s.has_gc(a): s.exprs([v, a])
                else:
                    s.x(v)
                    if want: s.o('dup'); s.d += 1
                    s.d += 1
                    if a: s.x(a)
                    else: s.o('push', ('g', t[1]))
                    s.d -= 1
                    if want: s.d -= 1
                    s.o('swap'); s.o('store')
                    return
                if want: raise Err('assignment too complicated')
                s.o('swap'); s.o('store')
            else:
                if a: s.x(a)
                else: s.o('push', ('g', t[1]))
                s.d += 1; s.x(v); s.d -= 1
                s.o('store')
        else: raise Err('cannot assign to %r' % (t,))
    def has_call(s, e):
        if isinstance(e, tuple) and e and e[0] in ('call', 'icall', 'let', 'assign'): return True
        return any(s.has_call(x) for x in e if isinstance(x, (tuple, list)))
    def cond(s, e, t, f, nxt):
        """Jump to t or f; the label nxt follows immediately."""
        k = e[0]
        if k == 'not': s.cond(e[1], f, t, nxt)
        elif k == 'and':
            m = s.lab(); s.cond(e[1], m, f, m); s.o('label', m); s.cond(e[2], t, f, nxt)
        elif k == 'or':
            m = s.lab(); s.cond(e[1], t, m, m); s.o('label', m); s.cond(e[2], t, f, nxt)
        elif k == 'num': s.o('jmp', t if e[1] else f)
        elif k == 'let':
            s.x(e[2]); s.o('setl', e[1]); s.cond(e[3], t, f, nxt)
        elif k == 'bin' and e[1] in ('==', '!='):
            if e[1] == '!=': t, f = f, t
            if e[3] == ('num', 0): s.x(e[2])
            else: s.exprs([e[2], e[3]]); s.o('sub')
            s.o('jz', t); s.o('jmp', f)
        elif k == 'bin' and e[1] in ('<', '>', '<=', '>='):
            op, a, b = e[1], e[2], e[3]
            if op in ('>=', '<='): t, f = f, t
            if op in ('<', '>='):
                if b == ('num', 0): s.x(a)
                else: s.exprs([a, b]); s.o('sub')
            else: s.exprs([a, b]); s.o('swap'); s.o('sub')
            s.o('jn', t); s.o('jmp', f)
        else: s.x(e); s.o('jz', f); s.o('jmp', t)
    def st(s, st):
        if st is None: return
        k = st[0]
        if k == 'block':
            for x in st[1]: s.st(x)
        elif k == 'expr':
            e = st[1]
            while e[0] == 'let': s.x(e[2]); s.o('setl', e[1]); e = e[3]
            if e[0] == 'assign': s.assign(e, False)
            else: s.x(e); s.o('drop')
        elif k == 'if':
            t, f, end = s.lab(), s.lab(), s.lab()
            s.cond(st[1], t, f, t)
            s.o('label', t); s.st(st[2])
            if st[3]: s.o('jmp', end)
            s.o('label', f); s.st(st[3]); s.o('label', end)
        elif k == 'for':
            top, body, step, end = s.lab(), s.lab(), s.lab(), s.lab()
            s.st(st[1])
            if st[2]: s.cond(st[2], body, end, body)
            s.o('label', body)
            s.loops.append((end, step, len(s.handlers))); s.st(st[4]); s.loops.pop()
            s.o('label', step); s.st(st[3])
            if st[2]: s.cond(st[2], body, end, end)
            else: s.o('jmp', body)
            s.o('label', end)
        elif k == 'do':
            body, step, end = s.lab(), s.lab(), s.lab()
            s.o('label', body)
            s.loops.append((end, step, len(s.handlers))); s.st(st[1]); s.loops.pop()
            s.o('label', step); s.cond(st[2], body, end, end); s.o('label', end)
        elif k in ('break', 'continue'):
            if not s.loops: s.err(k + ' outside a loop', st[1])
            s.o('jmp', s.loops[-1][k == 'continue'])
        elif k == 'return':
            # an exception thrown by a tail call simply keeps propagating
            s.tail = st[1][0] in ('call', 'icall') and len(s.handlers) == 1 and not s.has_call(st[1][2 if st[1][0] == 'call' else 1])
            s.x(st[1]); s.tail = False
            s.o('ret')
        elif k == 'throw':
            s.o('push', ('g', '__exc')); s.d += 1; s.x(st[1]); s.d -= 1; s.o('store')
            s.o('push', ('g', '__thrown')); s.o('push', -1); s.o('store')
            s.o('jmp', s.landing(0))
        elif k == 'try':
            c, end = s.lab(), s.lab()
            h = {}
            s.handlers.append(h); s.st(st[1]); s.handlers.pop()
            s.o('jmp', end)
            s.flush_landings(h, c)
            s.o('label', c)
            s.o('push', ('g', '__thrown')); s.o('push', 0); s.o('store')
            if st[2]: s.o('push', ('g', '__exc')); s.o('load'); s.o('setl', st[2])
            s.o('push', ('g', '__exc')); s.o('push', 0); s.o('store')
            s.st(st[3]); s.o('label', end)
        elif k == 'switch':
            v = st[1]
            if v[0] != 'local':
                t = s.gctmp(); s.x(v); s.o('setl', t)
            else: t = v[1]
            end, dflt = s.lab(), s.lab()
            pairs, bodies = [], []
            for vals, b, w in st[2]:
                l = s.lab(); CASES[l] = vals; bodies.append((l, b)); pairs += [(q, l, w) for q in vals]
            s.tree(t, sorted(pairs), dflt, None, None)
            for l, b in bodies: s.o('label', l); s.st(b); s.o('jmp', end)
            s.o('label', dflt); s.st(st[3]); s.o('label', end)
            if v[0] != 'local': s.tfree.append(t)
        else: raise Err('internal: statement %r' % (st,))
    def tree(s, v, ps, dflt, lo, hi):
        """Binary search; lo <= value <= hi is already known."""
        if not ps: s.o('jmp', dflt); return
        if all(l == ps[0][1] for _, l, _ in ps) and lo == ps[0][0] and hi == ps[-1][0] and hi - lo + 1 == len(ps):
            s.o('jmp', ps[0][1]); return
        if len(ps) <= 2:
            for q, l, _ in sorted(ps, key=lambda p: -p[2]): s.o('getl', v); s.o('push', q); s.o('sub'); s.o('jz', l)
            s.o('jmp', dflt); return
        # split where both halves weigh the same, so that hot cases need fewer comparisons
        tot, acc, m, best = sum(p[2] for p in ps), 0, 1, None
        for i in range(1, len(ps)):
            acc += ps[i - 1][2]
            if best is None or abs(tot - 2 * acc) < best: best, m = abs(tot - 2 * acc), i
        k, less = ps[m][0], s.lab()
        s.o('getl', v); s.o('push', k); s.o('sub'); s.o('jn', less)
        s.tree(v, ps[m:], dflt, k, hi)
        s.o('label', less)
        s.tree(v, ps[:m], dflt, lo, k - 1)

    def genfn(s, f):
        s.fn, s.locals, s.tmpn, s.tfree = f, f.locals, f.ntmp, []
        s.code, s.d, s.loops, s.handlers, s.tail = [], 0, [], [{}], False
        for q in reversed(f.params): s.o('setl', q)
        s.st(f.body)
        s.o('push', 0); s.o('ret')
        s.flush_landings(s.handlers[0], None)
        return s.finish(f, tidy(s.code))

    def finish(s, f, code):
        """Assign addresses to locals and save live ones around re-entrant calls."""
        me = s.comp.get(f.name)
        names = sorted(f.locals)
        s.local_names += [(f.name, n) for n in names]
        def reenters(c):
            if c.startswith('__icall'): return any(s.comp[t] == me for t in s.targets[int(c[7:])])
            return s.comp.get(c) == me
        calls = [i for i, c in enumerate(code) if c[0] == 'call' and reenters(c[1])]
        out = []
        saved = {}
        if calls:
            bit = {n: 1 << i for i, n in enumerate(names)}
            starts = sorted({0} | {i for i, c in enumerate(code) if c[0] == 'label'} | {i + 1 for i, c in enumerate(code) if c[0] in ('jmp', 'jz', 'jn', 'ret', 'end') and i + 1 < len(code)})
            blk = {code[i][1]: k for k, i in enumerate(starts) if code[i][0] == 'label'}
            ends = starts[1:] + [len(code)]
            use, dfn, sux = [], [], []
            for a, b in zip(starts, ends):
                u = d = 0
                for c in code[a:b]:
                    if c[0] == 'getl': u |= bit[c[1]] & ~d
                    elif c[0] == 'setl': d |= bit[c[1]]
                use.append(u); dfn.append(d)
                l = code[b - 1]; x = []
                if l[0] in ('jmp', 'jz', 'jn'): x.append(blk[l[1]])
                if l[0] not in ('jmp', 'ret', 'end') and len(use) < len(starts): x.append(len(use))
                sux.append(x)
            live = [0] * len(starts)
            change = True
            while change:
                change = False
                for k in range(len(starts) - 1, -1, -1):
                    o = 0
                    for q in sux[k]: o |= live[q]
                    n = use[k] | o & ~dfn[k]
                    if n != live[k]: live[k] = n; change = True
            for k, (a, b) in enumerate(zip(starts, ends)):
                o = 0
                for q in sux[k]: o |= live[q]
                for i in range(b - 1, a - 1, -1):
                    c = code[i]
                    if c[0] == 'getl': o |= bit[c[1]]
                    elif c[0] == 'setl': o &= ~bit[c[1]]
                    elif c[0] == 'call' and reenters(c[1]): saved[i] = [n for n in names if o & bit[n]]
        A = lambda n: ('l', f.name, n)
        SP = ('g', '__sp')
        for i, c in enumerate(code):
            if c[0] == 'getl': out += [('push', A(c[1])), ('load',)]
            elif c[0] == 'setl': out += [('push', A(c[1])), ('swap',), ('store',)]
            elif c[0] == 'call' and saved.get(i):
                sv = saved[i]; n = len(sv)
                if f.hot or n == 1:
                    for j, v in enumerate(sv): out += [('push', SP), ('load',)] + ([('push', j), ('add',)] if j else []) + [('push', A(v)), ('load',), ('store',)]
                    out += [('push', SP), ('push', SP), ('load',), ('push', n), ('add',), ('store',), c, ('push', SP), ('push', SP), ('load',), ('push', n), ('sub',), ('store',)]
                    for j, v in enumerate(sv): out += [('push', A(v)), ('push', SP), ('load',)] + ([('push', j), ('add',)] if j else []) + [('load',), ('store',)]
                else:
                    s.savers.add(n)
                    for v in sv: out += [('push', A(v)), ('load',)]
                    out += [('call', '__save%d' % n), c, ('call', '__rest%d' % n)]
                    for v in reversed(sv): out += [('push', A(v)), ('swap',), ('store',)]
            else: out.append(c)
        return out

    def helpers(s):
        r = []
        SP = ('g', '__sp')
        for n in sorted(s.savers):
            c = []
            for j in range(n - 1, -1, -1): c += [('push', SP), ('load',)] + ([('push', j), ('add',)] if j else []) + [('swap',), ('store',)]
            c += [('push', SP), ('push', SP), ('load',), ('push', n), ('add',), ('store',), ('ret',)]
            r.append(('__save%d' % n, c))
            c = [('push', SP), ('push', SP), ('load',), ('push', n), ('sub',), ('store',)]
            for j in range(n): c += [('push', SP), ('load',)] + ([('push', j), ('add',)] if j else []) + [('load',)]
            r.append(('__rest%d' % n, c + [('ret',)]))
        for ar, ts in s.targets.items():
            s.code = []
            ids = [(s.fid[t], t) for t in ts]
            V = ('g', '__scratch')
            def go(l):
                if len(l) == 1: s.o('call', l[0][1]); s.o('ret'); return
                m = len(l) // 2; less = s.lab()
                s.o('push', V); s.o('load'); s.o('push', l[m][0]); s.o('sub'); s.o('jn', less)
                go(l[m:]); s.o('label', less); go(l[:m])
            s.o('push', V); s.o('swap'); s.o('store'); go(ids)
            # a call followed by a return is just a jump
            c, out = s.code, []
            for q in c:
                if q[0] == 'ret' and out and out[-1][0] == 'call': out[-1] = ('jmp', 'F' + out[-1][1])
                else: out.append(q)
            r.append(('__icall%d' % ar, out))
        return r

    def compile(s):
        p = s.p
        for g in ('__sp', '__thrown', '__exc', '__scratch'): p.globals[g] = len(p.globals)
        for c in ('__vars_end', '__arrays_end', '__shadow', '__shadow_end', '__heap'): p.consts.setdefault(c, ('array', c))
        shadow = p.consts.get('SHADOW_SIZE', 20000)
        s.analyse()
        s.savers, s.local_names = set(), []
        parts = []
        if p.strings and '__str' not in p.fns: raise Err('string literals need fn __str(buf, len)')
        for n in s.live:
            code = s.genfn(p.fns[n])
            if n in p.data:
                if code[-1][0] != 'ret': raise Err('data function did not end with ret')
                code = code[:-1]; v = p.data[n]
                for i in range(0, len(v), 3):
                    t = v[i:i + 3]
                    if len(t) < 3: t = t + [0] * (3 - len(t))
                    code += [('push', t[0] + (t[1] << 20) + (t[2] << 40)), ('call', '__unpack')]
                code += [('push', -len(v) % 3), ('sub',), ('ret',)]
            parts.append((n, code))
        if any(n in p.data for n in s.live):
            S = ('g', '__scratch'); c = [('push', S), ('swap',), ('store',)]
            for i in range(3):
                c += [('dup',), ('push', S), ('load',)] + ([('push', 1 << 20), ('mod',)] if i < 2 else []) + [('store',), ('push', 1), ('add',)]
                if i < 2: c += [('push', S), ('push', S), ('load',), ('push', 1 << 20), ('div',), ('store',)]
            parts.append(('__unpack', c + [('ret',)]))
        parts += s.helpers()
        # memory layout: globals, locals, string table, arrays, shadow stack, heap
        # the string literals are fed to __str in packed form
        addr, top = {}, 0
        for g in p.globals: addr['g', g] = top; top += 1
        for f, n in s.local_names: addr['l', f, n] = top; top += 1
        for k in range(len(p.strings)): addr['s', k] = top + k
        strbase = top; top += len(p.strings)
        addr['a', '__vars_end'] = top
        zero_end = top
        top += 64       # nothing lives here: a runner that keeps variables in registers can tell them from arrays
        for n, size in p.arrays: addr['a', n] = top; top += size
        litbuf = top; addr['a', '__arrays_end'] = top; top += 16384 if p.strings else 0
        addr['a', '__shadow'] = top; top += shadow; addr['a', '__shadow_end'] = top
        addr['a', '__heap'] = top
        start = []
        def P(*x): start.append(x)
        # zero variables and arrays
        ae = litbuf
        zl, ze = s.lab(), s.lab()
        P('push', ae); P('label', zl); P('push', 1); P('sub'); P('dup'); P('push', 0); P('store'); P('dup'); P('jz', ze); P('jmp', zl); P('label', ze); P('drop')
        P('push', addr['g', '__sp']); P('push', addr['a', '__shadow']); P('store')
        for n, v in p.inits: P('push', addr['g', n]); P('push', v); P('store')
        if p.strings:
            stream = []
            for t in p.strings:
                if len(t) >= 16384 or any(ord(c) > 127 for c in t): raise Err('bad string literal %r' % t[:20])
                stream += [len(t) // 128, len(t) % 128] + [ord(c) for c in t]
            # state: scratch cells in litbuf: 0 table pointer, 1 fill, 2 need; characters follow
            P('push', litbuf); P('push', strbase); P('store'); P('push', litbuf + 1); P('push', 0); P('store')
            for i in range(0, len(stream), 8):
                v = 0
                ch = stream[i:i + 8] + [0] * (8 - len(stream[i:i + 8]))
                for c in reversed(ch): v = v * 128 + c
                P('push', v); P('push', min(8, len(stream) - i)); P('call', '__feed')
            c = []
            def F(*x): c.append(x)
            loop, more, done, fin = s.lab(), s.lab(), s.lab(), s.lab()
            B = litbuf
            F('push', ('g', '__scratch')); F('swap'); F('store')
            F('label', loop); F('push', ('g', '__scratch')); F('load'); F('jz', done)
            F('push', ('g', '__scratch')); F('push', ('g', '__scratch')); F('load'); F('push', 1); F('sub'); F('store')
            # buf[3 + fill] = value % 128; fill += 1
            F('dup'); F('push', 128); F('mod'); F('push', B + 1); F('load'); F('push', B + 3); F('add'); F('swap'); F('store')
            F('push', B + 1); F('push', B + 1); F('load'); F('push', 1); F('add'); F('store'); F('push', 128); F('div')
            F('push', B + 1); F('load'); F('push', 2); F('sub'); F('jn', loop)
            # full when fill == 2 + length
            F('push', B + 1); F('load'); F('push', 2); F('sub'); F('push', B + 3); F('load'); F('push', 128); F('mul'); F('push', B + 4); F('load'); F('add'); F('sub'); F('jz', fin); F('jmp', loop)
            F('label', fin)
            F('push', ('g', '__scratch')); F('load')
            F('push', B); F('load'); F('push', B + 5); F('push', B + 1); F('load'); F('push', 2); F('sub'); F('call', '__str'); F('store')
            F('push', B); F('push', B); F('load'); F('push', 1); F('add'); F('store'); F('push', B + 1); F('push', 0); F('store')
            F('push', ('g', '__scratch')); F('swap'); F('store'); F('jmp', loop)
            F('label', done); F('drop'); F('ret')
            parts.append(('__feed', c))
        P('call', 'main'); P('end')
        parts.insert(0, ('__start', start))
        s.top = top
        return parts, addr

def tidy(code):
    """Remove unreachable code, needless jumps and unused labels."""
    while True:
        n = len(code)
        alias, first = {}, {}
        for i, c in enumerate(code):
            if c[0] == 'label':
                j = i
                while j < len(code) and code[j][0] == 'label': j += 1
                first[c[1]] = code[j - 1][1]
                if j < len(code) and code[j][0] == 'jmp' and code[j][1] != c[1]: alias[c[1]] = code[j][1]
        def res(l):
            seen = set()
            while l not in seen:
                seen.add(l)
                if l in alias: l = alias[l]
                else: l = first[l]; break
            return first.get(l, l)
        out, dead = [], False
        changed = False
        for c in code:
            if c[0] == 'label': dead = False
            if dead: continue
            if c[0] in ('jmp', 'jz', 'jn'):
                r = res(c[1])
                if r != c[1]: changed = True
                c = (c[0], r)
            out.append(c)
            if c[0] in ('jmp', 'ret', 'end'): dead = True
        used = {c[1] for c in out if c[0] in ('jmp', 'jz', 'jn')}
        res2 = []
        for i, c in enumerate(out):
            if c[0] == 'label' and c[1] not in used: continue
            if c[0] == 'jmp':
                j = i + 1
                hit = False
                while j < len(out) and out[j][0] == 'label':
                    if out[j][1] == c[1]: hit = True
                    j += 1
                if hit: continue
            if c[0] == 'drop' and res2 and res2[-1][0] == 'push': res2.pop(); continue
            res2.append(c)
        code = res2
        if len(code) == n and not changed: return code

WS = {'dup': ' \n ', 'swap': ' \n\t', 'drop': ' \n\n', 'add': '\t   ', 'sub': '\t  \t', 'mul': '\t  \n', 'div': '\t \t ', 'mod': '\t \t\t',
      'store': '\t\t ', 'load': '\t\t\t', 'ret': '\n\t\n', 'end': '\n\n\n', 'putc': '\t\n  ', 'putn': '\t\n \t', 'getc': '\t\n\t ', 'getn': '\t\n\t\t',
      'label': '\n  ', 'call': '\n \t', 'jmp': '\n \n', 'jz': '\n\t ', 'jn': '\n\t\t', 'push': '  '}

CASES = {}      # label -> values of the switch case that starts there, for the map file
def emit(parts, addr):
    count = {}
    for n, code in parts:
        for c in code:
            if c[0] == 'call': c = (c[0], 'F' + c[1])
            if c[0] in ('call', 'jmp', 'jz', 'jn'): count[c[1]] = count.get(c[1], 0) + 1
    names = {}
    # the most used labels get the shortest names: "", " ", "\t", "  ", ...
    for i, l in enumerate(sorted(count, key=lambda l: (-count[l], str(l)))): names[l] = bin(i + 1)[3:].replace('0', ' ').replace('1', '\t') + '\n'
    out, index, mp = [], 0, []
    cache = {}
    def num(v):
        r = cache.get(v)
        if r is None: r = cache[v] = ('\t' if v < 0 else ' ') + (bin(abs(v))[2:].replace('0', ' ').replace('1', '\t') if v else '') + '\n'
        return r
    for n, code in parts:
        mp.append((index, n))
        if 'F' + n in names: out.append(WS['label'] + names['F' + n]); index += 1
        for c in code:
            op = c[0]
            if op == 'push':
                v = c[1]
                out.append('  ' + num(addr[v] if isinstance(v, tuple) else v))
            elif op == 'call': out.append(WS[op] + names['F' + c[1]])
            elif op in ('label', 'jmp', 'jz', 'jn'):
                out.append(WS[op] + names[c[1]])
                if op == 'label' and c[1] in CASES: mp.append((index, '%s case %s' % (n, ' '.join(map(str, CASES[c[1]])))))
            else: out.append(WS[op])
            index += 1
    return ''.join(out), index, mp

def main():
    args, files, out, mapf = sys.argv[1:], [], None, None
    while args:
        a = args.pop(0)
        if a == '-o': out = args.pop(0)
        elif a == '-m': mapf = args.pop(0)
        else: files.append(a)
    if not out or not files: print(__doc__); sys.exit(2)
    t = time.time()
    try:
        p = Program()
        for c in ('__vars_end', '__arrays_end', '__shadow', '__shadow_end', '__heap'): p.consts[c] = ('array', c)
        p.globals['__null'] = 0; p.globals['__sp'] = 1
        for f in files: Parser(p, lex(open(f).read(), f)).top()
        c = Compiler(p)
        parts, addr = c.compile()
        text, n, mp = emit(parts, addr)
    except Err as e:
        print(e, file=sys.stderr); sys.exit(1)
    with open(out, 'w', newline='') as h: h.write(text)
    if mapf:
        with open(mapf, 'w') as h:
            h.writelines('%d %s\n' % m for m in mp)
            h.writelines('@%d %s\n' % (v, '.'.join(map(str, k))) for k, v in addr.items())
    if c.dead: print('unused: ' + ' '.join(c.dead), file=sys.stderr)
    print('%s: %d instructions, %d bytes, heap starts at %d (%.1fs)' % (out, n, len(text), c.top, time.time() - t), file=sys.stderr)
if __name__ == '__main__':
    # sets of names are walked in hash order: fix it, so that the same source always gives the same file
    if os.environ.get('PYTHONHASHSEED') != '0': os.execve(sys.executable, [sys.executable] + sys.argv, dict(os.environ, PYTHONHASHSEED='0'))
    main()
