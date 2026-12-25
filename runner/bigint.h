// Arbitrary precision integers and the tagged 64-bit cell used by the runner.
// small integer n  -> n << 1            (low bit 0, 63-bit range)
// big positive     -> 1<<62 | ptr | 1
// big negative     -> 1<<63 | ptr | 1
// With this encoding the sign of a cell and its order against small constants
// can be tested directly on the 64-bit word.
#pragma once
#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <unordered_set>
#include <vector>

typedef int64_t cell;
typedef uint64_t u64;
typedef unsigned __int128 u128;
typedef uint32_t u32;

struct Big {
  u32 n;          // limbs used
  bool immortal;  // a literal in the program text
  bool mark;
  u64 d[1];
};

static const u64 PTR_MASK = 0x0000fffffffffffeULL;
static const cell SMALL_MAX = ((cell)1 << 62) - 1, SMALL_MIN = -((cell)1 << 62);
static inline bool isBig(cell c) { return c & 1; }
static inline Big *bigPtr(cell c) { return (Big *)((u64)c & PTR_MASK); }
static inline bool isNeg(cell c) { return c < 0; }

static std::vector<Big *> gBigs;
static size_t gBigBytes = 0, gBigThreshold = 64u << 20;

static Big *bigAlloc(size_t n) {
  size_t bytes = sizeof(Big) + (n ? n - 1 : 0) * 8;
  Big *b = (Big *)malloc(bytes);
  if (!b) abort();
  b->n = (u32)n;
  b->immortal = b->mark = false;
  gBigs.push_back(b);
  gBigBytes += bytes + 16;
  return b;
}

// Read-only view of a cell's magnitude.
struct Mag {
  const u64 *d;
  u32 n;
  bool neg;
  u64 tmp;
  explicit Mag(cell c) {
    if (isBig(c)) {
      Big *b = bigPtr(c);
      d = b->d; n = b->n; neg = c < 0; tmp = 0;
    } else {
      int64_t v = c >> 1;
      neg = v < 0;
      tmp = neg ? (u64)0 - (u64)v : (u64)v;
      n = tmp ? 1 : 0;
      d = &tmp;
    }
  }
  Mag(const Mag &) = delete;
};

static cell bigFinish(Big *b, bool neg) {
  while (b->n && b->d[b->n - 1] == 0) b->n--;
  if (b->n == 0) return 0;
  if (b->n == 1) {
    u64 v = b->d[0];
    if (!neg && v <= (u64)SMALL_MAX) return (cell)(v << 1);
    if (neg && v <= (u64)1 << 62) return (cell)((u64)0 - (v << 1));
  }
  return (cell)((u64)b | 1 | (neg ? (u64)1 << 63 : (u64)1 << 62));
}

