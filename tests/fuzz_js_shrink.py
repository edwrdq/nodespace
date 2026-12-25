#!/usr/bin/env python3
"""Shrinks a program that prints something else in node: fuzz_js_shrink.py FILE... Removes lines, then parts between brackets or separators."""
import concurrent.futures as cf, os, re, subprocess, sys
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def out(cmd, p):
    try: return subprocess.run(cmd, input=p, capture_output=True, timeout=5).stdout.decode('utf-8', 'replace').rstrip('\n')
    except subprocess.TimeoutExpired: return 'TIMEOUT'
RUN = "const vm=require('vm');process.on('unhandledRejection',()=>{});const o=[];try{vm.runInContext(require('fs').readFileSync(0,'utf8'),vm.createContext(Object.defineProperty({},'console',{value:{log:(...a)=>o.push(a.join(' '))}})),{timeout:2000})}catch(e){o.push(e&&e.code==='ERR_SCRIPT_EXECUTION_TIMEOUT'?'TIMEOUT':'Uncaught '+(e&&e.name))}setImmediate(()=>console.log(o.join('\\n')))"
def differs(p):
    b = p.encode('utf-8', 'replace'); a = out(['env', 'TZ=UTC', 'node', '-e', RUN], b)
    if 'SyntaxError' in a or 'TIMEOUT' in a: return False
    e = re.split(r'^\(in promise\)', out(['build/wsrun', '--time', '5', os.environ.get('ENGINE', 'engine.ws')], b + b'\0'), maxsplit=1, flags=re.M)[0].rstrip('\n')
    return a != re.sub(r'^Uncaught (\w+).*', r'Uncaught \1', e, flags=re.M)
def pieces(s):
    # every balanced bracket group, statement and list item, longest first
    st, r = [], set()
    for i, c in enumerate(s):
        if c in '([{': st.append((i, i + 1))
        elif c in ',;' and st: a, b = st[-1]; r.add((b, i + 1)); r.add((b - 1, i)); st[-1] = (a, i + 1)
        elif c == ';': r.add((s.rfind('\n', 0, i) + 1, i + 1))
        elif c in ')]}' and st: a, b = st.pop(); r.add((a, i + 1)); r.add((b, i)); r.add((a + 1, i))
    for m in re.finditer(r'\b(if|for|while|switch|try|catch|finally|else|do|static|get|set|async|function\*?|new|delete|typeof|void|yield|await)\b ?|\w+\(|[-+*/%&|^<>=?!]+|\.{3}|\w+: ', s): r.add(m.span())
    return sorted(r, key=lambda x: x[0] - x[1])
def shrink(f):
    s = open(f).read(); i = s.index('let g0 ='); head, body = s[:i], s[i:]
    if not differs(head + body): return f + ': no difference'
    again = True
    while again:
        again = False
        for a, b in pieces(body):
            if b > len(body): break
            for r in (['', '0'] if body[a:b] != '0' else ['']):
                t = body[:a] + r + body[b:]
                if len(t) < len(body) and differs(head + t): body = t; again = True; break
            if again: break
    return f + '\n' + body
with cf.ThreadPoolExecutor(8) as ex:
    for r in cf.as_completed([ex.submit(shrink, f) for f in sys.argv[1:]]): print(r.result(), flush=True)
