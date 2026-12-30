// Compiles a Whitespace program to a WebAssembly module. Like the native runner, it knows nothing about JavaScript.
//
// Every place that can be jumped to starts a function, and functions go on to one another by tail calls. The
// tops of the value stack and the call stack are their two parameters; returning from a Whitespace call looks the
// function up in a table. Inside a function the stack lives in locals, and is written to memory only on the way
// out. A function returns only when the program ends.
//
// Cells are 64 bits: an integer n is stored as 2n. An odd cell is an index into a table of BigInts kept by the host.

export const STACK_END = 32 << 20;          // the value stack lies below this address,
export const HEAP_BASE = 64 << 20;          // the call stack between the two, and the heap above
export const FIRST_CELLS = 1 << 20;         // heap cells that exist from the start
export const MAX_PAGES = 32768;
export const EXIT = -2, EMPTY = -1;         // what the last function returns

const PUSH = 0, DUP = 1, COPY = 2, SWAP = 3, DROP = 4, SLIDE = 5, ADD = 6, SUB = 7, MUL = 8, DIV = 9, MOD = 10,
  STORE = 11, LOAD = 12, LABEL = 13, CALL = 14, JMP = 15, JZ = 16, JN = 17, RET = 18, END = 19,
  PUTC = 20, PUTN = 21, GETC = 22, GETN = 23;

// ---------- parser ----------
const S = 32, T = 9, N = 10;

export function parse(bytes) {
  let p = 0;
  const next = () => {
    while (p < bytes.length) {
      const c = bytes[p++];
      if (c === S || c === T || c === N) return c;
    }
    return -1;
  };
  const bad = (what) => { throw new Error(what || 'unknown instruction'); };
  const number = () => {
    const sign = next();
    if (sign !== S && sign !== T) bad('bad number literal');
    let v = 0, big = null, bits = 0, c;
    while ((c = next()) !== N) {
      if (c < 0) bad('unterminated number');
      if (big === null) {
        v = v * 2 + (c === T ? 1 : 0);
        if (v !== 0 && ++bits > 50) big = BigInt(v);
      } else big = big * 2n + (c === T ? 1n : 0n);
    }
    if (big !== null) return sign === T ? -big : big;
    return sign === T && v ? -v : v;
  };
  const labels = new Map(), where = [];
  const label = () => {
    let name = '', c;
    while ((c = next()) !== N) {
      if (c < 0) bad('unterminated label');
      name += c === T ? 't' : 's';
    }
    let id = labels.get(name);
    if (id === undefined) { id = where.length; labels.set(name, id); where.push(-1); }
    return id;
  };
  const ops = [], args = [], at = [];           // at: where each instruction starts in the file
  const put = (op, arg = 0) => { ops.push(op); args.push(arg); };
  let c;
  while ((c = next()) >= 0) {
    at.push(p - 1);
    if (c === S) {
      c = next();
      if (c === S) put(PUSH, number());
      else if (c === N) { const d = next(); put(d === S ? DUP : d === T ? SWAP : d === N ? DROP : bad()); }
      else if (c === T) { const d = next(); put(d === S ? COPY : d === N ? SLIDE : bad(), Number(number())); }
      else bad();
    } else if (c === N) {
      const d = next(), e = next();
      if (e < 0) bad();
      if (d === S) {
        const op = e === S ? LABEL : e === T ? CALL : JMP, l = label();
        if (op === LABEL && where[l] < 0) where[l] = ops.length;
        put(op, l);
      } else if (d === T) {
        if (e === N) put(RET); else put(e === S ? JZ : JN, label());
      } else if (e === N) put(END);
      else bad();
    } else {
      c = next();
      if (c === S) {
        const d = next(), e = next();
        if (d === S) put(e === S ? ADD : e === T ? SUB : e === N ? MUL : bad());
        else if (d === T) put(e === S ? DIV : e === T ? MOD : bad());
        else bad();
      } else if (c === T) {
        const d = next();
        put(d === S ? STORE : d === T ? LOAD : bad());
      } else if (c === N) {
        const d = next(), e = next();
        if ((d !== S && d !== T) || (e !== S && e !== T)) bad();
        put(d === S ? (e === S ? PUTC : PUTN) : (e === S ? GETC : GETN));
      } else bad();
    }
  }
  put(END);
  at.push(bytes.length - 1);
  for (let i = 0; i < ops.length; i++)
    if (ops[i] >= CALL && ops[i] <= JN) {
      if (where[args[i]] < 0) bad('jump to a missing label');
      args[i] = where[args[i]];
    }
  return { ops, args, at };
}

