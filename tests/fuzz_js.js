// Writes random JavaScript programs for tests/fuzz_js.py. node fuzz_js.js SEED COUNT prints a JSON array of programs.
// Every loop is bounded and every program catches its errors, so that all of them end by themselves.
let seed = +process.argv[2] * 7919 + 13;
const rnd = n => { seed = (seed * 48271) % 2147483647; return seed % n; }, pick = a => a[rnd(a.length)], maybe = (n, s) => rnd(n) ? '' : s;
const many = (n, f, sep = ', ') => Array.from({ length: rnd(n + 1) }, f).join(sep);
let depth, scopes, fnKind, loops, names, labels, inClass;
const NUM = ['0', '-0', '1', '-1', '2', '3', '7', '10', '0.5', '-1.5', '1e21', '1e-7', 'NaN', 'Infinity', '-Infinity', '4294967296', '2147483647', '-2147483648', '9007199254740991', '0.1', '255', '1e3'];
const STR = ["''", "'a'", "'b'", "'abc'", "'0'", "'1'", "'-1'", "'1.5'", "' 12 '", "'x,y,z'", "'length'", "'\\u00e9'", "'\\ud83d\\ude00'", "'NaN'", "'toString'", "'Hello World'", '"it\'s"', '`t\\n`'];
const KEYS = ['a', 'b', 'c', 'x', 'y', 'length', '0', '1', 'name', 'value'], BIN = ['+', '-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>', '>>>', '<', '>', '<=', '>=', '==', '!=', '===', '!==', '&&', '||', '+', '+', '-', '*'];
const ASG = ['=', '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=', '<<=', '>>=', '>>>=', '&&=', '||=', '??=', '=', '+=', '='];
const vars = k => scopes.flatMap(s => s.filter(v => !k || v.kind === k)), use = () => { const v = vars(); return v.length ? pick(v).name : 'g0'; };
const target = () => { const v = vars().filter(v => v.kind !== 'const' && v.kind !== 'loop' && v.kind !== 'class'); return v.length ? pick(v).name : 'g0'; };
const fresh = (kind, p = 'v') => { const name = p + names++; scopes[scopes.length - 1].push({ name, kind }); return name; };
const inner = f => { scopes.push([]); try { return f(); } finally { scopes.pop(); } };
const lit = () => rnd(9) < 4 ? pick(NUM) : rnd(3) ? pick(STR) : pick(['null', 'undefined', 'true', 'false', '5n', '-3n', '[]', '{}', '/a+/g']);
const lit0 = () => { const l = lit(); return l === '{}' ? '({})' : l; };
const num = () => rnd(3) ? pick(NUM) : `(+${use()})`;
const key = () => rnd(4) ? pick(KEYS) : pick(['a', 'b']);
const member = () => rnd(3) ? `.${pick(KEYS.filter(k => isNaN(k)))}` : `[${rnd(2) ? "'" + key() + "'" : expr()}]`;
const params = () => { const r = []; for (let i = rnd(4); i > 0; i--) { const k = rnd(8); if (k === 0) r.push(pattern('let')); else if (k === 1) r.push(`${fresh('let', 'p')} = ${expr()}`); else r.push(fresh('let', 'p')); } if (!rnd(6)) r.push('...' + fresh('let', 'r')); return r.join(', '); };
function pattern(kind) {
  const d = () => maybe(3, ` = ${expr()}`);
  if (rnd(2)) { const r = Array.from({ length: rnd(4) }, () => rnd(6) ? (rnd(6) || depth <= 0 ? fresh(kind) : (depth--, pattern(kind))) + d() : ''); if (!rnd(4)) r.push('...' + fresh(kind)); return `[${r.join(', ')}]`; }
  return `{ ${many(3, () => { const k = pick(['a', 'b', 'c', 'x', 'length']); return rnd(5) ? `${k}: ${fresh(kind)}${d()}` : `['${k}']: ${fresh(kind)}${d()}`; })} }`;
}
function body(kind) {
  const old = [fnKind, loops, labels]; fnKind = kind; loops = 0; labels = [];
  try { return `{ ${many(3, () => stmt(), ' ')} ${rnd(3) ? `return ${expr()};` : ''} }`; } finally { [fnKind, loops, labels] = old; }
}
function func() {
  return inner(() => {
    const k = rnd(8); depth -= 2;
    try {
      if (k < 3) { const p = params(); const old = fnKind; fnKind = old === 'gen' ? 'arrow' : old === 'async' ? 'arrow' : fnKind; try { return `((${p}) => ${rnd(2) ? `(${expr()})` : body('arrow')})`; } finally { fnKind = old; } }
      if (k === 3) return `(function* (${params()}) ${body('gen')})`;
      return `(function ${maybe(3, 'f' + rnd(5))}(${params()}) { if (budget-- < 0) return; ${body('fn').slice(1)})`;
    } finally { depth += 2; }
  });
}
function object() {
  const acc = rnd(2);           // V8 orders keys wrongly when a literal has both a spread and an accessor
  return `({ ${many(4, () => { const k = rnd(12);
    if (k === 0 && !acc) return `...${expr()}`; if (k === 1 && acc) return `get ${key()}() { return ${inner(() => expr())}; }`; if (k === 2 && acc) return `set ${key()}(q) { ${inner(() => `log('set', q);`)} }`;
    if (k === 3) return `[${expr()}]: ${expr()}`; if (k === 4) return `${key()}(${inner(() => { depth--; const p = params(), b = body('fn'); depth++; return p + ') ' + b; })}`; if (k === 5) return `__proto__: ${rnd(2) ? 'null' : expr()}`;
    return `${key()}: ${expr()}`; }).replace(/(__proto__: .*?)__proto__:/g, '$1a:')} })`;
}
const CB = ['map', 'filter', 'some', 'every', 'find', 'findIndex', 'forEach', 'flatMap', 'findLast'], AM = ['join', 'slice', 'concat', 'indexOf', 'includes', 'reverse', 'push', 'pop', 'shift', 'unshift', 'splice', 'at', 'flat', 'fill', 'lastIndexOf', 'toReversed', 'with', 'toSpliced', 'keys', 'entries', 'copyWithin'];
const SM = ['slice', 'charAt', 'charCodeAt', 'indexOf', 'split', 'replace', 'toUpperCase', 'trim', 'padStart', 'repeat2', 'concat', 'includes', 'substring', 'at', 'startsWith', 'match', 'search', 'lastIndexOf', 'substr', 'replaceAll', 'codePointAt', 'normalize'];
const GL = ['String', 'Number', 'Boolean', 'Array.isArray', 'Object.keys', 'Object.entries', 'JSON.stringify', 'parseInt', 'parseFloat', 'isNaN', 'Math.floor', 'Math.max', 'Math.abs', 'Math.round', 'Math.sign', 'Array.of', 'Array.from', 'Object.assign', 'Object.freeze', 'Object.values', 'Number.isInteger', 'Symbol', 'BigInt', 'Object', 'Object.getOwnPropertyNames', 'Math.trunc', 'Object.is', 'Reflect.ownKeys', 'Array', 'String.fromCharCode', 'Object.fromEntries', 'new Set', 'new Map', 'new Array', 'new Object', 'new Number', 'new String', 'new Error', 'Uint8Array.of', 'new Date', 'encodeURIComponent', 'Object.getPrototypeOf', 'structuredText'];
// ---- a second set of expressions: protocols, proxies, descriptors, regular expressions, sorting ----
const REP = () => pick(['a', 'b', '\\d', '\\w', '.', '[a-c]', '[^a]', '\\s', '(?:ab|c)', '(a|b)', '(?<n>\\w)', 'x', '^', '$', '\\b', '(?=b)', '(?!a)', '(?<=a)', '(?<!b)', '\\1', '\\W', '\\p{L}', '\\u{61}']) + pick(['', '', '', '*', '+', '?', '{1,2}', '*?', '+?', '??']);
const regex = () => { for (;;) { const s = Array.from({ length: 1 + rnd(4) }, REP).join(''), f = maybe(2, 'g') + maybe(3, 'i') + maybe(5, 'm') + maybe(5, 's') + maybe(3, 'u') + maybe(6, 'y') + maybe(6, 'd'); try { new RegExp(s, f); return `/${s}/${f}`; } catch {} } };
const text = () => rnd(3) ? "'" + Array.from({ length: rnd(9) }, () => pick(['a', 'b', 'c', 'ab', 'x', '1', '22', ' ', 'A', 'B', '-', '\\n', '\u00e9', '\ud83d\ude00'])).join('') + "'" : `String(${use()})`;
const trap = () => pick(['get(t, k, r) { log("get", String(k)); return Reflect.get(t, k); }', 'has(t, k) { log("has", String(k)); return k in t; }', 'set(t, k, v) { log("set", String(k)); t[k] = v; return true; }', 'ownKeys(t) { log("ownKeys"); return Reflect.ownKeys(t); }', 'deleteProperty(t, k) { log("delete", String(k)); return delete t[k]; }', 'getOwnPropertyDescriptor(t, k) { log("gopd", String(k)); return Reflect.getOwnPropertyDescriptor(t, k); }', 'defineProperty(t, k, d) { log("define", String(k), d); return Reflect.defineProperty(t, k, d); }', 'getPrototypeOf(t) { log("proto"); return Array.prototype; }', 'apply(t, th, a) { log("apply", a); return 1; }']);
const desc = () => `{ ${many(4, () => pick([`value: ${small()}`, 'writable: true', 'enumerable: true', 'configurable: true', 'writable: false', 'enumerable: false', 'get() { log("getter"); return 7; }', 'set(q) { log("setter", q); }']))} }`;
const hint = () => pick(['valueOf() { log("valueOf"); return ' + small() + '; }', 'toString() { log("toString"); return ' + small() + '; }', '[Symbol.toPrimitive](h) { log("prim", h); return ' + small() + '; }', '[Symbol.toStringTag]: "Tag"', 'toJSON(k) { return [k, 1]; }', '[Symbol.isConcatSpreadable]: true, length: 2, 0: 5', 'length: 3, 1: "q"', '[Symbol.hasInstance](v) { log("inst"); return v === 1; }']);
const iterator = () => `({ i: 0, [Symbol.iterator]() { log('iter'); return this; }, next(v) { log('next', v); return { value: this.i++, done: this.i > ${rnd(5)} }; }${maybe(2, ", return(v) { log('return', v); return {}; }")}${maybe(3, ", throw(v) { log('throw'); return { done: true }; }")} })`;
const cmp = () => pick(['', '(a, b) => a - b', '(a, b) => b - a', '(a, b) => (a > b) - (a < b)', '(a, b) => String(a).length - String(b).length', '() => 0', 'undefined']);
const setx = () => `new Set([${many(5, () => pick(['1', '2', '3', "'a'", 'NaN', '0', '-0', 'null', use()]))}])`, arr = () => `[${many(5, () => rnd(7) ? small() : '')}]`;
function hard() {
  switch (rnd(46)) {
    case 0: return `[...${iterator()}]`; case 1: return `Array.from(${iterator()}, (v, i) => v + i)`; case 2: return `((() => { const [a, , b = ${small()}, ...c] = ${iterator()}; return [a, b, c]; })())`; case 3: return `((() => { for (const q of ${iterator()}) { if (q > ${rnd(3)}) ${pick(['break', 'return q', 'throw q'])}; } })())`;
    case 4: case 5: case 6: { const p = `new Proxy(${pick([arr(), object(), '(function (a, b) { "use strict"; })'])}, { ${trap()}, ${trap()} })`; return `((p => { ${many(3, () => pick([`log(p.${pick(['a', 'length', 'b'])});`, 'p.a = 1;', 'log("b" in p);', 'log(Object.keys(p));', 'delete p.a;', 'log({ ...p });', 'log(JSON.stringify(p));', 'log(p instanceof Array);', 'for (const k in p) log(k);', 'log(Array.isArray(p));', 'log(typeof p);', 'log(Array.prototype.concat.call([], p));', 'p.length = 1;', 'log(Object.isFrozen(p));', 'log(Object.entries(p));', 'log(Array.prototype.indexOf.call(p, 1));']), ' ')} return p; })(${p}))`.replace('return p;', 'return typeof p;'); }
    case 7: case 8: return `((o => { ${many(4, () => pick([`Object.defineProperty(o, '${key()}', ${desc()});`, `o.${pick(['a', 'b', 'x'])} = ${small()};`, `log(delete o.${pick(['a', 'b', 'x'])});`, `log(Object.getOwnPropertyDescriptors(o));`, 'Object.freeze(o);', 'log(Object.isSealed(o));', `o.length = ${small()};`, `log(Reflect.defineProperty(o, '${key()}', ${desc()}));`, `log(Reflect.set(o, '${key()}', ${small()}));`]), ' ')} return o; })(${rnd(2) ? arr() : object()}))`;
    case 9: case 10: case 11: return `${text()}.${pick(['match', 'search', 'split'])}(${regex()})`; case 12: case 13: return `${text()}.replace(${regex()}, ${pick(["'[$&]'", "'$1-'", '"$`|"', "(...a) => a.length", "(m, i) => { log(m, i); return m + m; }", "'$<n>'", "'$$'"])})`; case 14: { return `((r => [${many(3, () => pick([`r.exec(${text()})`, `r.test(${text()})`, 'r.lastIndex', 'r.flags', 'String(r)']))}])(${regex()}))`; }
    case 15: return `[...${text()}.matchAll(${regex().replace(/\/(\w*)$/, (m, f) => '/' + f.replace('g', '') + 'g')})]`; case 16: case 17: return `${arr()}.sort(${cmp()})`; case 18: return `${arr()}.toSorted(${cmp()})`; case 19: return `Object.groupBy(${arr()}, x => typeof x)`;
    case 20: return `((s, ...v) => [s, s.raw, v])\`a\${${expr()}}\\n\${${small()}}\``; case 21: return `(({ ${hint()} }) ${pick(BIN.filter(o => o !== '**'))} ${rnd(2) ? small() : `({ ${hint()} })`})`; case 22: return `\`\${{ ${hint()}, ${hint()} }}\``; case 23: return `[${small()}].concat({ ${hint()} }, ${arr()})`;
    case 24: return `JSON.stringify(${rnd(2) ? object() : expr()}, ${pick(['null', "['a', 'b', 0]", '(k, v) => (log(k), v)', '(k, v) => typeof v === "number" ? v + 1 : v'])}, ${pick(['0', '2', "'--'", "''"])})`; case 25: return `JSON.parse(${pick(["'[1,2,{\"a\":3}]'", "'{\"b\":[true,null],\"__proto__\":1}'", "' 1e3 '", "'[1,]'", "'\"\\\\u0041\"'", text()])}, ${pick(['undefined', '(k, v) => (log(k, v), v)', '(k, v) => k === "a" ? undefined : v'])})`;
    case 26: return `(${num()}).${pick(['toFixed(2)', 'toString(2)', 'toPrecision(3)', 'toExponential(1)', 'toString(36)', 'toFixed(0)', 'toLocaleString()'])}`; case 27: return `new Date(${rnd(3) ? rnd(1e9) * 1000 + rnd(999) : `${1990 + rnd(40)}, ${rnd(14)}, ${rnd(33)}, ${rnd(25)}`}).${pick(['toISOString()', 'getDay()', 'setMonth(13)', 'getTime()', 'toString()', 'toUTCString()', 'setDate(0)', 'toJSON()', 'toLocaleDateString()', 'getTimezoneOffset()'])}`;
    case 28: return `${setx()}.${pick(['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom'])}(${setx()})`; case 29: return `((m => { ${many(3, () => `m.${pick([`set(${small()}, ${small()})`, `delete(${small()})`, `has(${small()})`, 'forEach((v, k) => log(k, v))'])};`, ' ')} return [...m]; })(new Map([[1, 2], ['a', ${small()}], [NaN, 0]])))`;
    case 30: return `new ${pick(['Uint8Array', 'Int16Array', 'Float32Array', 'Uint8ClampedArray', 'Float64Array', 'Int32Array'])}([${many(4, () => pick(NUM))}]).${pick(['map(x => x * 2)', 'join()', 'subarray(1)', 'fill(300)', 'sort()', 'reverse()', 'slice(-2)', 'at(-1)', 'with(0, 5)', 'indexOf(1)', 'toString()'])}`; case 31: return `new DataView(new ArrayBuffer(16)).${pick(['getFloat64(1)', 'getInt16(20)', 'setInt8(1, 300)', 'byteLength', 'getBigInt64(0, true)'])}`;
    case 32: return `((0, eval)(${JSON.stringify(rnd(2) ? '1;' + pick(['var ev = 2; ev', 'if (1) { 5 }', '(', 'typeof ev', 'let q = 1; q']) : 'typeof g0')}))`; case 33: return `(eval(${JSON.stringify(expr())}))`.replace(/\byield\b|\bawait\b|\bnew\.target\b/g, 'typeof'); case 34: return `((g => [${many(4, () => pick(['g.next(1)', 'g.return(2)', 'g.next()', "(() => { try { return g.throw(3); } catch (e) { return ['thrown', e]; } })()"]))}])((function* () { try { const a = yield 1; log(a); yield* [5, 6]; return 9; } ${pick(['catch (e) { log(e); yield 7; }', 'finally { log("fin"); yield 8; }', 'finally { return 4; }', 'catch { }'])} })()))`;
    case 35: return `((o => ${pick(['o?.a?.b?.c', 'o.a?.[0]', 'o?.["a"](1)', 'delete o?.a', 'o.zz?.(log(1))', '(o?.a).b', 'o.a?.b.c.d', 'o?.a++' === '' ? '' : 'o.b ??= 5'])})(${pick(['null', '{ a: null }', '{ a: { b: {} } }', '{ a: [1] }', '{ a() { return this === undefined; } }'])}))`; case 36: return `Reflect.${pick(['ownKeys(', 'getPrototypeOf(', 'isExtensible('])}${rnd(2) ? object() : arr()})`;
    case 37: return `Reflect.construct(${pick(['Array', 'Object', 'Date', 'function () { return new.target; }', 'class { x = 1; }', 'Set'])}, [${pick(['3', '1, 2', ''])}], ${pick(['Array', 'Object', 'Map', 'class Q {}'])})`; case 38: return `(({ a: ${target()}, b: [${target()} = ${small()}] = [], ...${target()} } = ${object()}))`; case 39: return `([${target()}, ${target()} = 2, ...${target()}] = ${rnd(2) ? iter() : arr()})`;
    case 40: return `((a => { a.length = ${rnd(6)}; ${pick(['a[7] = 1;', 'delete a[0];', 'a.push(1, 2);', 'a.unshift(0);', 'a.splice(1, 1);', 'a.copyWithin(0, 1);', 'a.reverse();'])} log(1 in a, a.length); return a; })(${arr()}))`; case 41: return `${arr()}.${pick(['reduce((a, b) => a + b)', 'reduceRight((a, b) => [a, b])', 'flat(2)', 'lastIndexOf(1)', 'includes(NaN)', 'findLastIndex(x => x)', 'join(null)', 'entries().toArray()', 'values().map(x => x + 1).take(2).toArray()', 'values().drop(1).filter(x => x).toArray()', 'keys().flatMap(x => [x, x]).toArray()'])}`;
    case 42: return `(function () { arguments[0] = 9; ${pick(['', "'use strict';"]) && ''} return [arguments.length, ...arguments, typeof arguments]; })(${many(3, small)})`; case 43: return `((a, b = () => a) => { var a = 5; return [a, b()]; })(${small()})`; case 44: return `Object.getOwnPropertyNames(${pick(['function (a, b) {}', '(a) => 1', 'class { static x = 1; static m() {} }', 'async () => {}', 'function* () {}', "'abc'", '[1, , 2]', '/a/g'])}).filter(k => k !== 'caller' && k !== 'arguments').join()`;
    default: return `[${text()}.${pick(['normalize("NFD").length', 'padEnd(9, "xy")', 'at(-2)', 'isWellFormed()', 'toLowerCase()', 'split("")', 'trimEnd()', 'lastIndexOf("a")', 'localeCompare("b")', 'anchor("q")', 'codePointAt(1)'])}, encodeURIComponent(${text()}), escape(${text()})]`;
  }
}
function promise() {
  const v = () => rnd(3) ? small() : rnd(2) ? `Promise.reject(${small()})` : `{ then(f, r) { log('then'); ${pick(['f(1)', 'r(2)', 'throw 3', 'f(4); r(5)'])}; } }`;
  const base = () => pick([`Promise.resolve(${v()})`, `Promise.reject(${small()})`, `new Promise((f, r) => { log('exec'); ${pick(['f', 'r'])}(${v()}); })`, `Promise.${pick(['all', 'race', 'allSettled', 'any'])}([${many(3, v)}])`, `(async () => { ${many(2, () => `log(await ${v()});`, ' ')} return ${v()}; })()`, `(async () => { const r = []; for await (const q of ${rnd(2) ? `[${many(3, v)}]` : `(async function* () { ${many(3, () => `yield ${v()};`, ' ')} })()`}) { r.push(q); if (r.length > ${rnd(4)}) break; } return r; })()`]);
  let s = base(); for (let i = rnd(4); i > 0; i--) s += pick([`.then(x => { log('ok', x); return ${v()}; })`, `.catch(e => { log('err', msg(e)); return ${v()}; })`, `.finally(() => { log('fin'); ${maybe(3, 'throw 1;')} })`, '.then(1, 2)']);
  return s + `.then(x => log('end', x), e => log('fail', msg(e)));`;
}
// classes with private members, accessors, static blocks and super, used right away
const LONG = 'aVeryLongNameThatIsPutTogetherFromManyParts';
function classy() {
  const pr = Array.from({ length: 1 + rnd(3) }, (_, i) => ({ n: '#' + (rnd(2) ? LONG : 'p') + i, k: pick(['field', 'field', 'method', 'get', 'getset', 'gen', 'async', 'static', 'smethod']) }));
  const me = () => pick(pr), S = x => x.k[0] === 's', T = x => S(x) ? 'A' : 'this', v = () => rnd(2) ? small() : `this.${pick(['x', 'y', 'a'])}`;
  const act = () => { const x = me(), t = rnd(9) ? T(x) : pick(['A', 'this', 'other']);
    return pick([`log(${t}.${x.n});`, `log(typeof ${t}.${x.n});`, `${t}.${x.n} = ${v()};`, `${t}.${x.n} += 1;`, `${t}.${x.n}++;`, `log(${x.n} in ${pick(['this', 'other', 'A', '{}', 'Object(1)'])});`, `log(${t}.${x.n}?.(${small()}));`, `${t}.${x.n} ??= 5;`, `[${t}.${x.n}] = [${small()}];`, `({ a: ${t}.${x.n} = 3 } = {});`, `log(${t}?.${x.n});`, `log([...${t}.${x.n}(2)]);`, `delete this.a;`, `this.x = ${small()};`, `log(super.${pick(['x', 'm', 'g', 'toString'])});`, `super.${pick(['x', 'g'])} = ${small()};`, `log(super.m?.(${small()}));`, `(() => { log(this.x, super.g); })();`, `log(${t}.${x.n}\`a\${1}\`);`]); };
  const safe = f => `try { ${f()} } catch (e) { log(msg(e)); }`, acts = n => many(n, () => safe(act), ' ');
  const mem = x => { switch (x.k) { case 'field': return `${x.n} = ${v()};`; case 'method': return `${x.n}(a) { return [a, this.x]; }`; case 'get': return `get ${x.n}() { return ${v()}; }`; case 'getset': return `get ${x.n}() { return this.y; } set ${x.n}(q) { log('priv set', q); this.y = q; }`; case 'gen': return `*${x.n}(a) { yield a; yield this.x; }`; case 'async': return `async ${x.n}() { return this.x; }`; case 'static': return `static ${x.n} = ${small()};`; default: return `static ${x.n}(a) { return a; }`; } };
  const pub = () => pick([`x = ${small()};`, `y;`, `['a' + 1] = 2;`, `static s = ${small()};`, `get g() { return ${v()}; }`, `set g(q) { log('set g', q); }`, `static { ${acts(2).replace(/this\.(x|y|a)/g, 'A.s')} }`, `accessorLike = () => this.x;`, `static async *ag() { yield 1; yield* [2, 3]; }`, `'quoted name'() { return new.target; }`, `static get [Symbol.species]() { return Array; }`]);
  const parent = pick(['', '', ' extends B', ' extends B', ' extends (class { constructor() { this.x = "p"; return this; } m() { return "pm"; } })', ' extends Array', ' extends null']), sup = parent ? `super(${small()});` : '';
  return `((() => { class B { constructor(q) { log('B', q, new.target === B); this.b = q; } m(q) { return ['m', q, this.x]; } get g() { return 'bg'; } set g(q) { log('B set', q); } static m() { return 'sm'; } }
    class A${parent} { ${pr.map(mem).sort(() => 0).join(' ')} ${many(3, pub, ' ')} ${rnd(2) ? `constructor(...z) { ${rnd(8) ? sup : ''} ${acts(2)} }` : ''} run(other) { ${acts(5)} return this; } static make() { return new this(${small()}); } }
    let a; try { a = new A(1); a.run(new A(2)); a.run({}); log(a.g, a.y, Object.keys(a)); ${pick(['log(A.make().run(a) === a);', 'A.prototype.run.call({ x: 1 }, a);', 'log(Object.getOwnPropertyNames(A.prototype));', 'log(A.name, A.length, new (class extends A { x = 9; })().x);', 'log(String(A).length);'])} } catch (e) { log(msg(e)); } return 1; })())`;
}
// names: hoisting, functions in blocks, closures of loops, with, eval, dead zones, arguments and parameters that share names
function naming() {
  const N = ['a', 'b', 'c', 'f'], n = () => pick(N), k = () => pick(['1', '2', "'s'", 'a', 'b', 'c', 'f', 'typeof a', 'typeof f', 'typeof b', 'a + 1']), T = s => `try { ${s} } catch (e) { log(msg(e)); }`;
  let d = 3; const fnb = () => `function ${n()}(${many(2, () => pick([n(), `${n()} = ${k()}`, '...c', '[b] = [1]', '{ c } = {}'])).replace(/\.\.\.c,/g, 'c,')}) { ${st(2)} return ${k()}; }`;
  const one = () => { if (--d < 0) { d++; return `log(typeof ${n()});`; } try { return pick([
    () => T(`log(${n()}, typeof ${n()});`), () => T(`log(typeof ${n()});`), () => `var ${n()} = ${k()};`, () => T(`${n()} = ${k()};`), () => `{ let ${n()} = ${pick(['1', "'l'", '[]'])}; ${st(2)} }`, () => `{ const ${n()} = 5; ${st(2)} }`, () => `{ ${fnb()} ${st(2)} }`, () => fnb(),
    () => `if (${pick(['1', '0'])}) { ${fnb()} }`, () => `if (${pick(['1', '0'])}) function ${n()}() { return 3; }`, () => T(`log(${n()}(1, 2));`), () => T(`log(${n()}?.name, String(${n()}).length);`), () => `switch (1) { case 0: let ${n()}; case 1: ${T(st(1))} ${rnd(2) ? fnb() : ''} }`,
    () => `var fs = []; for (let ${n()} = 0, i = 0; i < 3; i++) { ${rnd(2) ? 'i += 0;' : ''} fs.push(() => i); } log(fs.map(f => f()));`, () => { const v = n(); return `for (let ${v} = 0; ${v} < 2; ${v}++) { ${st(1)} setTimeout0(() => log(${v})); }`; }, () => `for (var ${n()} of [1, 2]) { ${st(1)} }`, () => `for (const ${n()} in { x: 1, y: 2 }) { ${st(1)} }`,
    () => T(`throw ${k()};`).replace('(e) { log(msg(e)); }', () => { const v = n(); return `(${v}) { ${rnd(2) ? `var ${v} = 7;` : ''} ${st(2)} }`; }), () => `with ({ ${n()}: 1, ${n()}: 'w' }) { ${st(2)} }`, () => T(`eval(${JSON.stringify(pick([`var ${n()} = 9;`, `let ${n()} = 9; log(typeof ${n()});`, `function ${n()}() { return 'ev'; }`, `${n()} = 4;`, `typeof ${n()}`, `'use strict'; var ${n()} = 1; typeof ${n()}`]))});`),
    () => T(`(0, eval)(${JSON.stringify(pick([`typeof ${n()}`, `var ge = 1; delete globalThis.ge`]))});`), () => T(`log(delete ${n()});`), () => T(`log((function ${n()}() { ${rnd(2) ? `${n()} = 1;` : ''} return typeof ${n()}; })());`), () => T(`log((${n()} => { ${st(1)} return ${k()}; })(6));`), () => T(`arguments[0] = 'arg'; log(arguments.length, a);`), () => `lab: { ${st(1)} if (${k()}) break lab; log('after'); }`,
    () => T(`log(((a, b = () => a, c = b()) => { ${rnd(2) ? 'var a;' : 'a = 2;'} return [a, b(), c]; })(1));`), () => T(`log([${n()}, ${n()}] = [${n()}, 3]);`), () => T(`({ ${n()}, x: ${n()} = 8 } = { a: 1, b: 2, c: undefined });`), () => T(`log(new.target === undefined, this === undefined, typeof this);`), () => `class ${pick(['K', 'a'])}${rnd(2) ? ' extends Object' : ''} { static q = ${T.length ? "typeof K" : ''}; }`,
  ])(); } finally { d++; } }, st = q => { let r = ''; for (let i = 1 + rnd(q); i > 0; i--) r += one() + ' '; return r; };
  for (let i = 0; i < 30; i++) { const src = `(function (${pick(['a', 'a, b', 'a, b = 2', '', 'a, ...c'])}) { ${st(7)} return typeof a; })(${many(3, small)})`.replace(/setTimeout0/g, 'later.push'); try { new Function('later', src); return `((() => { const later = []; const r = ${src}; later.forEach(f => f()); return r; })())`; } catch { } }
  return '0';
}
// generators driven step by step, async generators and for await
function driven() {
  const v = () => pick(['1', '2', "'s'", 'null', '[1, 2]']), y = a => pick([`yield ${v()};`, `log('got', yield ${v()});`, `yield* [${v()}, ${v()}];`, `yield* inner();`, `try { yield ${v()}; } catch (e) { log('c', msg(e)); yield 'caught'; }`, `try { yield ${v()}; } finally { log('fin'); ${pick(['', 'yield 8;', 'return 9;', ''])} }`, `for (const x of [1, 2]) { yield x; ${pick(['', 'continue;', 'break;', 'return x;'])} }`, `const [d${names}, e${names++}] = yield 'd';`, `throw ${v()};`, `return ${v()};`, `yield (yield 5) + 1;`, `log([yield, yield]);`, ...a ? [`log(await ${v()});`, `yield Promise.resolve(${v()});`, `yield Promise.reject(4);`, `yield* [Promise.resolve(3)];`, `for await (const z of [Promise.resolve(1), 2]) yield z;`, `await null;`, `return Promise.resolve(6);`] : []]);
  const a = !!rnd(2), w = a ? 'await ' : '', body = many(5, () => y(a), ' '), step = () => pick([`g.next(${v()})`, 'g.next()', `g.return(${v()})`, `g.throw(${v()})`, 'g.next()']);
  if (rnd(3)) { const s = Array.from({ length: 1 + rnd(5) }, () => `try { log(${w}${step()}); } catch (e) { log('threw', msg(e)); }`).join(' '), I = `${a && rnd(2) ? 'async ' : ''}function* inner() { try { const q = yield 'i1'; log('in', q); yield 'i2'; } finally { log('inner fin'); } return 'ir'; }`; return `((${a ? 'async ' : ''}() => { ${I} ${a ? 'async ' : ''}function* gen() { ${body} } const g = gen(); ${s} return 1; })())`; }
  return `((async () => { const r = []; async function* inner() { yield 1; return 2; } try { for await (const x of (async function* () { ${many(4, () => y(1), ' ')} })()) { r.push(x); if (r.length > ${rnd(6)}) ${pick(['break', 'return 0', 'throw 1'])}; } } catch (e) { log('out', msg(e)); } log(r); })())`;
}
// several async functions at once, with a counter of turns beside them: in which order do they go on?
function ordering() {
  let d = 3; const L = () => `log('${pick(['p', 'q', 'r', 's'])}${rnd(100)}');`, v = () => pick(['1', '1', 'Promise.resolve(2)', 'Promise.reject(3)', 'late(4)', '{ then(f) { log("then"); f(5); } }', '{ then(f, r) { r(6); } }', 'new Promise(f => f(late(7)))', 'af()', 'Promise.all([1, late(2)])', 'Promise.race([late(1), 2])', 'Promise.any([Promise.reject(1), late(2)])', 'Promise.allSettled([Promise.reject(1)])', 'undefined']);
  const it = () => pick(['[1, late(2)]', '[Promise.resolve(1), Promise.reject(2)]', 'ag()', 'ag()', 'sg()', 'sg()', 'ai', 'si', '[]']), wrap = f => { d--; try { return d < 0 ? L() : f(); } finally { d++; } };
  const st = (g, lp) => wrap(() => pick([L, L, () => `log(await ${v()});`, () => `await ${v()};`, () => `try { ${sts(g, lp)} } catch (e) { log('c', msg(e)); ${pick(['', 'return e;', 'await 0;'])} }`, () => `try { ${sts(g, lp)} } finally { ${pick(['log("f");', 'await 1;', 'await late(1); log("f");', L()])} }`, () => `for await (const x of ${it()}) { log(x); ${sts(g, 1)} }`, () => `for (const x of ${pick(['[1, 2]', 'sg()', 'si'])}) { ${sts(g, 1)} }`, () => `return ${v()};`, () => `throw ${rnd(20)};`,
    () => lp ? pick(['break;', 'continue;', 'break;']) : L(), ...g ? [() => `yield ${v()};`, () => `log('y', yield ${v()});`, () => `yield* ${it()};`, () => `return yield ${v()};`] : [() => `return await ${v()};`]])()), sts = (g, lp) => { let r = ''; for (let i = 1 + rnd(3); i > 0; i--) r += st(g, lp) + ' '; return r; };
  const use = () => pick([() => `af().then(x => log('ok', x), e => log('no', msg(e)));`, () => `(async () => { ${sts(0, 0)} })().then(x => log('ok', x), e => log('no', msg(e)));`, () => `(async () => { ${sts(0, 0)} })().finally(() => { log('fin'); ${pick(['', 'throw 1;', `return ${v()};`])} }).then(x => log('ok', x), e => log('no', msg(e)));`, () => `{ const g = ag(); ${many(4, () => `g.${pick([`next(${v()})`, `next(${v()})`, 'return(late(5))', 'return(7)', `throw(${rnd(9)})`])}.then(x => log('g', x), e => log('ge', msg(e)));`, ' ')} }`, () => `Promise.resolve(${v()}).then(x => { log(x); return ${v()}; }).then(x => log('ok', x), e => log('no', msg(e)));`])();
  return `((() => { const late = x => new Promise(f => Promise.resolve().then(() => { log('late', x); f(x); })); let turns = 0; const turn = () => { if (turns++ < 14) { log('.' + turns); Promise.resolve().then(turn); } };
    const mk = (a) => ({ i: 0, [a ? Symbol.asyncIterator : Symbol.iterator]() { return this; }, next(...z) { log('next', z.length); const r = { value: this.i, done: this.i++ > 2 }; return a ? Promise.resolve(r) : r; }, ${maybe(3, "return(...z) { log('ret', z.length); return " + pick(['{}', '{ done: true, value: 5 }', '5']) + "; }")} }), ai = mk(1), si = mk(0);
    let calls = 0; async function af() { if (calls++ > 3) return 'deep'; ${sts(0, 0)} } async function* ag() { if (calls++ > 3) return 'deep'; ${sts(1, 0)} } function* sg() { try { yield 1; yield late(2); yield Promise.reject(3); } finally { log('sg fin'); } } turn(); ${use()} ${rnd(2) ? use() : ''} return 0; })())`;
}
// ways out: return, break, continue and throw through loops with iterators, labels, finally blocks, using and patterns
function leaving() {
  let d = 4, k = 0; const kind = pick(['', '', '*', 'async ', 'async *']), gen = kind.includes('*'), as = kind.includes('async');
  const wrap = f => { d--; try { return d < 0 ? `log(${k++});` : f(); } finally { d++; } }, body = (lp, sw, lb, n = 2) => { let r = ''; for (let i = 1 + rnd(n); i > 0; i--) r += st(lp, sw, lb) + ' '; return `{ ${r}}`; };
  const it = () => `it(${k++}, ${pick(['', '', '"throw"', '"bad"', '"none"', '"nextthrow"'])})`, dis = () => `res(${k++}${maybe(3, ', 1')})`;
  const out = (lp, sw, lb) => pick([`return ${pick([k++, `log(${k++})`, as ? 'await 1' : '1', gen ? 'yield 3' : '2'])};`, `throw ${k++};`, lp ? 'break;' : `return;`, lp ? 'continue;' : sw ? 'break;' : `throw ${k++};`, ...lb.map(l => `break ${l};`), ...lb.filter(l => l[0] === 'L').map(l => `continue ${l};`)]);
  const cond = () => pick(['n++ % 2', 'n++ % 3 === 1', 'n++ < 2', '1', '1']);
  const st = (lp, sw, lb) => wrap(() => pick([() => `log(${k++});`, () => `if (${cond()}) ${out(lp, sw, lb)}`, () => `if (${cond()}) ${out(lp, sw, lb)}`, () => out(lp, sw, lb),
    () => `for (const x${k} of ${it()}) ${body(1, 0, lb)}`, () => { const l = 'L' + k++; return `${l}: for (${pick(['const y', 'var y', '[z]', 'o.p', 'const [y = log("dflt")]', 'let { y }'])} of ${it()}) ${body(1, 0, [...lb, l])}`; }, () => { const l = 'B' + k++; return `${l}: ${body(lp, sw, [...lb, l])}`; },
    () => `try ${body(lp, sw, lb)} catch (e) ${body(lp, sw, lb).replace('{', '{ log("c", msg(e)); ')}`, () => `try ${body(lp, sw, lb)} catch (e) ${body(lp, sw, lb).replace('{', '{ log("c", msg(e)); ')} finally ${body(lp, sw, lb)}`, () => `try ${body(lp, sw, lb)} finally ${body(lp, sw, lb)}`, () => `switch (${cond()}) { case true: ${st(lp, 1, lb)} case 1: ${st(lp, 1, lb)} default: ${st(lp, 1, lb)} }`,
    () => `for (let i = 0; i < 2; i++) ${body(1, 0, lb)}`, () => `{ using u${k} = ${dis()}; ${body(lp, sw, lb)} }`, () => `const [a${k}, b${k++}${maybe(2, ' = log("d")')}] = ${it()};`, () => `[o.a, o.b] = ${it()};`, () => `for (using u${k} of [${dis()}, ${dis()}]) ${body(1, 0, lb)}`, () => `let w${k} = 0; do ${body(1, 0, lb)} while (w${k++}++ < 1);`,
    ...gen ? [() => `log('y', yield ${k++});`, () => `yield* ${it().replace('nextthrow', 'throw')};`, () => `[yield ${k++}, o.a] = ${it()};`.replace('[yield', '[o[yield').replace(', o.a]', '], o.a]')] : [], ...as ? [() => `for await (const x of ${it().replace('nextthrow', 'throw')}) ${body(1, 0, lb)}`, () => `for await (const x of ait(${k++}, ${pick(['', '"throw"', '"bad"'])})) ${body(1, 0, lb)}`, () => `{ await using v${k} = ${dis()}; ${body(lp, sw, lb)} }`, () => `await null;`] : []])());
  const run = gen ? `const g = f(); for (const s of ${JSON.stringify(Array.from({ length: 5 }, () => pick(['next', 'next', 'next', 'return', 'throw'])))}) try { log(s, ${as ? 'await ' : ''}g[s](9)); } catch (e) { log('threw', msg(e)); }` : `try { log(${as ? 'await ' : ''}f()); } catch (e) { log('threw', msg(e)); }`;
  return `((${as ? 'async ' : ''}() => { let n = 0, z, y; const o = {}; const mk = (S, a) => (id, how) => ({ i: 0, [S]() { return this; }, next(...v) { log('next' + id, v.length); if (how === 'nextthrow' && this.i) throw 'n' + id; const r = { value: this.i, done: this.i++ > 1 }; return a ? Promise.resolve(r) : r; }, ...how === 'none' ? {} : { return(...v) { log('ret' + id, v.length); if (how === 'throw') throw 'r' + id; return how === 'bad' ? 5 : { value: 'rv', done: true }; } } }), it = mk(Symbol.iterator), ait = mk(Symbol.asyncIterator, 1);
    const res = (id, bad) => ({ [Symbol.dispose]() { log('dispose' + id); if (bad) throw 'd' + id; } });
    ${kind.replace('*', '')}function${gen ? '*' : ''} f() ${body(0, 0, [], 4)} ${run} return 0; })())`;
}
const single = process.argv[4];
function expr() {
  if (depth > 1 && !rnd(30)) return pick([naming, driven, ordering, leaving, leaving])();
  if (depth > 1 && !rnd(30)) return classy();
  if (depth > 1 && !rnd(4)) { depth--; try { return hard(); } finally { depth++; } }
  if (--depth <= 0) { depth++; return rnd(3) ? use() : lit0(); }
  try {
    switch (rnd(34)) {
      case 0: case 1: return lit0(); case 2: case 3: case 4: return use();
      case 5: case 6: case 7: case 8: case 9: { const op = pick(BIN), a = expr(), b = expr(); return `(${op === '**' ? `(${a})` : a} ${op} ${b})`; }
      case 10: return `(${pick(['!', '-', '+', '~', 'typeof ', 'void '])}(${expr()}))`; case 11: return `(${expr()} ? ${expr()} : ${expr()})`; case 12: return `[${many(4, () => rnd(8) ? expr() : rnd(2) ? '...' + iter() : '')}]`;
      case 13: return object(); case 14: case 15: { const e = expr(), m = member(), o = /^[-\d]/.test(e) ? `(${e})` : e; return rnd(3) ? o + m : `${o}?.${m.replace(/^\./, '')}`; } case 16: return func();
      case 17: return `${func()}(${many(3, () => rnd(9) ? expr() : '...' + iter())})`; case 18: { const t = target(); return `(${t} ${pick(ASG)} ${expr()})`; }
      case 19: return pick([`(${target()}++)`, `(--${target()})`, `(++${target()})`, `(${target()}--)`]); case 20: return `[${many(3, expr)}].${pick(CB)}(${func()})`; case 21: return `[${many(4, expr)}].${pick(AM)}(${many(2, small)})`;
      case 22: return `String(${expr()}).${pick(SM)}(${many(2, small)})`.replace('repeat2(', 'repeat(1 && '); case 23: case 24: return `${pick(GL)}(${many(2, small)})`.replace('structuredText(', 'String.raw({ raw: "abc" }, ').replace('new Date(', 'new Date(5, '); case 25: return '`' + many(3, () => rnd(2) ? pick(['a', ' ', '-']) : '${' + expr() + '}', '') + '`';
      case 26: return `(${expr()} ${pick(['??', '??', 'in', 'instanceof'])} ${rnd(2) ? expr() : object()})`; case 27: return `(${expr()}, ${expr()})`; case 28: { const f = vars('fn'); return f.length ? `${pick(f).name}(${many(3, expr)})` : use(); }
      case 29: { const c = vars('class'); return c.length ? `new ${pick(c).name}(${many(2, expr)})` : 'new Date(0)'; } case 30: return fnKind === 'gen' ? `(yield ${maybe(3, '* ')}${rnd(2) ? iter() : expr()})`.replace('* ', '* [].concat(').replace(/^(\(yield \* \[\]\.concat\(.*)\)$/s, '$1))') : fnKind === 'async' ? `(await ${expr()})` : use();
      case 31: return `[...${iter()}]`; case 32: return pick(['this', 'typeof this', fnKind === 'fn' ? 'arguments.length' : 'g1', fnKind === 'fn' ? 'new.target' : 'g0']); default: return `(delete ${use()}${member()})`;
    }
  } finally { depth++; }
}
const small = () => rnd(3) ? rnd(2) ? pick(['0', '1', '2', '-1', '3']) : pick(STR) : rnd(3) ? use() : lit0();
const iter = () => rnd(3) ? `[${many(3, expr)}]` : rnd(2) ? `String(${use()})` : `new Set([${many(3, lit0)}])`;
const block = () => inner(() => { depth--; try { return `{ ${depth > 0 ? many(3, () => stmt(), ' ') : ''} }`; } finally { depth++; } });
const loopBlock = () => { loops++; try { return block(); } finally { loops--; } };
function klass() {
  const base = rnd(3) ? '' : vars('class').map(c => c.name)[0], n = names++; depth -= 2; const oldK = fnKind;
  try {
    const s = `class C${n}${base ? ` extends ${base}` : ''} { ${rnd(2) ? '' : `constructor(${inner(() => { const p = params(); return `${p}) { ${base ? `super(${many(2, expr).replace(/this/g, '1')});` : ''} ${(fnKind = 'fn', body('ctor')).slice(1).replace(/return [^;]*;(?=[^;]*\}$)/, '')}`; })}`} ${many(4, () => inner(() => { fnKind = 'method'; const st = maybe(4, 'static ');
      switch (rnd(7)) { case 0: return `${st}${key().replace('name', 'c').replace('length', 'b')} = ${expr()};`; case 1: return `#q${names} = ${lit0()}; ${pick(['getq', 'a', 'b'])}() { return this.#q${names++}; }`; case 2: return `get ${key()}() ${body('fn')}`; case 3: return `${st}*${key()}(${params()}) ${body('gen')}`; case 4: return `${maybe(2, 'static ')}{ }`.replace(/^\{ \}/, 'z = 1;'); default: return `${st}${key()}(${params()}) ${body('fn')}`; } }), ' ')} }`;
    scopes[scopes.length - 1].push({ name: 'C' + n, kind: 'class' }); return s;
  } finally { depth += 2; fnKind = oldK; }
}
function stmt() {
  if (depth <= 0) return `log(${use()});`;
  depth--;
  try {
    if (fnKind === 'top' && !rnd(9)) return promise();
    switch (rnd(24)) {
      case 0: case 1: case 2: { const e = expr(), k = pick(['let', 'const', 'let', 'var']); return k === 'var' && 0 ? '' : `${k} ${fresh(k)} = ${e};`; }
      case 3: { const e = rnd(4) ? rnd(2) ? `[${many(4, expr)}]` : object() : expr(), k = pick(['let', 'const', 'var']); return `${k} ${pattern(k)} = ${e};`; }
      case 4: case 5: return `if (${expr()}) ${block()}${rnd(2) ? ` else ${block()}` : ''}`; case 6: return inner(() => { const i = fresh('loop', 'i'); return `for (let ${i} = 0; ${i} < ${1 + rnd(4)}; ${i}++) ${loopBlock()}`; });
      case 7: return inner(() => { const it = rnd(3) ? iter() : `Object.keys(${expr()} ?? {}).slice(0, 5)`; const k = pick(['const', 'let']); return `for (${k} ${rnd(4) ? fresh(k) : pattern(k)} of ${it}) ${loopBlock()}`; }); case 8: return inner(() => { const o = expr(); return `for (const ${fresh('const')} in ${o}) ${loopBlock()}`; });
      case 9: { const n = names++; return `let w${n} = 0; while (w${n}++ < ${rnd(4)}) ${loopBlock()}`; } case 10: { const n = names++; return `let w${n} = 0; do ${loopBlock()} while (w${n}++ < ${rnd(3)} && ${expr()});`; }
      case 11: case 12: { const t = block(); const c = rnd(4) ? inner(() => { const e = pick([0, 1]) ? `(${fresh('let', 'e')})` : ''; const n = scopes[scopes.length - 1][0]; return ` catch ${e} ${n ? `{ log(${n.name} instanceof Error ? ${n.name}.name : ${n.name}); ${block().slice(1)}` : block()}`; }) : ''; return `try ${t}${c}${!c || !rnd(3) ? ` finally ${block()}` : ''}`; }
      case 13: return `switch (${expr()}) { ${inner(() => many(3, () => `case ${small()}: ${many(2, () => stmt(), ' ')} ${maybe(2, 'break;')}`, ' ') + (rnd(2) ? ` default: ${stmt()}` : ''))} }`; case 14: if (rnd(3)) return `log(${expr()});`; return `throw ${rnd(2) ? expr() : `new ${pick(['TypeError', 'Error', 'RangeError'])}(${pick(STR)})`};`;
      case 15: { const n = names++, f = `f${n}`; const s = inner(() => { depth -= 1; try { const g = !rnd(5); return `function${g ? '*' : ''} ${f}(${params()}) { if (budget-- < 0) return; ${body(g ? 'gen' : 'fn').slice(1)}`; } finally { depth += 1; } }); scopes[scopes.length - 1].push({ name: f, kind: 'fn' }); return s; }
      case 16: return klass(); case 17: if (loops) return pick(['break;', 'continue;', `if (${expr()}) break;`, `if (${expr()}) continue;`]); return `log(${expr()});`;
      case 18: { const n = 'L' + names++; loops++; labels.push(n); try { return `${n}: for (let i${names} = 0; i${names} < 3; i${names++}++) { ${stmt()} for (const z of [1, 2]) { ${stmt()} if (${expr()}) ${pick(['break', 'continue'])} ${n}; } }`; } finally { loops--; labels.pop(); } }
      case 19: { const t = target(); return `${t} ${pick(ASG)} ${expr()};`; } case 20: { const t = use(); return `${t}${member().replace('.length', '.a').replace("['length']", '.b').replace(/^\[(?!')/, '["k" + ').replace(/^\?/, '')} = ${expr()};`; } case 21: if (fnKind === 'top') return `(async () => { try { ${inner(() => { const o = [fnKind, loops]; fnKind = 'async'; loops = 0; try { return many(3, () => stmt(), ' '); } finally { [fnKind, loops] = o; } })} } catch (e) { log('async', msg(e)); } })();`; return `log(${expr()});`;
      default: return `log(${expr()});`;
    }
  } finally { depth++; }
}
// how results are printed: by structure, without anything that engines may choose freely
const PRE = `let budget = 300, lines = 0; const msg = e => e instanceof Error ? e.name + ": " + (/iterable|Symbol\\.iterator/.test(e.message) ? "not iterable" : e.message) : e; const intrinsic = [Object, Function, Array, Number, String, Boolean, Symbol, BigInt, Date, RegExp, Map, Set, Promise, Error, TypeError, RangeError, Uint8Array].map(c => c.prototype).concat(Math, JSON, Reflect); const show = (v, d = 0) => { switch (typeof v) { case 'string': return JSON.stringify(v.length > 200 ? v.slice(0, 200) + v.length : v); case 'number': return Object.is(v, -0) ? '-0' : String(v); case 'bigint': return String(v).slice(0, 100) + 'n'; case 'symbol': return v.toString(); case 'function': return 'function ' + (typeof v.name === 'string' ? v.name : '?') + '/' + String(typeof v.length === 'number' ? v.length : '?'); case 'object': if (v === null) return 'null'; if (d > 2) return '...'; let t = Object.prototype.toString.call(v), ks = Reflect.ownKeys(v), acc = k => 'get' in Object.getOwnPropertyDescriptor(v, k); ks = ks.filter(k => typeof v !== 'function' || k !== 'caller' && k !== 'arguments').filter(k => !acc(k)).concat(ks.filter(acc)).slice(0, 12); if (v instanceof Error) return v.name + ''; if (v === globalThis) return 'global'; if (intrinsic.includes(v)) return 'intrinsic'; let s = t.slice(8, -1); if (v instanceof Map || v instanceof Set) s += '(' + [...v].slice(0, 9).map(x => show(x, d + 1)).join() + ')'; if (v instanceof Date) s += +v; if (v instanceof Number || v instanceof String || v instanceof Boolean) s += '<' + String(v.valueOf === Object.prototype.valueOf ? '' : Object.prototype.toString.call(v)) + '>'; return s + '{' + ks.map(k => { const p = Object.getOwnPropertyDescriptor(v, k); return String(k) + (p.enumerable ? '' : '!') + ':' + ('value' in p ? show(p.value, d + 1) : 'accessor'); }).join(', ') + '}'; default: return String(v); } };
const log = (...a) => { if (lines++ < ${single ? 500 : 60}) { let s; try { s = a.map(x => show(x)).join(' '); } catch (e) { s = 'show failed'; } console.log(s); } };\n`;
const out = [];
for (let i = +process.argv[3]; i > 0; i--) {
  depth = 4 + rnd(4); names = 2; scopes = [[{ name: 'g0', kind: 'let' }, { name: 'g1', kind: 'let' }]]; fnKind = 'top'; loops = 0; labels = [];
  const strict = single === 'naming' ? '' : maybe(3, '"use strict"; '); let s = '';
  for (let j = single ? 1 : 3 + rnd(8); j > 0; j--) s += (single ? `log(${{ ordering, classy, naming, driven, leaving }[single]()});` : stmt()) + '\n';
  if (!rnd(3)) s = s.replace(/\b([vpfqi])(\d+)\b/g, `$1${LONG}$2`).replace(/\.a\b/g, '.a' + LONG).replace(/([{,(] ?)a: /g, `$1a${LONG}: `);
  out.push(`${strict}${PRE}let g0 = ${lit0()}, g1 = [1, 'two', { a: 3 }];\ntry {\n${s}} catch (e) { log('caught', msg(e)); }\n`);
}
console.log(JSON.stringify(out));