static int magCmp(const u64 *a, u32 an, const u64 *b, u32 bn) {
  if (an != bn) return an < bn ? -1 : 1;
  for (u32 i = an; i-- > 0;)
    if (a[i] != b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

static cell bigAddSigned(const Mag &a, const Mag &b, bool flip) {
  bool bneg = b.neg != flip;
  if (a.neg == bneg) {
    const Mag &x = a.n >= b.n ? a : b, &y = a.n >= b.n ? b : a;
    Big *r = bigAlloc(x.n + 1);
    u64 carry = 0;
    for (u32 i = 0; i < x.n; i++) {
      u128 s = (u128)x.d[i] + (i < y.n ? y.d[i] : 0) + carry;
      r->d[i] = (u64)s;
      carry = (u64)(s >> 64);
    }
    r->d[x.n] = carry;
    return bigFinish(r, a.neg);
  }
  int c = magCmp(a.d, a.n, b.d, b.n);
  if (c == 0) return 0;
  const Mag &x = c > 0 ? a : b, &y = c > 0 ? b : a;
  Big *r = bigAlloc(x.n);
  u64 borrow = 0;
  for (u32 i = 0; i < x.n; i++) {
    u64 yi = i < y.n ? y.d[i] : 0;
    u128 s = (u128)x.d[i] - yi - borrow;
    r->d[i] = (u64)s;
    borrow = (u64)(s >> 64) & 1;
  }
  return bigFinish(r, c > 0 ? a.neg : bneg);
}
static cell cellAdd(cell x, cell y) { Mag a(x), b(y); return bigAddSigned(a, b, false); }
static cell cellSub(cell x, cell y) { Mag a(x), b(y); return bigAddSigned(a, b, true); }

static cell cellMul(cell x, cell y) {
  Mag a(x), b(y);
  if (!a.n || !b.n) return 0;
  Big *r = bigAlloc(a.n + b.n);
  memset(r->d, 0, (a.n + b.n) * 8);
  for (u32 i = 0; i < a.n; i++) {
    u64 carry = 0, ai = a.d[i];
    if (!ai) continue;
    for (u32 j = 0; j < b.n; j++) {
      u128 t = (u128)ai * b.d[j] + r->d[i + j] + carry;
      r->d[i + j] = (u64)t;
      carry = (u64)(t >> 64);
    }
    r->d[i + b.n] = carry;
  }
  return bigFinish(r, a.neg != b.neg);
}

// Knuth algorithm D on 32-bit digits. q has un-vn+1 digits, r has vn digits.
static void magDivMod(const u64 *a, u32 an, const u64 *b, u32 bn, u64 *q, u64 *r) {
  if (bn == 1) {
    u64 rem = 0, d = b[0];
    for (u32 i = an; i-- > 0;) {
      u128 cur = ((u128)rem << 64) | a[i];
      q[i] = (u64)(cur / d);
      rem = (u64)(cur % d);
    }
    r[0] = rem;
    return;
  }
  u32 vn = bn * 2, un = an * 2;
  std::vector<u32> u(un + 1), v(vn);
  memcpy(u.data(), a, an * 8);
  memcpy(v.data(), b, bn * 8);
  if (!v[vn - 1]) vn--;
  while (un > vn && !u[un - 1]) un--;
  int s = __builtin_clz(v[vn - 1]);
  if (s) {
    for (u32 i = vn - 1; i > 0; i--) v[i] = (v[i] << s) | (v[i - 1] >> (32 - s));
    v[0] <<= s;
    u[un] = u[un - 1] >> (32 - s);
    for (u32 i = un - 1; i > 0; i--) u[i] = (u[i] << s) | (u[i - 1] >> (32 - s));
    u[0] <<= s;
  } else {
    u[un] = 0;
  }
  memset(q, 0, (size_t)(an - bn + 1) * 8);
  u32 *qq = (u32 *)q;
  for (int64_t j = (int64_t)un - vn; j >= 0; j--) {
    u64 num = ((u64)u[j + vn] << 32) | u[j + vn - 1];
    u64 qhat = num / v[vn - 1], rhat = num % v[vn - 1];
    while (qhat >> 32 || qhat * v[vn - 2] > ((rhat << 32) | u[j + vn - 2])) {
      qhat--;
      rhat += v[vn - 1];
      if (rhat >> 32) break;
    }
    int64_t borrow = 0, t;
    u64 carry = 0;
    for (u32 i = 0; i < vn; i++) {
      u64 p = qhat * v[i] + carry;
      carry = p >> 32;
      t = (int64_t)u[i + j] - borrow - (int64_t)(p & 0xffffffff);
      u[i + j] = (u32)t;
      borrow = t < 0 ? 1 : 0;
    }
    t = (int64_t)u[j + vn] - borrow - (int64_t)carry;
    u[j + vn] = (u32)t;
    if (t < 0) {
      qhat--;
      u64 c = 0;
      for (u32 i = 0; i < vn; i++) {
        c += (u64)u[i + j] + v[i];
        u[i + j] = (u32)c;
        c >>= 32;
      }
      u[j + vn] += (u32)c;
    }
    qq[j] = (u32)qhat;
  }
  memset(r, 0, (size_t)bn * 8);
  u32 *rr = (u32 *)r;
  for (u32 i = 0; i < vn; i++) rr[i] = s ? (u32)((u[i] >> s) | ((u64)u[i + 1] << (32 - s))) : u[i];
}

// y must be non-zero. floorMode selects Haskell-style flooring, otherwise C-style truncation.
static cell cellDivMod(cell x, cell y, bool wantMod, bool floorMode) {
  Mag a(x), b(y);
  cell q, r;
  if (b.n && !(floorMode && a.neg != b.neg) && !(b.d[b.n - 1] & (b.d[b.n - 1] - 1))) {
    // by a power of two: a shift
    u32 i = 0, w = b.n - 1;
    while (i < w && !b.d[i]) i++;
    if (i == w) {
      int s = __builtin_ctzll(b.d[w]);
      if (wantMod) {
        if (a.n <= w) return x;
        Big *rb = bigAlloc(b.n);
        for (i = 0; i < w; i++) rb->d[i] = a.d[i];
        rb->d[w] = a.d[w] & (b.d[w] - 1);
        return bigFinish(rb, a.neg);
      }
      if (a.n <= w) return 0;
      Big *qb = bigAlloc(a.n - w);
      for (i = w; i < a.n; i++) qb->d[i - w] = a.d[i] >> s | (s && i + 1 < a.n ? a.d[i + 1] << (64 - s) : 0);
      return bigFinish(qb, a.neg != b.neg);
    }
  }
  if (magCmp(a.d, a.n, b.d, b.n) < 0) {
    q = 0;
    r = x;
  } else {
    Big *qb = bigAlloc(a.n - b.n + 1), *rb = bigAlloc(b.n);
    magDivMod(a.d, a.n, b.d, b.n, qb->d, rb->d);
    q = bigFinish(qb, a.neg != b.neg);
    r = bigFinish(rb, a.neg);
  }
  if (floorMode && r != 0 && a.neg != b.neg) return wantMod ? cellAdd(r, y) : cellSub(q, 2);
  return wantMod ? r : q;
}

static int cellCmp(cell x, cell y) {
  if (!isBig(x) && !isBig(y)) return x < y ? -1 : x > y;
  Mag a(x), b(y);
  if (a.neg != b.neg) return a.neg ? -1 : 1;
  int c = magCmp(a.d, a.n, b.d, b.n);
  return a.neg ? -c : c;
}

static std::string cellToString(cell c) {
  if (!isBig(c)) return std::to_string(c >> 1);
  Mag a(c);
  std::vector<u64> v(a.d, a.d + a.n);
  std::string out;
  const u64 P = 1000000000000000000ULL;
  while (!v.empty()) {
    u64 rem = 0;
    for (size_t i = v.size(); i-- > 0;) {
      u128 cur = ((u128)rem << 64) | v[i];
      v[i] = (u64)(cur / P);
      rem = (u64)(cur % P);
    }
    while (!v.empty() && !v.back()) v.pop_back();
    for (int i = 0; i < 18 && (rem || !v.empty()); i++) {
      out.push_back((char)('0' + rem % 10));
      rem /= 10;
    }
  }
  if (a.neg) out.push_back('-');
  std::reverse(out.begin(), out.end());
  return out;
}

static cell cellFromBits(const std::vector<bool> &bits, bool neg) {
  Big *b = bigAlloc(bits.size() / 64 + 1);
  memset(b->d, 0, b->n * 8);
  size_t n = bits.size();
  for (size_t i = 0; i < n; i++)
    if (bits[n - 1 - i]) b->d[i / 64] |= (u64)1 << (i % 64);
  cell c = bigFinish(b, neg);
  if (isBig(c)) b->immortal = true;
  return c;
}
