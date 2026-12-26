// A quick interpreter for processors that jit.h does not support, also available as --quick.
// The program becomes a list of steps, each with the address of the code that does it. Frequent groups of instructions
// become one step. The top of the stack is kept in a variable, the rest lies in memory.
#pragma once

struct Step { const void *code; cell a; const Step *to; };

static void quickRun() {
  static const int64_t DIRECT = 1 << 17;                 // tagged; the initial heap limit: cells below need no check
  auto isVar = [](const Ins &i) { return i.op == PUSH && i.arg >= 0 && !isBig(i.arg) && i.arg < DIRECT; };
  auto isShort = [](const Ins &i) { return i.op == PUSH && !isBig(i.arg) && i.arg == (cell)(int32_t)i.arg; };
  size_t n = prog.size();
  std::vector<Step> steps;
  steps.reserve(n * 2 / 3 + 16);
  std::vector<u32> at(n + 1), jumps;                     // where an instruction's step is; steps whose target is still an instruction
  auto put = [&](const void *code, cell a = 0) { steps.push_back({code, a, nullptr}); };
  auto jump = [&](const void *code, cell to, cell a = 0) {
    size_t t = (size_t)to;
    for (int k = 0; k < 40 && (prog[t].op == LABEL || prog[t].op == JMP); k++) t = prog[t].op == JMP ? (size_t)prog[t].arg : t + 1;
    jumps.push_back((u32)steps.size());
    steps.push_back({code, a, (const Step *)t});
  };
  // Only labels are jumped to, and no group contains one.
  for (size_t i = 0; i < n; i++) {
    at[i] = (u32)steps.size();
    const Ins *p = &prog[i];
    size_t left = n - i;
    auto is = [&](size_t k, Op op) { return k < left && p[k].op == op; };
    auto isJump = [&](size_t k) { return is(k, JZ) || is(k, JN); };
    switch (p->op) {
      case PUSH:
        if (isVar(*p) && is(1, LOAD)) {
          if (left > 4 && isShort(p[2])) {
            cell both = (cell)((u64)p[2].arg << 32) | p->arg;
            if (is(3, SUB) && isJump(4)) { jump(is(4, JZ) ? &&varIs : &&varLess, p[4].arg, both); i += 4; break; }
            if (is(3, ADD) && is(4, LOAD)) { put(&&varField, both); i += 4; break; }
            if (is(3, ADD)) { put(&&varPlus, both); i += 3; break; }
          }
          if (isJump(2)) { jump(is(2, JZ) ? &&varIs : &&varLess, p[2].arg, p->arg); i += 2; break; }
          put(&&var, p->arg); i++; break;
        }
        if (isVar(*p) && is(1, SWAP) && is(2, STORE)) { put(&&setVar, p->arg); i += 2; break; }
        if (isVar(*p) && left > 2 && isShort(p[1]) && is(2, STORE)) { put(&&setConst, (cell)((u64)p[1].arg << 32) | p->arg); i += 2; break; }
        if (isShort(*p)) {
          if (is(1, SUB) && isJump(2)) { jump(is(2, JZ) ? &&isConst : &&lessConst, p[2].arg, p->arg); i += 2; break; }
          if (is(1, ADD) && is(2, LOAD)) { put(&&field, p->arg); i += 2; break; }
          if (is(1, ADD) || is(1, SUB)) { put(&&plus, is(1, ADD) ? p->arg : -p->arg); i++; break; }
        }
        put(&&push, p->arg); break;
      case DUP: put(&&dup); break;
      case COPY: if (p->arg > 100000000) put(&&outside); else if (p->arg) put(&&copy, p->arg); else put(&&dup); break;
      case SWAP: put(&&swap); break;
      case DROP: put(&&drop); break;
      case SLIDE: if (p->arg > 100000000) put(&&outside); else put(&&slide, p->arg); break;
      case ADD: put(&&add); break;
      case SUB:
        if (isJump(1)) { jump(is(1, JZ) ? &&same : &&less, p[1].arg); i++; break; }
        put(&&sub); break;
      case MUL: put(&&mul); break;
      case DIV: put(&&div); break;
      case MOD: put(&&mod); break;
      case STORE: put(&&store); break;
      case LOAD: put(&&load); break;
      case LABEL: break;
      case CALL: jump(&&call, p->arg); break;
      case JMP: jump(&&jmp, p->arg); break;
      case JZ: jump(&&jz, p->arg); break;
      case JN: jump(&&jn, p->arg); break;
      case RET: put(&&ret); break;
      case END: put(&&end); break;
      case PUTC: put(&&putc_); break;
      case PUTN: put(&&putn); break;
      case GETC: put(&&getc_); break;
      case GETN: put(&&getn); break;
    }
  }
  for (u32 j : jumps) steps[j].to = &steps[at[(size_t)steps[j].to]];
  Step bottom{&&empty, 0, nullptr};

  callBase = reserve(STACK_BYTES + 2 * GUARD);
  osGuard(callBase, GUARD);
  callBase += GUARD;
  const Step **calls = (const Step **)(callBase + STACK_BYTES);
  *--calls = &bottom;
  cell *sp = stackBase, t = 0, *const mem = heap;        // t is the top; the one below it is sp[-1]
  const Step *pc = steps.data(), *s;
  ctx.limit = std::max<u64>(ctx.limit, 2 * DIRECT);
  if (!osCommit(heap, ctx.limit * 4)) die(5, "memory limit exceeded");
  // For the functions that may collect big integers: everything alive must be where the collector looks.
#define HELP(f, x, y) (ctx.a = (x), ctx.b = (y), ctx.sp = sp, ctx.save[0] = t, f(&ctx))
#define NEXT { s = pc++; goto *s->code; }
#define SMALL(x, y) __builtin_expect(!(((x) | (y)) & 1), 1)
#define VAR (mem[(u32)s->a >> 1])
#define HIGH (s->a >> 32)
  cell x, y;
  NEXT
  push: *sp++ = t; t = s->a; NEXT
  dup: *sp++ = t; NEXT
  copy: x = sp[-s->a]; *sp++ = t; t = x; NEXT
  swap: x = sp[-1]; sp[-1] = t; t = x; NEXT
  drop: t = *--sp; NEXT
  slide: sp -= s->a; NEXT
  outside: die(4, "copy or slide past the end of the stack");
  add: x = sp[-1]; if (!(SMALL(x, t) && !__builtin_add_overflow(x, t, &y))) y = HELP(hAdd, x, t); t = y; sp--; NEXT
  sub: x = sp[-1]; if (!(SMALL(x, t) && !__builtin_sub_overflow(x, t, &y))) y = HELP(hSub, x, t); t = y; sp--; NEXT
  mul: x = sp[-1]; if (!(SMALL(x, t) && !__builtin_mul_overflow(x, t >> 1, &y))) y = HELP(hMul, x, t); t = y; sp--; NEXT
  div: x = sp[-1]; if (SMALL(x, t) && t > 0 && (x >= 0 || !optFloor)) y = x / t * 2; else y = HELP(hDiv, x, t); t = y; sp--; NEXT
  mod: x = sp[-1]; if (SMALL(x, t) && t > 0 && (x >= 0 || !optFloor)) y = x % t; else y = HELP(hMod, x, t); t = y; sp--; NEXT
  plus: if (!(SMALL(t, 0) && !__builtin_add_overflow(t, s->a, &y))) y = HELP(hAdd, t, s->a); t = y; NEXT
  field: if (!(SMALL(t, 0) && !__builtin_add_overflow(t, s->a, &y))) y = HELP(hAdd, t, s->a); t = y;
  load: if (__builtin_expect((u64)t < ctx.limit, 1)) t = mem[t >> 1]; else t = HELP(hLoad, t, 0); NEXT
  store: x = sp[-1]; if (__builtin_expect((u64)x < ctx.limit, 1)) mem[x >> 1] = t; else HELP(hStore, x, t); t = sp[-2]; sp -= 2; NEXT
  var: *sp++ = t; t = mem[s->a >> 1]; NEXT
  varPlus: *sp++ = t; t = VAR; if (!(SMALL(t, 0) && !__builtin_add_overflow(t, HIGH, &y))) y = HELP(hAdd, t, HIGH); t = y; NEXT
  varField: *sp++ = t; t = VAR; if (!(SMALL(t, 0) && !__builtin_add_overflow(t, HIGH, &y))) y = HELP(hAdd, t, HIGH); t = y; goto load;
  setVar: mem[s->a >> 1] = t; t = *--sp; NEXT
  setConst: VAR = HIGH; NEXT
  varIs: if (VAR == HIGH) pc = s->to; NEXT
  varLess: if (VAR < HIGH) pc = s->to; NEXT              // the order of big integers and small constants is that of the cells
  isConst: x = t; t = *--sp; if (x == s->a) pc = s->to; NEXT
  lessConst: x = t; t = *--sp; if (x < s->a) pc = s->to; NEXT
  same: x = sp[-1]; if (SMALL(x, t)) y = x != t; else y = HELP(hCmp, x, t); t = sp[-2]; sp -= 2; if (!y) pc = s->to; NEXT
  less: x = sp[-1]; if (SMALL(x, t)) y = x < t ? -1 : 0; else y = HELP(hCmp, x, t); t = sp[-2]; sp -= 2; if (y < 0) pc = s->to; NEXT
  jz: x = t; t = *--sp; if (!x) pc = s->to; NEXT
  jn: x = t; t = *--sp; if (x < 0) pc = s->to; NEXT
  jmp: pc = s->to; NEXT
  call: *--calls = pc; pc = s->to; NEXT
  ret: pc = *calls++; NEXT
  empty: hRetEmpty(&ctx);
  end: ctx.sp = sp; hEnd(&ctx);
  putc_: x = t; t = *--sp; HELP(hPutc, x, 0); NEXT
  putn: x = t; t = *--sp; HELP(hPutn, x, 0); NEXT
  getc_: x = t; t = *--sp; HELP(hGetc, x, 0); NEXT
  getn: x = t; t = *--sp; HELP(hGetn, x, 0); NEXT
#undef HELP
#undef NEXT
#undef SMALL
#undef VAR
#undef HIGH
}
