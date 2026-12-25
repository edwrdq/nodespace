// x86-64 compiler for Whitespace.
// Inside a basic block the top of the stack is tracked symbolically and kept in
// registers; at block boundaries everything is written back to the real stack.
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
enum { CC_O = 0, CC_AE = 3, CC_E = 4, CC_NE = 5, CC_S = 8, CC_L = 12, CC_G = 15 };

struct Jit {
  Asm a;
  std::vector<uint8_t *> at;                             // code address of each instruction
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
  uint8_t *tAdd, *tSub, *tMul, *tDiv, *tMod, *tCmp, *tLoad, *tStore, *tPutc, *tPutn, *tGetc, *tGetn, *tEnd, *tRet;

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
  void compile() {
    size_t n = prog.size();
    at.resize(n);
    const int64_t DIRECT = 1 << 17;  // tagged; the initial heap limit
    std::vector<bool> isTarget(n + 1);
    for (size_t i = 0; i < n; i++) {
      const Ins &in = prog[i];
      if (freeRegs() < 5) flush();
      at[i] = a.p;
      Op nx = i + 1 < n ? prog[i + 1].op : END;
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
          if (nx == JZ || nx == JN) { compare(nx == JN, (size_t)prog[i + 1].arg); at[++i] = a.p; }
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
              at[++i] = a.p;
              break;
            }
          }
          binary(MOD, tMod);
          break;
        }
        case LOAD: {
          Ent x = pop();
          if (x.k == CONST && x.v >= 0 && !isBig(x.v) && x.v < DIRECT) {
            int d = alloc();
            a.rm(0x8b, d, RBX, x.v * 4);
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
          } else {
            if (x.k != REGK) x = reg(x);
            Stub s{{}, nullptr, x, y, 0, tStore, -1, -1, 0};
            int r = address(x, s.from);
            if (imm) { a.b(0x48 | (r >> 3) << 1); a.b(0xc7); a.b(4); a.b(0x80 | (r & 7) << 3 | 3); a.d(y.v); }
            else a.rx(0x89, y.r, r);
            s.back = a.p;
            stubs.push_back(s);
          }
          rel(x); rel(y);
          break;
        }
        case LABEL: flush(); at[i] = a.p; break;
        case CALL: flush(); fix.push_back({a.call(), (size_t)in.arg}); break;
        case JMP: flush(); fix.push_back({a.jmp(), (size_t)in.arg}); break;
        case JZ: case JN: {
          Ent x = reg(pop());
          flush();
          a.rr(0x85, x.r, x.r);
          fix.push_back({a.jcc(in.op == JZ ? CC_E : CC_S), (size_t)in.arg});
          break;
        }
        case RET: flush(); a.b(0xc3); break;
        case END: flush(); Asm::patch(a.jmp(), tEnd); break;
        default: {
          Ent x = pop();
          if (x.k != CONST) x = reg(x);
          loadTo(RAX, x);
          rel(x);
          Asm::patch(a.call(), in.op == PUTC ? tPutc : in.op == PUTN ? tPutn : in.op == GETC ? tGetc : tGetn);
        }
      }
    }
    emitStubs();
    for (auto &f : fix) Asm::patch(f.first, at[f.second]);
  }
};

static bool jitRun() {
  Jit j;
  size_t size = prog.size() * 200 + 65536;
  j.a.buf = j.a.p = (uint8_t *)mmap(nullptr, size, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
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
  j.compile();
  if (mprotect(j.a.buf, size, PROT_READ | PROT_EXEC)) return false;
  callBase = reserve(STACK_BYTES + 2 * GUARD);
  mprotect(callBase, GUARD, PROT_NONE);
  callBase += GUARD;
  j.fix = {}; j.at = {}; j.stubs = {};
  ((void (*)(cell *, cell *, u64, Ctx *, char *))entry)(heap, stackBase, ctx.limit, &ctx, callBase + STACK_BYTES);
  return true;
}