// ---------- module writer ----------
class Buf {
  constructor(size = 256) { this.b = new Uint8Array(size); this.n = 0; }
  room(k) {
    if (this.n + k <= this.b.length) return;
    const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
    b.set(this.b.subarray(0, this.n));
    this.b = b;
  }
  byte(...xs) { this.room(xs.length); for (const x of xs) this.b[this.n++] = x; return this; }
  u(v) {                                          // unsigned LEB128
    this.room(5);
    do { let x = v & 127; v >>>= 7; if (v) x |= 128; this.b[this.n++] = x; } while (v);
    return this;
  }
  s(v) {                                          // signed LEB128, of a Number that fits 32 bits, or of a BigInt
    this.room(12);
    if (typeof v === 'number' && v >= -0x80000000 && v < 0x80000000) {
      for (;;) {
        const x = v & 127; v >>= 7;
        if ((v === 0 && !(x & 64)) || (v === -1 && (x & 64))) { this.b[this.n++] = x; return this; }
        this.b[this.n++] = x | 128;
      }
    }
    let w = BigInt(v);
    for (;;) {
      const x = Number(w & 127n); w >>= 7n;
      if ((w === 0n && !(x & 64)) || (w === -1n && (x & 64))) { this.b[this.n++] = x; return this; }
      this.b[this.n++] = x | 128;
    }
  }
  bytes(a) { this.room(a.length); this.b.set(a, this.n); this.n += a.length; return this; }
  name(s) { const a = new TextEncoder().encode(s); return this.u(a.length).bytes(a); }
  done() { return this.b.subarray(0, this.n); }
}

const I32 = 0x7f, I64 = 0x7e, VOID = 0x40;
// function types: parameters, results
const TYPES = [[[], [I32]], [[I64, I64], [I64]], [[I64], [I32]], [[I64], [I64]], [[I64, I64], []], [[I32], []], [[I64], []], [[], [I64]], [[], []], [[I32, I32], [I32]], [[I32], [I32]]];
const IMPORTS = [['add', 1], ['sub', 1], ['mul', 1], ['div', 1], ['mod', 1], ['sign', 2], ['load', 3], ['store', 4],
  ['putc', 5], ['putn', 6], ['getc', 7], ['getn', 7], ['gc', 8], ['at', 10]];
const F = Object.fromEntries(IMPORTS.map(([name], i) => [name, i]));
const SP = 0, LIMIT = 1, GC = 2, TICKS = 3;     // globals; SP is only set for collecting

const get = (c, l) => c.byte(0x20).u(l);
const set = (c, l) => c.byte(0x21).u(l);
const tee = (c, l) => c.byte(0x22).u(l);
const i32 = (c, v) => c.byte(0x41).s(v);
const i64 = (c, v) => c.byte(0x42).s(v);
const gget = (c, g) => c.byte(0x23).u(g);
const gset = (c, g) => c.byte(0x24).u(g);
const call = (c, name) => c.byte(0x10).u(F[name]);

// A value of the stack held by a function: {k: constant cell} or {l: local, slot: where it was read from}.
function value(c, v) { if (v.l === undefined) i64(c, v.k); else get(c, v.l); }

