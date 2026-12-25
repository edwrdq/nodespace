// x86-64 compiler for Whitespace.
// Inside a basic block the top of the stack is tracked symbolically and kept in
// registers; at block boundaries everything is written back to the real stack.
// Values read from or written to constant addresses are remembered in registers
// until a store to an unknown address, a call or a place that can be jumped to.
// Chains of tests of one such cell against constants become jump tables.
// The program is split into regions that only far jumps and calls leave; a region is compiled when it is first entered.
//   rbx heap base   r12 data stack pointer   r13 heap limit   r14 Ctx
//   rax, rdx scratch; the registers in POOL hold cached stack values.
#pragma once
#include <cstddef>

static const int POOL[9] = {1, 6, 7, 8, 9, 10, 11, 15, 5};
enum { RAX = 0, RDX = 2, RBX = 3, RSP = 4, R12 = 12, R13 = 13, R14 = 14 };

struct Asm {
  uint8_t *buf, *p;
  void b(int x) { *p++ = (uint8_t)x; }
  void d(int64_t x) { int32_t v = (int32_t)x; memcpy(p, &v, 4); p += 4; }
  void q(int64_t x) { memcpy(p, &x, 8); p += 8; }
  void rr(int op, int reg, int rm) { b(0x48 | (reg >> 3) << 2 | rm >> 3); b(op); b(0xc0 | (reg & 7) << 3 | (rm & 7)); }
  void mov(int dst, int src) { if (dst != src) rr(0x89, src, dst); }
  void movi(int dst, int64_t v) {
    if (v == 0) { b(0x40 | (dst >> 3) << 2 | dst >> 3); b(0x31); b(0xc0 | (dst & 7) << 3 | (dst & 7)); }
    else if (v == (int64_t)(int32_t)v) { b(0x48 | dst >> 3); b(0xc7); b(0xc0 | (dst & 7)); d(v); }
    else { b(0x48 | dst >> 3); b(0xb8 | (dst & 7)); q(v); }
  }
  // op reg, [base+disp32]
  void rm(int op, int reg, int base, int64_t disp) {
    b(0x48 | (reg >> 3) << 2 | base >> 3); b(op); b(0x80 | (reg & 7) << 3 | (base & 7));
    if ((base & 7) == 4) b(0x24);
    d(disp);
  }
  // op reg, [rbx+idx*4]
  void rx(int op, int reg, int idx) { b(0x48 | (reg >> 3) << 2 | (idx >> 3) << 1); b(op); b((reg & 7) << 3 | 4); b(0x80 | (idx & 7) << 3 | 3); }
  // group-1 arithmetic with imm32: n = 0 add, 1 or, 4 and, 5 sub, 6 xor, 7 cmp
  void ri(int n, int r, int64_t v) {
    if (v >= -128 && v < 128) { b(0x48 | r >> 3); b(0x83); b(0xc0 | n << 3 | (r & 7)); b((int)v); }
    else { b(0x48 | r >> 3); b(0x81); b(0xc0 | n << 3 | (r & 7)); d(v); }
  }
  // shifts: n = 4 shl, 5 shr, 7 sar
  void sh(int n, int r, int k) { b(0x48 | r >> 3); b(0xc1); b(0xc0 | n << 3 | (r & 7)); b(k); }
  void test1(int r) { b(0x40 | r >> 3); b(0xf6); b(0xc0 | (r & 7)); b(1); }
  uint8_t *jcc(int cc) { b(0x0f); b(0x80 | cc); d(0); return p; }  // returns address after the jump
  uint8_t *jmp() { b(0xe9); d(0); return p; }
  uint8_t *call() { b(0xe8); d(0); return p; }
  static void patch(uint8_t *at, uint8_t *to) { int32_t v = (int32_t)(to - at); memcpy(at - 4, &v, 4); }
};
enum { CC_O = 0, CC_AE = 3, CC_A = 7, CC_E = 4, CC_NE = 5, CC_S = 8, CC_L = 12, CC_G = 15 };

