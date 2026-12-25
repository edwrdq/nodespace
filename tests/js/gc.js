// makes far more garbage than the memory limit of the test allows, while keeping some data alive
let keep = [];
for (let i = 0; i < 150000; i++) { const o = { i, s: 'item ' + i, a: [i, i + 0.5, { deep: i }] }; if (i % 1500 === 0) keep.push(o); }
console.log(keep.length, keep.every((o, k) => o.i === k * 1500 && o.s === 'item ' + o.i && o.a[2].deep === o.i && o.a[1] === o.i + 0.5));
let list = null; for (let i = 0; i < 50000; i++) list = { next: list, i }; let n = 0; for (let p = list; p; p = p.next) n += p.i; console.log(n);
let str = ''; for (let i = 0; i < 20000; i++) { str += 'ab'; if (str.length > 1000) str = str.slice(500); } console.log(str.length);
const m = new Map(); for (let i = 0; i < 100000; i++) { m.set(i % 500, [i]); } console.log(m.size, m.get(499)[0]);
const fns = []; for (let i = 0; i < 100000; i++) { const f = () => i; if (i % 10000 === 0) fns.push(f); } console.log(fns.map(f => f()).join());
let big = 1n; for (let i = 1n; i <= 300n; i++) big *= i; console.log(String(big).length);
