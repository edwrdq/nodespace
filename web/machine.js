// Runs a module made by ws2wasm.js: the BigInts, the far parts of the heap, input and output.
import { EMPTY, HEAP_BASE, STACK_END } from './ws2wasm.js';

const MIN = -(1n << 62n), MAX = 1n << 62n;
const CAP_CELLS = 1 << 27;                  // the heap proper; addresses beyond are kept in a map

// module: a WebAssembly.Module; input: Uint8Array; write(bytes): receives the output in pieces.
// For a module compiled to be watched, at(pc) is told now and then where the program is, and returns how many
// functions to run before telling it again.
export function run({ module, constants, start }, input, write, at = () => 0x7fffffff) {
  let memory, ex, pos = 0;
  const bigs = constants.slice();           // the constants stay for ever
  const free = [], far = new Map();
  let used = bigs.length, threshold = 100000;

  const out = new Uint8Array(1 << 14);
  let n = 0;
  const flush = () => { if (n) write(out.slice(0, n)); n = 0; };
  const putc = (b) => {
    out[n++] = b;
    if (n === out.length || b === 10) flush();   // by line: a program may never end
  };

  const value = (c) => (c & 1n) ? bigs[Number(c >> 1n)] : c >> 1n;
  const cell = (v) => {
    if (v >= MIN && v < MAX) return v * 2n;
    let i = free.pop();
    if (i === undefined) i = bigs.length;
    bigs[i] = v;
    if (++used > threshold) ex.gcWanted.value = 1;
    return BigInt(i) * 2n + 1n;
  };
  const nonzero = (c) => { const v = value(c); if (v === 0n) throw new Error('division by zero'); return v; };

  const load = (a) => {
    const k = value(a);
    if (k >= 0n && k < BigInt(ex.limit.value >> 1n)) return new BigInt64Array(memory.buffer, HEAP_BASE + Number(k) * 8, 1)[0];
    return far.get(k) ?? 0n;
  };
  const store = (a, v) => {
    const k = value(a);
    if (k < 0n || k >= BigInt(CAP_CELLS)) { far.set(k, v); return; }
    const need = Number(k) + 1, have = Number(ex.limit.value >> 1n);
    if (need > have) {
      const cells = Math.min(CAP_CELLS, Math.max(have * 2, need));
      const pages = Math.ceil((HEAP_BASE + cells * 8 - memory.buffer.byteLength) / 65536);
      if (pages > 0) memory.grow(pages);
      ex.limit.value = BigInt(cells) * 2n;
    }
    new BigInt64Array(memory.buffer, HEAP_BASE + Number(k) * 8, 1)[0] = v;
  };

  // Free BigInts that no cell of the stack or the heap refers to. Only called between two functions.
  const gc = () => {
    const live = new Uint8Array(bigs.length);
    live.fill(1, 0, constants.length);
    const mark = (cells) => { for (let i = 0; i < cells.length; i++) if (Number(cells[i] & 1n)) live[Number(cells[i] >> 1n)] = 1; };
    mark(new BigInt64Array(memory.buffer, 0, ex.sp.value >>> 3));
    mark(new BigInt64Array(memory.buffer, HEAP_BASE, Number(ex.limit.value >> 1n)));
    mark([...far.values()]);
    free.length = 0;
    used = 0;
    for (let i = 0; i < bigs.length; i++) if (live[i]) used++; else { bigs[i] = 0n; free.push(i); }
    threshold = Math.max(100000, used * 2);
    ex.gcWanted.value = 0;
  };

  const readByte = () => {
    if (pos >= input.length) throw new Error('read past end of input');
    return input[pos++];
  };
  const host = {
    add: (a, b) => cell(value(a) + value(b)),
    sub: (a, b) => cell(value(a) - value(b)),
    mul: (a, b) => cell(value(a) * value(b)),
    div: (a, b) => cell(value(a) / nonzero(b)),
    mod: (a, b) => cell(value(a) % nonzero(b)),
    sign: (a) => value(a) < 0n ? 1 : 0,
    load, store, putc, gc, at,
    putn: (a) => { for (const ch of String(value(a))) putc(ch.charCodeAt(0)); },
    getc: () => BigInt(readByte()) * 2n,
    getn: () => {
      let s = '', b;
      while (pos < input.length && (b = input[pos++]) !== 10) s += String.fromCharCode(b);
      return cell(BigInt(s.trim()));
    },
  };
  ex = new WebAssembly.Instance(module, { host }).exports;
  memory = ex.memory;
  new Int32Array(memory.buffer, STACK_END, 1)[0] = EMPTY;
  let code;
  try {
    code = ex.run(start);
  } finally {
    flush();
  }
  if (code === EMPTY) throw new Error('return with empty call stack');
}