struct Jit {
  Asm a;
  uint8_t **at = nullptr;                                // code address of each instruction, 0 if not compiled yet
  std::vector<size_t> regions;                           // where each region starts, and the end of the program
  struct Later { uint8_t *stub = nullptr; std::vector<uint8_t *> sites; std::vector<uint8_t **> cells; };
  std::unordered_map<size_t, Later> later;               // calls, jumps and tables that lead to places that are not compiled yet
  std::vector<std::pair<uint8_t *, size_t>> fix;         // jumps to instructions
  enum Kind : uint8_t { CONST, REG, REGK, SLOT };
  struct Ent { Kind k; int r; int64_t v; };              // REGK: register plus pending tagged constant
  struct Stub {
    std::vector<uint8_t *> from;
    uint8_t *back;
    Ent x, y;                                            // operands to load into rax and rdx
    int64_t addk;                                        // first add this constant to x
    uint8_t *helper;
    int dst;                                             // where the result goes, or -1
    int cc;                                              // compare result with 0 and branch, or -1
    size_t target;
  };
  std::vector<Stub> stubs;
  std::vector<Ent> vs;
  int base = 0;
  int refs[16] = {};
  struct Known { int64_t addr; Ent e; };                 // what the cell at a constant address holds
  std::vector<Known> known;                              // oldest first; each register entry owns a reference
  std::vector<bool> isTarget;
  struct Tree { bool ok = false; uint8_t *rest = nullptr; std::vector<uint8_t *> outs; int64_t lo = 0; std::vector<size_t> to; std::vector<uint8_t *> uses; };
  std::unordered_map<size_t, Tree> trees;                // by the instruction where the chain of tests starts
  std::vector<bool> inner;                               // tests inside a chain that starts elsewhere
  uint8_t *tAdd, *tSub, *tMul, *tDiv, *tMod, *tCmp, *tLoad, *tStore, *tPutc, *tPutn, *tGetc, *tGetn, *tEnd, *tRet, *tLazy;