// The body of the function that starts at instruction `from`.
function block(prog, from, leader, bigs, watch) {
  const { ops, args } = prog;
  const c = new Buf();
  let locals = 3;                                 // 0: the value stack's top on entry, 1: the call stack's, 2: where RET goes
  let taken = 0;                                  // cells taken from the stack in memory
  const st = [];                                  // the cells above those
  const local = () => locals++;
  const read = (slot) => {                        // slot: -1 is the top cell on entry
    const l = local();
    get(c, 0); i32(c, -slot * 8); c.byte(0x6b, 0x29, 3, 0); set(c, l);
    return { l, slot };
  };
  const pop = () => st.length ? st.pop() : read(-++taken);
  const peek = (k) => k < st.length ? st[st.length - 1 - k] : read(-(taken + k - st.length + 1));
  const result = () => { const l = local(); set(c, l); st.push({ l }); };
  const flush = () => {
    for (let i = 0; i < st.length; i++) {
      const slot = i - taken;
      if (st[i].slot === slot) continue;          // it is there already
      get(c, 0); i32(c, taken * 8); c.byte(0x6b); value(c, st[i]); c.byte(0x37, 3).u(i * 8);
    }
    if (st.length !== taken) { get(c, 0); i32(c, (st.length - taken) * 8); c.byte(0x6a); set(c, 0); }
  };
  const pointers = () => { get(c, 0); get(c, 1); };
  const jump = (pc) => { pointers(); c.byte(0x12).u(IMPORTS.length + leader.get(pc)); };   // return_call
  const goto = (pc) => { flush(); jump(pc); };

  const isSmall = (a, b) => {                     // leaves 1 if neither cell is a BigInt
    const x = a.l === undefined, y = b.l === undefined;
    if (x && y) { i32(c, (a.k | b.k) & 1n ? 0 : 1); return; }
    if (x && !(a.k & 1n)) value(c, b);
    else if (y && !(b.k & 1n)) value(c, a);
    else { value(c, a); value(c, b); c.byte(0x84); }
    i64(c, 1); c.byte(0x83, 0x50);
  };
  const slow = (name, a, b) => { value(c, a); value(c, b); call(c, name); };

  // One of the factors is large, but the product may still fit: it does if dividing it gives the other back.
  const wideMul = (a, b) => {
    const x = local(), y = local(), r = local();
    isSmall(a, b); c.byte(0x04, I64);
    value(c, a); i64(c, 1); c.byte(0x87); set(c, x);      // the integer a
    value(c, b); set(c, y);                               // the cell b, twice the integer
    get(c, x); get(c, y); c.byte(0x7e); set(c, r);
    get(c, x); c.byte(0x50, 0x04, I64); i64(c, 0); c.byte(0x05);
    get(c, x); i64(c, -1); c.byte(0x51, 0x04, I32); i32(c, 0);   // division would trap on the smallest number
    c.byte(0x05); get(c, r); get(c, x); c.byte(0x7f); get(c, y); c.byte(0x51, 0x0b);
    c.byte(0x04, I64); get(c, r); c.byte(0x05); slow('mul', a, b); c.byte(0x0b, 0x0b);
    c.byte(0x05); slow('mul', a, b); c.byte(0x0b);
  };
  // "x - k, then jump if zero or if negative" is how the engine compares. The difference is not used for anything
  // else, so compare x with k as they are. A BigInt cell is odd and never equals a small one.
  const compare = (x, k, op, target) => {
    if (op === JZ) { value(c, x); i64(c, k.k); c.byte(0x51); }
    else {
      value(c, x); i64(c, 1); c.byte(0x83, 0x50, 0x04, I32);
      value(c, x); i64(c, k.k); c.byte(0x53, 0x05);
      slow('sub', x, k); call(c, 'sign'); c.byte(0x0b);
    }
    c.byte(0x04, VOID); goto(target); c.byte(0x0b);
  };

  const arith = (op, a, b) => {
    isSmall(a, b);
    if (op === ADD || op === SUB) {
      const r = local();
      c.byte(0x04, I64);
      value(c, a); value(c, b); c.byte(op === ADD ? 0x7c : 0x7d); set(c, r);
      // overflow: the result's sign differs from what the operands allow
      if (op === ADD) { value(c, a); get(c, r); c.byte(0x85); value(c, b); get(c, r); c.byte(0x85, 0x83); }
      else { value(c, a); value(c, b); c.byte(0x85); value(c, a); get(c, r); c.byte(0x85, 0x83); }
      i64(c, 0); c.byte(0x53, 0x04, I64);
      slow(op === ADD ? 'add' : 'sub', a, b);
      c.byte(0x05); get(c, r); c.byte(0x0b);
      c.byte(0x05); slow(op === ADD ? 'add' : 'sub', a, b); c.byte(0x0b);
    } else if (op === MUL) {
      value(c, a); i64(c, 0x80000000n); c.byte(0x7c); value(c, b); i64(c, 0x80000000n); c.byte(0x7c, 0x84);
      i64(c, 0x100000000n); c.byte(0x54, 0x71, 0x04, I64);
      value(c, a); value(c, b); i64(c, 1); c.byte(0x87, 0x7e);
      c.byte(0x05); wideMul(a, b); c.byte(0x0b);
    } else {
      value(c, b); i64(c, 0); c.byte(0x55, 0x71, 0x04, I64);
      value(c, a); value(c, b);
      if (op === DIV) { c.byte(0x7f); i64(c, 1); c.byte(0x86); } else c.byte(0x81);
      c.byte(0x05); slow(op === DIV ? 'div' : 'mod', a, b); c.byte(0x0b);
    }
    result();
  };

  const direct = (a) => a.l === undefined && !(a.k & 1n) && a.k >= 0n && a.k < BigInt(FIRST_CELLS * 2);
  const inHeap = (a) => {                         // leaves 1 if the cell at address a can be reached at once
    value(c, a); gget(c, LIMIT); c.byte(0x54); value(c, a); i64(c, 1); c.byte(0x83, 0x50, 0x71);
  };
  const byteOffset = (a) => { value(c, a); c.byte(0xa7); i32(c, 2); c.byte(0x74); };
  const load = (a) => {
    if (direct(a)) { i32(c, 0); c.byte(0x29, 3).u(HEAP_BASE + Number(a.k) * 4); }
    else {
      inHeap(a); c.byte(0x04, I64);
      byteOffset(a); c.byte(0x29, 3).u(HEAP_BASE);
      c.byte(0x05); value(c, a); call(c, 'load'); c.byte(0x0b);
    }
    result();
  };
  const store = (a, v) => {
    if (direct(a)) { i32(c, 0); value(c, v); c.byte(0x37, 3).u(HEAP_BASE + Number(a.k) * 4); return; }
    inHeap(a); c.byte(0x04, VOID);
    byteOffset(a); value(c, v); c.byte(0x37, 3).u(HEAP_BASE);
    c.byte(0x05); value(c, a); value(c, v); call(c, 'store'); c.byte(0x0b);
  };

  if (watch) {                                    // every so many functions, tell the host where the program is
    gget(c, TICKS); i32(c, 1); c.byte(0x6b); tee(c, 2); gset(c, TICKS);
    get(c, 2); c.byte(0x45, 0x04, VOID); i32(c, from); call(c, 'at'); gset(c, TICKS); c.byte(0x0b);
  }
  let done = false;
  for (let pc = from; !done; pc++) {
    if (pc !== from && leader.has(pc)) { goto(pc); break; }
    const op = ops[pc], arg = args[pc];
    switch (op) {
      case PUSH: {
        const n = BigInt(arg);
        st.push({ k: n >= -(1n << 62n) && n < (1n << 62n) ? n * 2n : bigs(n) });
        break;
      }
      case DUP: st.push(peek(0)); break;
      case COPY: st.push(peek(arg)); break;
      case SWAP: { const a = pop(), b = pop(); st.push(a, b); break; }
      case DROP: if (st.length) st.pop(); else taken++; break;
      case SLIDE: { const top = pop(); for (let i = 0; i < arg; i++) if (st.length) st.pop(); else taken++; st.push(top); break; }
      case ADD: case SUB: case MUL: case DIV: case MOD: {
        const b = pop(), a = pop(), next = ops[pc + 1];
        if (op === SUB && (next === JZ || next === JN) && !leader.has(pc + 1) && b.l === undefined && !(b.k & 1n)) {
          compare(a, b, next, args[++pc]);
        } else arith(op, a, b);
        break;
      }
      case LOAD: load(pop()); break;
      case STORE: { const v = pop(), a = pop(); store(a, v); break; }
      case LABEL: break;
      case JMP: goto(arg); done = true; break;
      case CALL:
        flush();
        get(c, 1); i32(c, HEAP_BASE); c.byte(0x4f, 0x04, VOID, 0x00, 0x0b);              // calls too deep
        get(c, 0); i32(c, STACK_END - (1 << 16)); c.byte(0x4f, 0x04, VOID, 0x00, 0x0b);
        // every live cell is in memory here, so BigInts may be collected
        gget(c, GC); c.byte(0x04, VOID); get(c, 0); gset(c, SP); call(c, 'gc'); c.byte(0x0b);
        get(c, 1); i32(c, leader.get(pc + 1)); c.byte(0x36, 2, 0);
        get(c, 1); i32(c, 4); c.byte(0x6a); set(c, 1);
        jump(arg); done = true; break;
      case RET:
        flush();
        get(c, 1); i32(c, 4); c.byte(0x6b); tee(c, 1); c.byte(0x28, 2, 0); tee(c, 2);
        i32(c, 0); c.byte(0x48, 0x04, VOID); get(c, 2); c.byte(0x0f, 0x0b);
        pointers(); get(c, 2); c.byte(0x13, 9, 0); done = true; break;                  // return_call_indirect
      case JZ: case JN: {
        const a = pop();
        if (op === JZ) { value(c, a); c.byte(0x50); }
        else {
          value(c, a); i64(c, 1); c.byte(0x83, 0x50, 0x04, I32);
          value(c, a); i64(c, 0); c.byte(0x53, 0x05);
          value(c, a); call(c, 'sign'); c.byte(0x0b);
        }
        c.byte(0x04, VOID); goto(arg); c.byte(0x0b);
        break;
      }
      case END: flush(); i32(c, EXIT); c.byte(0x0f); done = true; break;
      case PUTC: value(c, pop()); i64(c, 1); c.byte(0x87, 0xa7); call(c, 'putc'); break;
      case PUTN: value(c, pop()); call(c, 'putn'); break;
      case GETC: case GETN: { const a = pop(); call(c, op === GETC ? 'getc' : 'getn'); const l = local(); set(c, l); store(a, { l }); break; }
    }
  }
  const body = new Buf(c.n + 16);
  body.u(2).u(1).byte(I32).u(locals - 3).byte(I64);
  body.bytes(c.done()).byte(0x00, 0x0b);
  return body.done();
}

