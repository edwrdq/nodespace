// Uses real packages from npm; the engine must print what node prints. See tests/npm.py
import * as Y2 from 'yaml';
const p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x)), doc = 'a: 1\nb:\n  - x\n  - y: [1, 2.5, ~, true]\n    z: "q\\u0041"\nc: |\n  multi\n  line\nd: >-\n  fold\n  ed\n\n  para\ne: &anc {k: v}\nf: *anc\ng: 2001-12-14t21:59:43.10-05:00\nh: !!set {x, y}\ni: 3\n? complex\n: key\n';
p(Y2.parse(doc.replace(/h:.*\n/, ''))); p(Y2.stringify({ a: [1, { b: 'x: y' }], s: 'multi\nline\n', long: 'word '.repeat(30), m: new Map([[1, 2]]) })); var dd = Y2.parseDocument('# top\na: 1 # c\nb: [1,2]\n'); dd.set('z', { q: 1 }); p(String(dd)); p(Y2.parseDocument('a: b: c\n').errors.map(String));