  static bool imm32(int64_t v) { return v == (int64_t)(int32_t)v; }
  int alloc() { for (int r : POOL) if (!refs[r]) { refs[r] = 1; return r; } die(9, "register allocation failed"); }
  int freeRegs() { int n = 0; for (int r : POOL) n += !refs[r]; return n; }
  void rel(const Ent &e) { if (e.k == REG || e.k == REGK) refs[e.r]--; }
  Ent pop() {
    if (vs.empty()) { base--; return {SLOT, 0, base}; }
    Ent e = vs.back();
    vs.pop_back();
    return e;
  }
  void push(Ent e) {
    if (e.k == SLOT && e.v != base + (int)vs.size()) e = reg(e);
    vs.push_back(e);
  }
  // rax = e.r + e.v with overflow and bignum handling
  void addConstToRax(const Ent &e) {
    a.mov(RAX, e.r);
    a.ri(0, RAX, e.v);
    Stub s{{a.jcc(CC_O)}, nullptr, {REG, e.r, 0}, {CONST, 0, e.v}, 0, tAdd, RAX, -1, 0};
    a.test1(RAX);
    s.from.push_back(a.jcc(CC_NE));
    s.back = a.p;
    stubs.push_back(s);
  }
  // Make the value available in a register.
  Ent reg(Ent e) {
    if (e.k == REG) return e;
    if (e.k == REGK) {
      addConstToRax(e);
      rel(e);
      int r = alloc();
      a.mov(r, RAX);
      return {REG, r, 0};
    }
    int r = alloc();
    if (e.k == CONST) a.movi(r, e.v);
    else a.rm(0x8b, r, R12, e.v * 8);
    return {REG, r, 0};
  }
  void loadTo(int r, const Ent &e) { if (e.k == CONST) a.movi(r, e.v); else a.mov(r, e.r); }
  void forget(int64_t addr) {
    for (size_t i = 0; i < known.size(); i++) if (known[i].addr == addr) { rel(known[i].e); known.erase(known.begin() + (ptrdiff_t)i); return; }
  }
  void forgetAll() { for (Known &k : known) rel(k.e); known.clear(); }
  void remember(int64_t addr, const Ent &e) {
    forget(addr);
    if (e.k != REG && e.k != CONST) return;
    if (known.size() >= 3) { rel(known[0].e); known.erase(known.begin()); }
    if (e.k == REG) refs[e.r]++;
    known.push_back({addr, e});
  }
  const Ent *recall(int64_t addr) { for (Known &k : known) if (k.addr == addr) return &k.e; return nullptr; }
  // Write the cached stack back. Remembered cells stay valid where execution simply continues.
  void flush() {
    for (size_t i = 0; i < vs.size(); i++) {
      Ent &e = vs[i];
      int64_t h = (base + (int64_t)i) * 8;
      if (e.k == SLOT) continue;
      if (e.k == CONST && imm32(e.v)) { a.b(0x49); a.b(0xc7); a.b(0x84); a.b(0x24); a.d(h); a.d(e.v); continue; }
      int r = e.r;
      if (e.k == CONST) { a.movi(RAX, e.v); r = RAX; }
      if (e.k == REGK) { addConstToRax(e); r = RAX; }
      a.rm(0x89, r, R12, h);
    }
    int64_t delta = (base + (int64_t)vs.size()) * 8;
    if (delta) a.rm(0x8d, R12, R12, delta);
    vs.clear();
    base = 0;
    memset(refs, 0, sizeof refs);
    for (Known &k : known) if (k.e.k == REG) refs[k.e.r]++;
  }
  uint8_t *thunk(cell (*f)(Ctx *)) {
    uint8_t *start = a.p;
    a.rm(0x89, RSP, R14, offsetof(Ctx, wsRsp));
    for (int i = 0; i < 9; i++) a.rm(0x89, POOL[i], R14, i * 8);
    a.rm(0x89, RAX, R14, offsetof(Ctx, a));
    a.rm(0x89, RDX, R14, offsetof(Ctx, b));
    a.rm(0x89, R12, R14, offsetof(Ctx, sp));
    a.rm(0x8b, RSP, R14, offsetof(Ctx, cRsp));
    a.mov(7, R14);
    a.movi(RAX, (int64_t)f);
    a.b(0xff); a.b(0xd0);
    a.rm(0x8b, R13, R14, offsetof(Ctx, limit));
    for (int i = 0; i < 9; i++) a.rm(0x8b, POOL[i], R14, i * 8);
    a.rm(0x8b, RSP, R14, offsetof(Ctx, wsRsp));
    a.b(0xc3);
    return start;
  }
  void emitStubs() {
    for (Stub &s : stubs) {
      for (uint8_t *f : s.from) Asm::patch(f, a.p);
      if (s.x.k == REGK) {
        loadTo(RAX, {REG, s.x.r, 0});
        a.movi(RDX, s.x.v);
        Asm::patch(a.call(), tAdd);
      } else loadTo(RAX, s.x);
      loadTo(RDX, s.y);
      Asm::patch(a.call(), s.helper);
      if (s.cc >= 0) { a.rr(0x85, RAX, RAX); fix.push_back({a.jcc(s.cc), s.target}); }
      else if (s.dst >= 0) a.mov(s.dst, RAX);
      Asm::patch(a.jmp(), s.back);
    }
    stubs.clear();
  }
  // Jump to a stub when either operand is a bignum.
  void checkTags(const Ent &x, const Ent &y, std::vector<uint8_t *> &from) {
    if (x.k == REG && y.k == REG && x.r != y.r) { a.mov(RAX, x.r); a.rr(0x09, y.r, RAX); a.test1(RAX); }
    else if (x.k == REG) a.test1(x.r);
    else if (y.k == REG) a.test1(y.r);
    else return;
    from.push_back(a.jcc(CC_NE));
  }
  static bool smallConst(const Ent &e) { return e.k == CONST && !isBig(e.v); }
  void binary(Op op, uint8_t *helper) {
    Ent y = pop(), x = pop();
    if (x.k == CONST && y.k == CONST && !isBig(x.v) && !isBig(y.v) && op != DIV && op != MOD) {
      int64_t r;
      bool o = op == ADD ? __builtin_add_overflow(x.v, y.v, &r) : op == SUB ? __builtin_sub_overflow(x.v, y.v, &r) : __builtin_mul_overflow(x.v, y.v >> 1, &r);
      if (!o) { push({CONST, 0, r}); return; }
    }
    if (op == ADD && x.k == CONST) std::swap(x, y);
    if ((op == ADD || op == SUB) && smallConst(y) && y.v > -(1 << 28) && y.v < (1 << 28) && x.k != CONST) {
      int64_t k = op == ADD ? y.v : -y.v;
      if (x.k == SLOT) x = reg(x);
      if (x.k == REGK) k += x.v;
      if (imm32(k)) { x.k = k ? REGK : REG; x.v = k; if (!k) x.k = REG; push(x); return; }
    }
    x = reg(x);
    bool imm = smallConst(y) && imm32(y.v);
    if (!imm) y = reg(y);
    int dst = alloc();
    Stub s{{}, nullptr, x, y, 0, helper, dst, -1, 0};
    int pw = 0;
    if (smallConst(y) && y.v > 2 && ((y.v >> 1) & ((y.v >> 1) - 1)) == 0) pw = __builtin_ctzll((u64)y.v >> 1);
    if (op == ADD || op == SUB) {
      checkTags(x, y, s.from);
      a.mov(dst, x.r);
      if (imm) a.ri(op == ADD ? 0 : 5, dst, y.v); else a.rr(op == ADD ? 0x01 : 0x29, y.r, dst);
      s.from.push_back(a.jcc(CC_O));
    } else if (op == MUL) {
      checkTags(x, y, s.from);
      if (imm) { a.b(0x48 | (dst >> 3) << 2 | x.r >> 3); a.b(0x69); a.b(0xc0 | (dst & 7) << 3 | (x.r & 7)); a.d(y.v >> 1); }
      else { a.mov(dst, x.r); a.sh(7, dst, 1); a.b(0x48 | (dst >> 3) << 2 | y.r >> 3); a.b(0x0f); a.b(0xaf); a.b(0xc0 | (dst & 7) << 3 | (y.r & 7)); }
      s.from.push_back(a.jcc(CC_O));
    } else if (pw && pw < 30) {
      checkTags(x, y, s.from);
      a.mov(dst, x.r);
      if (!optFloor) {  // bias negative values so the shift truncates
        a.mov(RAX, x.r); a.sh(7, RAX, 63); a.ri(4, RAX, y.v - 2);
        a.rr(0x01, RAX, dst);
      }
      if (op == DIV) { a.sh(7, dst, pw); a.ri(4, dst, -2); }
      else { a.ri(4, dst, y.v - 2); if (!optFloor) a.rr(0x29, RAX, dst); }
    } else {
      if (imm && y.v != 0) { checkTags(x, y, s.from); refs[RDX]++; Ent c{REG, 0, 0}; int r = alloc(); refs[RDX]--; a.movi(r, y.v); c.r = r; y = c; }
      else {
        y = reg(y); s.y = y;
        checkTags(x, y, s.from);
        a.rr(0x85, y.r, y.r);
        s.from.push_back(a.jcc(CC_E));
      }
      if (optFloor) { a.mov(RAX, x.r); a.rr(0x31, y.r, RAX); s.from.push_back(a.jcc(CC_S)); }
      a.mov(RAX, x.r);
      a.b(0x48); a.b(0x99);
      a.b(0x48 | y.r >> 3); a.b(0xf7); a.b(0xf8 | (y.r & 7));
      if (op == DIV) { a.rr(0x01, RAX, RAX); s.from.push_back(a.jcc(CC_O)); a.mov(dst, RAX); }
      else a.mov(dst, RDX);
    }
    s.back = a.p;
    stubs.push_back(s);
    rel(x); rel(y);
    push({REG, dst, 0});
  }
  // a - b followed by a conditional jump
  void compare(bool neg, size_t target) {
    Ent y = pop(), x = pop();
    int cc = neg ? CC_L : CC_E;
    if (x.k == CONST && y.k != CONST) { std::swap(x, y); if (neg) cc = CC_G; }
    x = reg(x);
    const int64_t LIM = (int64_t)1 << 60;
    if (y.k == CONST && !(smallConst(y) && y.v > -LIM && y.v < LIM)) y = reg(y);
    if (y.k != CONST) y = reg(y);
    flush();
    if (y.k == CONST) {
      if (y.v == 0) a.rr(0x85, x.r, x.r);
      else if (imm32(y.v)) a.ri(7, x.r, y.v);
      else { a.movi(RDX, y.v); a.rr(0x39, RDX, x.r); }
      fix.push_back({a.jcc(cc), target});
      return;
    }
    Stub s{{}, nullptr, x, y, 0, tCmp, -1, cc == CC_L ? CC_S : cc == CC_G ? CC_G : CC_E, target};
    if (neg) {
      checkTags(x, y, s.from);
      a.rr(0x39, y.r, x.r);
      fix.push_back({a.jcc(cc), target});
    } else {
      a.rr(0x39, y.r, x.r);
      fix.push_back({a.jcc(cc), target});
      a.mov(RAX, x.r); a.rr(0x21, y.r, RAX); a.test1(RAX);
      s.from.push_back(a.jcc(CC_NE));
    }
    s.back = a.p;
    stubs.push_back(s);
  }
  // Effective address in a register; bounds failure goes to the stub.
  int address(Ent &x, std::vector<uint8_t *> &from) {
    int r = x.r;
    if (x.k == REGK) { a.rm(0x8d, RAX, x.r, x.v); r = RAX; }
    a.rr(0x39, R13, r);
    from.push_back(a.jcc(CC_AE));
    return r;
  }
  static const int64_t DIRECT = 1 << 17;                 // tagged; the initial heap limit

