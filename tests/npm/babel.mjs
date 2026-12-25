// Uses real packages from npm; the engine must print what node prints. See tests/npm.py
import * as babel from '@babel/parser';
var b = babel.parse('const f = async <T,>(x: T): Promise<T> => <div a="1" {...x}>{y}&amp;</div>; enum E { A = 1 } type Q = keyof typeof f | `a${string}`; abstract class Z<T> { private x?: number; @dec() m(): void {} }', { sourceType: 'module', plugins: ['typescript', 'jsx', 'decorators'] }); console.log(JSON.stringify(b.program));
for (const s of ['a b', 'let x; let x', '(', 'class { constructor(){} constructor(){} }', '1 = 2', 'return', '"use strict"; with(a){}', 'a?.b = 1', 'for (let x of a, b);']) { try { babel.parse(s); console.log('ok'); } catch (e) { console.log(e.name + ': ' + e.message); } }
console.log(JSON.stringify(babel.parse('1_000n; import x, { y as z } from "q" with { type: "json" }; a ||= b', { sourceType: 'module', errorRecovery: true, tokens: true }).tokens.map(t => t.value)));