// prog: what parse() returned. Returns the module and the BigInts its code refers to (the first entries of the table).
export function compile(prog, { watch = false } = {}) {
  const { ops, args } = prog;
  const starts = new Set([0]);
  for (let i = 0; i < ops.length; i++) {
    if (ops[i] >= CALL && ops[i] <= JN) starts.add(args[i]);
    if (ops[i] === CALL) starts.add(i + 1);
  }
  const order = [...starts].sort((a, b) => a - b);
  const leader = new Map(order.map((pc, i) => [pc, i]));
  const constants = [], known = new Map();
  const bigs = (n) => {
    let i = known.get(n);
    if (i === undefined) { i = constants.length; constants.push(n); known.set(n, i); }
    return BigInt(i) * 2n + 1n;
  };
  const count = order.length, driver = IMPORTS.length + count;

  const code = new Buf(1 << 22);
  code.u(count + 1);
  for (const pc of order) { const b = block(prog, pc, leader, bigs, watch); code.u(b.length).bytes(b); }
  {   // run(pc): the first function; they go on by tail calls until one returns
    const b = new Buf();
    b.u(0); i32(b, 0); i32(b, STACK_END + 4); get(b, 0); b.byte(0x11, 9, 0, 0x0b);
    code.u(b.n).bytes(b.done());
  }

  const m = new Buf(code.n + count * 8 + 4096);
  m.byte(0, 0x61, 0x73, 0x6d, 1, 0, 0, 0);
  const section = (id, b) => { m.byte(id).u(b.n).bytes(b.done()); };
  let s = new Buf();
  s.u(TYPES.length);
  for (const [params, results] of TYPES) s.byte(0x60).u(params.length).bytes(params).u(results.length).bytes(results);
  section(1, s);
  s = new Buf(); s.u(IMPORTS.length);
  for (const [name, type] of IMPORTS) s.name('host').name(name).byte(0).u(type);
  section(2, s);
  s = new Buf(); s.u(count + 1);
  for (let i = 0; i < count; i++) s.u(9);
  s.u(10);
  section(3, s);
  s = new Buf(); s.u(1).byte(0x70, 0).u(count); section(4, s);
  s = new Buf(); s.u(1).byte(1).u((HEAP_BASE + FIRST_CELLS * 8) >>> 16).u(MAX_PAGES); section(5, s);
  s = new Buf(); s.u(4);
  s.byte(I32, 1); i32(s, 0); s.byte(0x0b);                        // sp
  s.byte(I64, 1); i64(s, FIRST_CELLS * 2); s.byte(0x0b);          // limit, as a tagged address
  s.byte(I32, 1); i32(s, 0); s.byte(0x0b);                        // gc wanted
  s.byte(I32, 1); i32(s, 1); s.byte(0x0b);                        // functions until the next 'at'
  section(6, s);
  s = new Buf(); s.u(5);
  s.name('run').byte(0).u(driver);
  s.name('memory').byte(2).u(0);
  for (const [name, i] of [['sp', SP], ['limit', LIMIT], ['gcWanted', GC]]) s.name(name).byte(3).u(i);
  section(7, s);
  s = new Buf(); s.u(1).u(0); i32(s, 0); s.byte(0x0b).u(count);
  for (let i = 0; i < count; i++) s.u(IMPORTS.length + i);
  section(9, s);
  section(10, code);
  return { bytes: m.done(), constants, start: leader.get(0) };
}