  // ---- chains of tests ----
  // A test reads a constant address, may subtract a constant, and jumps on zero or negative.
  bool isTest(size_t i, int64_t &addr, int64_t &k, size_t &j) {
    if (i + 2 >= prog.size() || prog[i].op != PUSH || prog[i + 1].op != LOAD) return false;
    addr = prog[i].arg; k = 0;
    if (addr < 0 || isBig(addr) || addr >= DIRECT) return false;
    if (prog[i + 2].op == JZ || prog[i + 2].op == JN) { j = i + 2; return true; }
    if (i + 4 >= prog.size() || prog[i + 2].op != PUSH || prog[i + 3].op != SUB || (prog[i + 4].op != JZ && prog[i + 4].op != JN)) return false;
    k = prog[i + 2].arg; j = i + 4;
    if (isBig(k) || k > (1 << 24) || k < -(1 << 24)) return false;
    k >>= 1;
    return true;
  }
  static const int64_t FAR = (int64_t)1 << 40;
  struct Part { int64_t lo, hi; size_t to; };
  // Which instruction follows the tests for each value in lo..hi? Tests have no effects, so they can be decided here.
  void walk(size_t i, int64_t addr, int64_t lo, int64_t hi, int depth, std::vector<Part> &out, std::vector<size_t> &seen) {
    if (lo > hi) return;
    size_t entry = prog.size();                          // the first label on the way: a place that can be jumped to
    for (int n = 0; n < 40 && (prog[i].op == LABEL || prog[i].op == JMP); n++) {
      if (prog[i].op == LABEL && isTarget[i] && entry == prog.size()) entry = i;
      i = prog[i].op == JMP ? (size_t)prog[i].arg : i + 1;
    }
    int64_t a2, k; size_t j;
    if (depth > 60 || seen.size() > 4000 || !isTest(i, a2, k, j) || a2 != addr) { out.push_back({lo, hi, entry}); return; }
    seen.push_back(i);
    size_t to = (size_t)prog[j].arg;
    if (prog[j].op == JN) {
      walk(to, addr, lo, std::min(hi, k - 1), depth + 1, out, seen);
      walk(j + 1, addr, std::max(lo, k), hi, depth + 1, out, seen);
    } else {
      walk(j + 1, addr, lo, std::min(hi, k - 1), depth + 1, out, seen);
      if (k >= lo && k <= hi) walk(to, addr, k, k, depth + 1, out, seen);
      walk(j + 1, addr, std::max(lo, k + 1), hi, depth + 1, out, seen);
    }
  }
  Tree &tree(size_t i) {
    auto it = trees.find(i);
    if (it != trees.end()) return it->second;
    Tree &t = trees[i];
    int64_t addr, k; size_t j;
    if (!isTest(i, addr, k, j)) return t;
    std::vector<Part> parts; std::vector<size_t> seen;
    walk(i, addr, -FAR, FAR, 0, parts, seen);
    int64_t lo = FAR, hi = -FAR;
    for (Part &p : parts) { if (p.lo > -FAR) lo = std::min(lo, p.lo); if (p.hi < FAR) hi = std::max(hi, p.hi); }
    std::sort(seen.begin(), seen.end());
    seen.erase(std::unique(seen.begin(), seen.end()), seen.end());
    if (seen.size() < 5 || seen.size() > 4000 || lo > hi || hi - lo > 2000) return t;
    for (Part &p : parts) if (p.to == prog.size()) return t;
    t.ok = true; t.lo = lo; t.to.assign((size_t)(hi - lo + 1), i);
    for (Part &p : parts) for (int64_t v = std::max(lo, p.lo); v <= std::min(hi, p.hi); v++) t.to[(size_t)(v - lo)] = p.to;
    for (size_t x : seen) if (x != i) inner[x] = true;
    return t;
  }
  bool starts(size_t i) { if (inner[i]) return false; auto it = trees.find(i); return it != trees.end() && it->second.ok; }
  // Jump straight to where the chain of tests at i leads; returns the jump taken for values outside the table.
  uint8_t *dispatch(size_t i, Tree &t) {
    flush();
    const Ent *e = recall(prog[i].arg);
    if (e && e->k == REG) a.mov(RAX, e->r); else a.rm(0x8b, RAX, RBX, prog[i].arg * 4);
    a.b(0x48); a.b(0xd1); a.b(0xc8);                     // ror rax, 1: a big integer becomes an enormous index
    if (t.lo) a.ri(5, RAX, t.lo);
    a.ri(7, RAX, (int64_t)t.to.size() - 1);
    uint8_t *out = a.jcc(CC_A);
    a.b(0x48); a.b(0x8d); a.b(0x15); a.d(0);             // lea rdx, [rip + table]
    t.uses.push_back(a.p);
    a.b(0xff); a.b(0x24); a.b(0xc2);                     // jmp [rdx + rax*8]
    return out;
  }
  // A jump to a few plain instructions followed by a dispatch gets its own copy of them,
  // so that the processor can predict each place separately.
  bool copyDispatch(size_t i) {
    for (int n = 0; n < 40 && (prog[i].op == LABEL || prog[i].op == JMP); n++) i = prog[i].op == JMP ? (size_t)prog[i].arg : i + 1;
    size_t j = i;
    for (;; j++) {
      if (j > i + 14 || j + 1 >= prog.size()) return false;
      if (starts(j)) break;
      Op o = prog[j].op, nx = prog[j + 1].op;
      if (o > ADD && o != SUB && o != LOAD && o != STORE && o != LABEL) return false;
      if (o == SUB && (nx == JZ || nx == JN)) return false;
    }
    Tree &t = tree(j);
    if (t.to.size() < 16) return false;
    for (size_t k = i; k < j; k++) if (prog[k].op != LABEL) { if (freeRegs() < 5) flush(); step(k, false); }
    t.outs.push_back(dispatch(j, t));
    forgetAll();
    return true;
  }

