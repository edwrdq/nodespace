// The browser's machine from the command line, for testing: node web/cli.mjs engine.ws program.js
import { readFileSync, writeSync } from 'node:fs';
import { parse, compile } from './ws2wasm.js';
import { run } from './machine.js';

const [ws, js] = process.argv.slice(2);
const t = [performance.now()], mark = () => t.push(performance.now());
const prog = parse(readFileSync(ws)); mark();
const { bytes, constants, start } = compile(prog); mark();
const module = new WebAssembly.Module(bytes); mark();
const input = Buffer.concat([readFileSync(js), Buffer.from([0])]);
run({ module, constants, start }, input, (b) => writeSync(1, b));
mark();
if (process.env.TIMES) console.error(['parse', 'compile', 'module', 'run'].map((n, i) => `${n} ${(t[i + 1] - t[i]) | 0}ms`).join(', '), `(${prog.ops.length} instructions, ${bytes.length} bytes of wasm)`);
