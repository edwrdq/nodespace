// milestone 5: objects, arrays, closures, exceptions
const counter = () => { let n = 0; return { inc: () => ++n, get value() { return n; } }; };
const c1 = counter(), c2 = counter(); c1.inc(); c1.inc(); c2.inc(); console.log(c1.value, c2.value);
const fs = []; for (let i = 0; i < 3; i++) fs.push(() => i * i); console.log(fs.map(f => f()));
var gs = []; for (var i = 0; i < 3; i++) gs.push(() => i); console.log(gs.map(f => f()));
const o = { b: 1, a: 2, 10: 'x', 2: 'y', [`k${1 + 1}`]: 3, 'a b': 4, nested: { deep: [1, { z: null }] } };
console.log(o, Object.keys(o), JSON.stringify(o), 'a' in o, delete o.a, 'a' in o, o.a, o?.nested?.deep?.[1]?.z, o.none?.x.y);
console.log(JSON.stringify(JSON.parse('{"a":[1,2,{"b":null}],"c":"\\u0041\\n"}'), null, 2));
const { b, nested: { deep: [first, ...others] }, zz = 'dflt', ...rest } = o; console.log(b, first, others, zz, rest);
class Shape { #id = 1; static made = 0; constructor(n) { this.name = n; Shape.made++; } area() { return 0; } toString() { return `${this.name}#${this.#id}:${this.area()}`; } get id() { return this.#id; } set id(v) { this.#id = v; } }
class Sq extends Shape { constructor(s) { super('sq'); this.s = s; } area() { return this.s ** 2; } toString() { return '<' + super.toString() + '>'; } }
const q = new Sq(4); q.id = 9; console.log(String(q), q instanceof Shape, Shape.made, q, Object.getPrototypeOf(q) === Sq.prototype);
const arr = [5, 1, 10, 2]; console.log(arr.sort(), arr.sort((a, b) => a - b), arr.reverse(), arr.concat([1, [2]]), arr.flatMap(x => [x, x]), arr.reduce((a, b) => a + b), arr.includes(10), arr.findLast(x => x > 1));
console.log([3, , 5], [1, 2, 3].splice(1, 1), Array.from({ length: 3 }, (_, i) => i * 2), [1, [2, [3, [4]]]].flat(Infinity), [..."abc"].entries().next(), Array.isArray([]), [1, 2, 3].join('-'), [3, 1, 2].toSorted());
const big = []; big[5] = 1; console.log(big, big.length); big.length = 2; console.log(big); const sparse = []; sparse[1e6] = 1; console.log(sparse.length, Object.keys(sparse));
function thrower(n) { if (n === 0) throw new RangeError('deep'); try { thrower(n - 1); } finally { log.push(n); } } const log = [];
try { thrower(3); } catch (e) { console.log(e.name, e.message, e instanceof RangeError, e instanceof Error, log); }
const fin = () => { for (const x of [1, 2, 3]) { try { if (x === 2) return 'ret' + x; } finally { log.push('f' + x); } } }; console.log(fin(), log);
try { null.x; } catch (e) { console.log(e.name); } try { undefinedName; } catch (e) { console.log(e.name, e.message); } try { (void 0)(); } catch ({ name }) { console.log(name); }
try { let r = () => r(); r(); } catch (e) { console.log(e.name, e.message); }
console.log((() => { try { return 'try'; } finally { log.length = 0; } })(), log);
const e2 = new Error('outer', { cause: new TypeError('inner') }); console.log(e2.cause.message, String(e2));
const m = new Map([['a', 1], [NaN, 2], [{}, 3]]); m.delete('a'); console.log(m.get(NaN), m.size, new Set([1, 1, 2, '2']), Object.entries({ x: 1 }), Object.fromEntries([['p', 1]]));
const p = new Proxy({}, { get: (t, k) => `got ${String(k)}`, has: () => true }); console.log(p.foo, 'x' in p);
const sym = Symbol('s'); console.log({ [sym]: 1 }, sym.toString(), Object.getOwnPropertySymbols({ [sym]: 1 }).length);
function* gen() { const x = yield 1; try { yield x * 2; } finally { console.log('cleanup'); } } const g = gen(); console.log(g.next(), g.next(21), g.return(5), g.next());
const frozen = Object.freeze({ a: 1 }); try { 'use strict'; frozen.a = 2; } catch (e) { console.log(e.name); } console.log(frozen, Object.isFrozen(frozen));
with ({ wx: 5 }) { console.log(wx); } console.log(eval('1 + 1; var ev = 3; ev * 2'), ev);