  // Compile instruction i (and the next one if they belong together).
  void step(size_t &i, bool real) {
    const Ins &in = prog[i];
    Op nx = i + 1 < prog.size() ? prog[i + 1].op : END;
    switch (in.op) {
      case PUSH: push({CONST, 0, in.arg}); break;
      case DUP: case COPY: {
        size_t k = in.op == DUP ? 0 : (size_t)in.arg;
        if (k > 100000000) die(4, "copy from outside the stack");
        if (k < vs.size()) {
          Ent &e = vs[vs.size() - 1 - k];
          if (e.k == REGK || e.k == SLOT) e = reg(e);
          Ent c = e;
          if (c.k == REG) refs[c.r]++;
          push(c);
        } else push({SLOT, 0, base - (int64_t)(k - vs.size()) - 1});
        break;
      }
      case SWAP: {
        Ent y = pop(), x = pop();
        if (y.k == SLOT) y = reg(y);
        if (x.k == SLOT) x = reg(x);
        push(y); push(x);
        break;
      }
      case DROP: rel(pop()); break;
      case SLIDE: {
        Ent t = pop();
        if (t.k == SLOT) t = reg(t);
        int64_t k = in.arg;
        while (k > 0 && !vs.empty()) { rel(pop()); k--; }
        if (k > 100000000) die(4, "slide past the end of the stack");
        base -= (int)k;
        push(t);
        break;
      }
      case ADD: binary(ADD, tAdd); break;
      case SUB:
        if (nx == JZ || nx == JN) { compare(nx == JN, (size_t)prog[i + 1].arg); i++; if (real) at[i] = a.p; }
        else binary(SUB, tSub);
        break;
      case MUL: binary(MUL, tMul); break;
      case DIV: binary(DIV, tDiv); break;
      case MOD: {
        if (nx == JZ && !vs.empty() && smallConst(vs.back())) {
          int64_t v = vs.back().v;
          if (v > 2 && v < ((int64_t)1 << 30) && ((v >> 1) & ((v >> 1) - 1)) == 0) {
            Ent y = pop(), x = reg(pop());
            flush();
            Stub s{{}, nullptr, x, y, 0, tMod, -1, CC_E, (size_t)prog[i + 1].arg};
            a.test1(x.r);
            s.from.push_back(a.jcc(CC_NE));
            a.b(0x48 | x.r >> 3); a.b(0xf7); a.b(0xc0 | (x.r & 7)); a.d(v - 2);
            fix.push_back({a.jcc(CC_E), (size_t)prog[i + 1].arg});
            s.back = a.p;
            stubs.push_back(s);
            i++; if (real) at[i] = a.p;
            break;
          }
        }
        binary(MOD, tMod);
        break;
      }
      case LOAD: {
        Ent x = pop();
        if (x.k == CONST && x.v >= 0 && !isBig(x.v) && x.v < DIRECT) {
          if (const Ent *e = recall(x.v)) {
            if (e->k == REG) refs[e->r]++;
            push(*e);
            break;
          }
          int d = alloc();
          a.rm(0x8b, d, RBX, x.v * 4);
          remember(x.v, {REG, d, 0});
          push({REG, d, 0});
          break;
        }
        if (x.k != REGK) x = reg(x);
        int d = alloc();
        Stub s{{}, nullptr, x, {CONST, 0, 0}, 0, tLoad, d, -1, 0};
        int r = address(x, s.from);
        a.rx(0x8b, d, r);
        s.back = a.p;
        stubs.push_back(s);
        rel(x);
        push({REG, d, 0});
        break;
      }
      case STORE: {
        Ent y = pop(), x = pop();
        bool imm = y.k == CONST && imm32(y.v);
        if (!imm) y = reg(y);
        if (x.k == CONST && x.v >= 0 && !isBig(x.v) && x.v < DIRECT) {
          if (imm) { a.b(0x48); a.b(0xc7); a.b(0x83); a.d(x.v * 4); a.d(y.v); }
          else a.rm(0x89, y.r, RBX, x.v * 4);
          remember(x.v, y);
        } else {
          if (x.k != REGK) x = reg(x);
          Stub s{{}, nullptr, x, y, 0, tStore, -1, -1, 0};
          int r = address(x, s.from);
          if (imm) { a.b(0x48 | (r >> 3) << 1); a.b(0xc7); a.b(4); a.b(0x80 | (r & 7) << 3 | 3); a.d(y.v); }
          else a.rx(0x89, y.r, r);
          s.back = a.p;
          stubs.push_back(s);
          forgetAll();                                   // the address may be any of the remembered ones
        }
        rel(x); rel(y);
        break;
      }
      case LABEL:
        if (!isTarget[i]) break;                         // nothing jumps here: simply go on
        flush(); forgetAll();
        if (real) at[i] = a.p;
        break;
      case CALL: flush(); fix.push_back({a.call(), (size_t)in.arg}); forgetAll(); break;
      case JMP:
        if (real && copyDispatch(i)) break;
        flush(); fix.push_back({a.jmp(), (size_t)in.arg}); forgetAll();
        break;
      case JZ: case JN: {
        Ent x = reg(pop());
        flush();
        a.rr(0x85, x.r, x.r);
        fix.push_back({a.jcc(in.op == JZ ? CC_E : CC_S), (size_t)in.arg});
        break;
      }
      case RET: flush(); a.b(0xc3); forgetAll(); break;
      case END: flush(); Asm::patch(a.jmp(), tEnd); break;
      default: {
        Ent x = pop();
        if (x.k != CONST) x = reg(x);
        loadTo(RAX, x);
        rel(x);
        Asm::patch(a.call(), in.op == PUTC ? tPutc : in.op == PUTN ? tPutn : in.op == GETC ? tGetc : tGetn);
        if (in.op == GETC || in.op == GETN) forgetAll();
      }
    }
  }
  static const size_t FARJUMP = 16384;                   // longer jumps do not join regions: one dispatcher would join them all
  void prepare() {
    size_t n = prog.size();
    at = (uint8_t **)mmap(nullptr, n * sizeof *at, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
    if (at == MAP_FAILED) die(5, "cannot reserve memory");
    isTarget.resize(n + 1); inner.resize(n + 1);
    size_t reach = 0;                                    // the furthest place jumped to so far
    regions.push_back(0);
    for (size_t i = 0; i < n; i++) {
      Op op = prog[i].op;
      if (op < CALL || op > END) continue;
      size_t t = (size_t)prog[i].arg;
      if (op != RET && op != END) isTarget[t] = true;
      if ((op == JMP || op == JZ || op == JN) && t + FARJUMP > i && t < i + FARJUMP) {
        reach = std::max(reach, t);
        while (regions.back() > t) regions.pop_back();
      }
      if ((op == JMP || op == RET || op == END) && reach <= i && i + 1 < n) regions.push_back(i + 1);
    }
    regions.push_back(n);
  }
  Later &waiting(size_t i) {
    Later &l = later[i];
    if (!l.stub) { l.stub = a.p; a.b(0xb8); a.d((int64_t)i); Asm::patch(a.jmp(), tLazy); }
    return l;
  }
  void compile(size_t from, size_t to) {
    vs.clear(); known.clear(); base = 0; memset(refs, 0, sizeof refs);
    for (size_t i = from; i + 1 < to; i++) if (prog[i].op == PUSH && prog[i + 1].op == LOAD && !inner[i]) tree(i);
    for (size_t i = from; i < to; i++) {
      if (freeRegs() < 5) { forgetAll(); if (freeRegs() < 5) flush(); }
      at[i] = a.p;
      if (starts(i)) {
        Tree &t = tree(i);
        t.outs.push_back(dispatch(i, t));
        forgetAll();
        t.rest = a.p;                                    // the tests themselves, for values outside the table
      }
      step(i, true);
    }
    emitStubs();
    for (auto &f : fix) {
      if (at[f.second]) { Asm::patch(f.first, at[f.second]); continue; }
      Later &l = waiting(f.second);
      l.sites.push_back(f.first);
      Asm::patch(f.first, l.stub);
    }
    fix.clear();
    for (auto &kv : trees) if (!kv.second.uses.empty()) for (size_t x : kv.second.to) if (!at[x]) waiting(x);
    while ((uintptr_t)a.p % 8) a.b(0xcc);
    for (auto &kv : trees) {
      if (kv.second.uses.empty()) continue;
      for (uint8_t *o : kv.second.outs) Asm::patch(o, kv.second.rest);
      for (uint8_t *u : kv.second.uses) Asm::patch(u, a.p);
      for (size_t x : kv.second.to) {
        if (!at[x]) later[x].cells.push_back((uint8_t **)a.p);
        a.q((int64_t)(at[x] ? at[x] : later[x].stub));
      }
    }
    trees.clear();
  }
  // The code for instruction i, compiling its region and redirecting the calls that waited for it.
  uint8_t *enter(size_t i) {
    if (!at[i]) {
      auto r = std::upper_bound(regions.begin(), regions.end(), i);
      size_t from = r[-1], to = *r;
      compile(from, to);
      for (size_t k = from; k < to; k++) {
        if (prog[k].op != LABEL || !isTarget[k]) continue;
        auto l = later.find(k);
        if (l == later.end()) continue;
        for (uint8_t *s : l->second.sites) Asm::patch(s, at[k]);
        for (uint8_t **c : l->second.cells) *c = at[k];
        later.erase(l);
      }
    }
    return at[i];
  }
};
static Jit *theJit;
extern "C" { static uint8_t *lazyEnter(size_t i) { return theJit->enter(i); } }

static bool jitRun() {
  Jit &j = *(theJit = new Jit);
  size_t size = prog.size() * 200 + 65536;
  j.a.buf = j.a.p = (uint8_t *)mmap(nullptr, size, PROT_READ | PROT_WRITE | PROT_EXEC, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
  if (j.a.buf == MAP_FAILED) return false;
  j.tAdd = j.thunk(hAdd); j.tSub = j.thunk(hSub); j.tMul = j.thunk(hMul); j.tDiv = j.thunk(hDiv);
  j.tMod = j.thunk(hMod); j.tCmp = j.thunk(hCmp); j.tLoad = j.thunk(hLoad); j.tStore = j.thunk(hStore);
  j.tPutc = j.thunk(hPutc); j.tPutn = j.thunk(hPutn); j.tGetc = j.thunk(hGetc); j.tGetn = j.thunk(hGetn);
  j.tEnd = j.thunk(hEnd); j.tRet = j.thunk(hRetEmpty);
  // entry(heap, stack, limit, ctx, callTop)
  uint8_t *entry = j.a.p;
  Asm &a = j.a;
  a.mov(RBX, 7); a.mov(R12, 6); a.mov(R13, 2); a.mov(R14, 1);
  a.ri(4, RSP, -16);
  a.rm(0x89, RSP, R14, offsetof(Ctx, cRsp));
  a.mov(RSP, 8);
  a.movi(RAX, (int64_t)j.tRet);
  a.b(0x50);
  uint8_t *start = a.jmp();
  // called with the number of an instruction in rax: compile it and go there
  j.tLazy = a.p;
  a.rm(0x89, RSP, R14, offsetof(Ctx, wsRsp));
  a.rm(0x8b, RSP, R14, offsetof(Ctx, cRsp));
  a.mov(7, RAX);
  a.movi(RAX, (int64_t)lazyEnter);
  a.b(0xff); a.b(0xd0);
  a.rm(0x8b, RSP, R14, offsetof(Ctx, wsRsp));
  a.b(0xff); a.b(0xe0);
  j.prepare();
  Asm::patch(start, j.enter(0));
  if (optBatch) for (size_t i = 0; i + 1 < j.regions.size(); i++) j.enter(j.regions[i]);   // copies of the process share the code
  callBase = reserve(STACK_BYTES + 2 * GUARD);
  mprotect(callBase, GUARD, PROT_NONE);
  callBase += GUARD;
  ((void (*)(cell *, cell *, u64, Ctx *, char *))entry)(heap, stackBase, ctx.limit, &ctx, callBase + STACK_BYTES);
  return true;
}

// Turns the sampled code addresses into instruction numbers; what is outside the compiled program counts as one past its end.
static void showSamples() {
  if (!theJit) return;
  std::vector<std::pair<u64, size_t>> code;
  for (size_t i = 0; i < prog.size(); i++) if (theJit->at[i]) code.push_back({(u64)theJit->at[i], i});
  std::sort(code.begin(), code.end());
  std::unordered_map<size_t, size_t> n;
  for (u64 x : samples) {
    auto k = std::upper_bound(code.begin(), code.end(), std::make_pair(x, ~(size_t)0));
    n[k == code.begin() || x >= (u64)theJit->a.p ? prog.size() : k[-1].second]++;
  }
  for (auto &k : n) dprintf(2, "%zu %zu\n", k.first, k.second);
}
