// wsrun: a fast runner for the Whitespace language.
// It parses a program, compiles it to x86-64 machine code (or, for other processors, to steps of a quick interpreter)
// and runs it. It knows nothing about what the program does.
// With BUNDLED defined as a file name, that program is always the one to run: it lies beside the executable,
// and all file arguments are its input.
#include "bigint.h"
#include "os.h"
#include <map>
#include <unordered_map>

#ifndef NAME
#define NAME "wsrun"
#endif
#ifndef VERSION
#define VERSION "dev"
#endif

enum Op : uint8_t { PUSH, DUP, COPY, SWAP, DROP, SLIDE, ADD, SUB, MUL, DIV, MOD, STORE, LOAD,
                    LABEL, CALL, JMP, JZ, JN, RET, END, PUTC, PUTN, GETC, GETN };
struct Ins { Op op; cell arg; };  // arg: tagged cell for PUSH, plain count or target index otherwise

static std::vector<Ins> prog;
static bool optStrict = false, optFloor = false, optInterp = false, optQuick = false;
static size_t optMemMB = 4096;
static double optTime = 0;
static int optBatch = 0;
static const size_t RESERVE = (size_t)1 << 36, STACK_BYTES = (size_t)1 << 30, GUARD = 1 << 20;

struct Ctx {
  cell save[9];
  cell a, b;
  cell *sp;
  u64 bound = 0;                         // for compiled code: limit minus the end of the variables
  u64 limit;     // tagged heap limit: cells below it are backed
  void *wsRsp, *cRsp;
} ctx;

static cell *heap, *stackBase;
static char *callBase;
static std::map<cell, cell> farHeap;  // negative or enormous addresses
static size_t curIns = 0;

// ---------- output, input, errors ----------
static char outBuf[1 << 16];
static size_t outLen = 0;
static int outFd = 1;
static void flushOut() {
  size_t o = 0;
  while (o < outLen) {
    ssize_t w = write(outFd, outBuf + o, (unsigned)(outLen - o));
    if (w < 0) { if (errno == EINTR) continue; break; }
    o += (size_t)w;
  }
  outLen = 0;
}
static inline void putByte(char c) {
  if (outLen == sizeof outBuf) flushOut();
  outBuf[outLen++] = c;
}
static std::vector<u32> profile;         // executions of every instruction, for --profile
static bool optProfile = false;
static bool optSample = false;
static std::vector<u64> samples;         // code addresses seen by the timer of --sample
static void showSamples();
static void showProfile() { if (optSample) showSamples(); if (optProfile) for (size_t i = 0; i < profile.size(); i++) if (profile[i]) say(2, "%zu %u\n", i, profile[i]); }
[[noreturn]] static void die(int code, const char *msg) {
  flushOut();
  showProfile();
  if (optInterp) say(2, NAME ": %s (instruction %zu)\n", msg, curIns);
  else say(2, NAME ": %s\n", msg);
  osExit(code);
}
static std::vector<std::string> inFiles;
static size_t inFileIdx = 0;
static int inFd = 0;
static bool inNul = false;  // after the last batch input file, feed one NUL
static unsigned char inBuf[1 << 16];
static size_t inPos = 0, inLen = 0;
static int readByte() {
  for (;;) {
    if (inPos < inLen) return inBuf[inPos++];
    if (inFd >= 0) {
      ssize_t r = read(inFd, inBuf, sizeof inBuf);
      if (r < 0 && errno == EINTR) continue;
      if (r > 0) { inPos = 0; inLen = (size_t)r; continue; }
      if (inFd > 0) close(inFd);
      inFd = -1;
    }
    if (inFileIdx < inFiles.size()) {
      inFd = osOpen(inFiles[inFileIdx++].c_str());
      if (inFd < 0) die(3, "cannot open input file");
      continue;
    }
    if (inNul) { inNul = false; return 0; }
    return -1;
  }
}

// ---------- garbage collection of big integers ----------
static void collectBigs() {
  std::unordered_set<Big *> known(gBigs.begin(), gBigs.end());
  auto root = [&](cell c) {
    if (isBig(c)) { Big *b = bigPtr(c); if (known.count(b)) b->mark = true; }
  };
  for (cell c : ctx.save) root(c);
  root(ctx.a); root(ctx.b);
  for (cell *p = stackBase; p < ctx.sp + 1024; p++) root(*p);
  size_t n = ctx.limit >> 1;
  for (size_t i = 0; i < n; i++) if (heap[i] & 1) root(heap[i]);
  for (auto &kv : farHeap) root(kv.second);
  size_t k = 0;
  gBigBytes = 0;
  for (Big *b : gBigs) {
    if (b->mark || b->immortal) { b->mark = false; gBigs[k++] = b; gBigBytes += sizeof(Big) + b->n * 8 + 8; }
    else free(b);
  }
  gBigs.resize(k);
  if (gBigBytes > optMemMB << 20) die(5, "memory limit exceeded");
  gBigThreshold = std::max<size_t>(64u << 20, gBigBytes * 2);
}
static inline cell gcCheck(cell r) {
  if (__builtin_expect(gBigBytes > gBigThreshold, 0)) { ctx.a = r; collectBigs(); }
  return r;
}

// ---------- runtime helpers shared by the interpreter and compiled code ----------
extern "C" {
static cell hAdd(Ctx *c) { return gcCheck(cellAdd(c->a, c->b)); }
static cell hSub(Ctx *c) { return gcCheck(cellSub(c->a, c->b)); }
static cell hMul(Ctx *c) { return gcCheck(cellMul(c->a, c->b)); }
static cell hDiv(Ctx *c) { if (!c->b) die(4, "division by zero"); return gcCheck(cellDivMod(c->a, c->b, false, optFloor)); }
static cell hMod(Ctx *c) { if (!c->b) die(4, "modulo by zero"); return gcCheck(cellDivMod(c->a, c->b, true, optFloor)); }
static cell hCmp(Ctx *c) { return cellCmp(c->a, c->b); }
static u64 low = 0;                      // the addresses below this one (tagged) are mostly used as constants
static bool growHeap(u64 taggedAddr) {
  if (taggedAddr >= (u64)(RESERVE / 8) << 1) return false;
  u64 want = std::max<u64>(ctx.limit * 2, taggedAddr + 2), cap = (u64)(optMemMB << 20) / 8 * 2;
  if (want > cap) want = std::max<u64>(cap, taggedAddr + 2);
  if (taggedAddr >= cap) die(5, "memory limit exceeded");
  want = std::min<u64>(want, (u64)(RESERVE / 8) << 1);
  if (!osCommit((char *)heap + ctx.limit * 4, (want - ctx.limit) * 4)) die(5, "memory limit exceeded");
  ctx.limit = want;
  ctx.bound = ctx.limit - low;
  return true;
}
// The limit is half of what fits a cell: then no address is a big integer plus a small offset.
static bool tooFar(cell a) { return isBig(a) || a >= (cell)1 << 61 || a <= -((cell)1 << 61); }
// --strict: reading a cell that was never written is an error, as in some other interpreters
static std::vector<bool> written;
static cell hLoad(Ctx *c) {
  if (optStrict && !isBig(c->a) && c->a >= 0 && (u64)c->a < (u64)(RESERVE / 8) << 1 && ((size_t)(c->a >> 1) >= written.size() || !written[(size_t)(c->a >> 1)]))
    die(4, ("read of unwritten heap cell " + std::to_string(c->a >> 1)).c_str());
  if ((u64)c->a < c->limit) return heap[c->a >> 1];
  if (tooFar(c->a)) die(4, "heap address too large");
  if (c->a >= 0 && (u64)c->a < (u64)(RESERVE / 8) << 1) return 0;
  auto it = farHeap.find(c->a);
  return it == farHeap.end() ? 0 : it->second;
}
static cell hStore(Ctx *c) {
  if ((u64)c->a >= c->limit) {
    if (tooFar(c->a)) die(4, "heap address too large");
    if (c->a < 0 || !growHeap((u64)c->a)) { farHeap[c->a] = c->b; return 0; }
  }
  heap[c->a >> 1] = c->b;
  if (optStrict) { size_t k = (size_t)(c->a >> 1); if (k >= written.size()) written.resize(k * 2 + 1024); written[k] = true; }
  return 0;
}
static cell hPutc(Ctx *c) {
  if (isBig(c->a) || c->a < 0 || c->a > 510) die(4, "character out of range");
  putByte((char)(c->a >> 1));
  return 0;
}
static cell hPutn(Ctx *c) {
  for (char ch : cellToString(c->a)) putByte(ch);
  return 0;
}
static void batchServe();
static cell hGetc(Ctx *c) {
  if (optBatch) batchServe();
  if (inFd == 0) flushOut();
  int ch = readByte();
  if (ch < 0) die(3, "read past end of input");
  c->b = (cell)ch << 1;
  return hStore(c);
}
static cell hGetn(Ctx *c) {
  if (optBatch) batchServe();
  if (inFd == 0) flushOut();
  std::string s;
  int ch;
  while ((ch = readByte()) >= 0 && ch != '\n') if (ch != '\r') s.push_back((char)ch);
  size_t i = 0;
  while (i < s.size() && s[i] == ' ') i++;
  bool neg = false;
  if (i < s.size() && (s[i] == '-' || s[i] == '+')) neg = s[i++] == '-';
  if (i >= s.size()) die(4, "expected a number");
  cell v = 0;
  for (; i < s.size() && s[i] != ' '; i++) {
    if (s[i] < '0' || s[i] > '9') die(4, "expected a number");
    v = cellAdd(cellMul(v, 20), (cell)(s[i] - '0') << 1);
  }
  c->b = neg ? cellSub(0, v) : v;
  return hStore(c);
}
static cell hEnd(Ctx *c) {
  if (c->sp < stackBase) die(4, "stack underflow");
  flushOut();
  showProfile();
  osExit(0);
}
static cell hRetEmpty(Ctx *) { die(4, "return with empty call stack"); }
}

// ---------- batch mode ----------
// The program runs until it first asks for input. Then, for every line
// "id<TAB>outfile<TAB>infile<TAB>infile..." on stdin a copy of the process
// continues with those files (joined, followed by one NUL) as its input.
#if defined(_WIN32)
static void batchServe() { die(2, "--batch needs copies of a process, which Windows cannot make"); }
#else
static double nowSec() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (double)t.tv_sec + (double)t.tv_nsec * 1e-9; }
static void batchServe() {
  int jobs = optBatch, running = 0;
  optBatch = 0;
  flushOut();
  osTimer(0);
  std::map<pid_t, std::pair<std::string, double>> kids;
  auto reap = [&]() {
    int st;
    pid_t p = wait(&st);
    if (p <= 0) return;
    auto it = kids.find(p);
    if (it == kids.end()) return;
    int code = WIFEXITED(st) ? WEXITSTATUS(st) : 128 + WTERMSIG(st);
    say(1, "%s\t%d\t%d\n", it->second.first.c_str(), code, (int)((nowSec() - it->second.second) * 1000));
    kids.erase(it);
    running--;
  };
  std::string line;
  for (;;) {
    line.clear();
    int ch;
    while ((ch = readByte()) >= 0 && ch != '\n') line.push_back((char)ch);
    if (line.empty() && ch < 0) break;
    std::vector<std::string> f;
    size_t s = 0;
    for (;;) {
      size_t t = line.find('\t', s);
      f.push_back(line.substr(s, t == std::string::npos ? t : t - s));
      if (t == std::string::npos) break;
      s = t + 1;
    }
    if (f.size() < 2) continue;
    while (running >= jobs) reap();
    pid_t p = fork();
    if (p == 0) {
      outFd = open(f[1].c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0644);
      if (outFd < 0) osExit(3);
      dup2(outFd, 2);
      inFiles.assign(f.begin() + 2, f.end());
      inFileIdx = 0; inPos = inLen = 0; inFd = -1; inNul = true;
      if (optTime > 0) osTimer(optTime);
      return;
    }
    kids[p] = {f[0], nowSec()};
    running++;
  }
  while (running) reap();
  osExit(0);
}
#endif

// ---------- parser ----------
// src holds only spaces, tabs and newlines, followed by at least 64 zero bytes.
#if defined(__SSE2__)
#include <emmintrin.h>
// The characters up to the next newline as bits, first character highest. False if there are more than 31.
static inline bool word(const char *p, u32 &bits, int &len) {
  __m128i a = _mm_loadu_si128((const __m128i *)p), b = _mm_loadu_si128((const __m128i *)(p + 16));
  __m128i nl = _mm_set1_epi8('\n'), tab = _mm_set1_epi8('\t');
  u32 n = (u32)_mm_movemask_epi8(_mm_cmpeq_epi8(a, nl)) | (u32)_mm_movemask_epi8(_mm_cmpeq_epi8(b, nl)) << 16;
  if (!n) return false;
  u32 t = (u32)_mm_movemask_epi8(_mm_cmpeq_epi8(a, tab)) | (u32)_mm_movemask_epi8(_mm_cmpeq_epi8(b, tab)) << 16;
  len = __builtin_ctz(n);
  t = __builtin_bswap32(t);
  t = (t >> 4 & 0x0f0f0f0f) | (t & 0x0f0f0f0f) << 4;
  t = (t >> 2 & 0x33333333) | (t & 0x33333333) << 2;
  t = (t >> 1 & 0x55555555) | (t & 0x55555555) << 1;
  bits = len ? t >> (32 - len) : 0;
  return true;
}
// The same for 31 to 60 characters.
static inline bool longWord(const char *p, u64 &bits, int &len) {
  u32 hi, lo;
  __m128i a = _mm_loadu_si128((const __m128i *)(p + 32)), b = _mm_loadu_si128((const __m128i *)(p + 48));
  __m128i nl = _mm_set1_epi8('\n');
  u32 n = (u32)_mm_movemask_epi8(_mm_cmpeq_epi8(a, nl)) | (u32)_mm_movemask_epi8(_mm_cmpeq_epi8(b, nl)) << 16;
  if (!n) return false;
  len = 32 + __builtin_ctz(n);
  if (len > 60 || p[31] == '\n') return false;
  __m128i tab = _mm_set1_epi8('\t');
  auto reverse = [](u32 t) { t = __builtin_bswap32(t); t = (t >> 4 & 0x0f0f0f0f) | (t & 0x0f0f0f0f) << 4; t = (t >> 2 & 0x33333333) | (t & 0x33333333) << 2; return (t >> 1 & 0x55555555) | (t & 0x55555555) << 1; };
  __m128i c = _mm_loadu_si128((const __m128i *)p), d = _mm_loadu_si128((const __m128i *)(p + 16));
  hi = reverse((u32)_mm_movemask_epi8(_mm_cmpeq_epi8(c, tab)) | (u32)_mm_movemask_epi8(_mm_cmpeq_epi8(d, tab)) << 16);
  lo = reverse((u32)_mm_movemask_epi8(_mm_cmpeq_epi8(a, tab)) | (u32)_mm_movemask_epi8(_mm_cmpeq_epi8(b, tab)) << 16);
  bits = ((u64)hi << 32 | lo) >> (64 - len);
  return true;
}
#else
static inline bool word(const char *p, u32 &bits, int &len) {
  bits = 0;
  for (len = 0; len < 32; len++) { if (p[len] == '\n') return true; if (!p[len]) return false; bits = bits * 2 + (p[len] == '\t'); }
  return false;
}
static inline bool longWord(const char *, u64 &, int &) { return false; }
#endif
// Instructions by their first four characters, two bits each: space 0, tab 1, newline 2.
struct Form { uint8_t op, len, kind; };                      // kind: 0 no argument, 1 number, 2 count, 3 label, 4 not an instruction
static const Form *forms() {
  static Form t[256];
  static const struct { const char *text; Op op; int kind; } all[] = {
    {"  ", PUSH, 1}, {" \n ", DUP, 0}, {" \n\t", SWAP, 0}, {" \n\n", DROP, 0}, {" \t ", COPY, 2}, {" \t\n", SLIDE, 2},
    {"\n  ", LABEL, 3}, {"\n \t", CALL, 3}, {"\n \n", JMP, 3}, {"\n\t ", JZ, 3}, {"\n\t\t", JN, 3}, {"\n\t\n", RET, 0}, {"\n\n\n", END, 0},
    {"\t   ", ADD, 0}, {"\t  \t", SUB, 0}, {"\t  \n", MUL, 0}, {"\t \t ", DIV, 0}, {"\t \t\t", MOD, 0}, {"\t\t ", STORE, 0}, {"\t\t\t", LOAD, 0},
    {"\t\n  ", PUTC, 0}, {"\t\n \t", PUTN, 0}, {"\t\n\t ", GETC, 0}, {"\t\n\t\t", GETN, 0}};
  for (int k = 0; k < 256; k++) t[k] = {END, 0, 4};
  for (auto &f : all) {
    int key = 0, n = (int)strlen(f.text);
    for (int i = 0; i < n; i++) key |= (f.text[i] & 3) << 2 * i;
    for (int k = 0; k < 256; k++) if ((k & ((1 << 2 * n) - 1)) == key) t[k] = {f.op, (uint8_t)n, (uint8_t)f.kind};
  }
  return t;
}
static void parse(const char *p, size_t size) {
  auto next = [&]() -> int { int c = *p; if (!c) return -1; p++; return c; };
  auto number = [&]() -> cell {
    int c = next();
    if (c != ' ' && c != '\t') die(2, "bad number literal");
    bool neg = c == '\t';
    u32 w; int len;
    if (word(p, w, len)) { p += len + 1; return neg ? -((cell)w << 1) : (cell)w << 1; }
    u64 v = 0;
    if (longWord(p, v, len)) { p += len + 1; return neg ? -(cell)(v << 1) : (cell)(v << 1); }
    v = 0;
    size_t bits = 0;
    std::vector<bool> big;
    while ((c = next()) != '\n') {
      if (c < 0) die(2, "unterminated number");
      if (bits == 0 && c == ' ') continue;
      if (bits < 60) v = v * 2 + (c == '\t');
      else { if (bits == 60) for (int k = 59; k >= 0; k--) big.push_back(v >> k & 1); big.push_back(c == '\t'); }
      bits++;
    }
    if (bits <= 60) return neg ? -(cell)(v << 1) : (cell)(v << 1);
    return cellFromBits(big, neg);
  };
  // labels: short ones are found in a table, others by their text
  const int SHORT = 20;
  int *table = (int *)calloc((size_t)2 << SHORT, sizeof(int));
  std::unordered_map<std::string, int> ids;
  std::vector<int64_t> where;
  auto label = [&]() -> int {
    u32 w; int len;
    if (table && word(p, w, len) && len <= SHORT) {
      p += len + 1;
      int &id = table[w | 1u << len];
      if (!id) { where.push_back(-1); id = (int)where.size(); }
      return id - 1;
    }
    std::string lab;
    int c;
    while ((c = next()) != '\n') { if (c < 0) die(2, "unterminated label"); lab.push_back((char)c); }
    auto r = ids.emplace(lab, (int)where.size());
    if (r.second) where.push_back(-1);
    return r.first->second;
  };
  auto bad = [&]() { die(2, "unknown instruction"); };
  // everything but the last few instructions, which may be cut off
  const char *safe = size > 256 ? p + size - 256 : p;
  const Form *form = forms();
  while (p < safe) {
    u32 w; int len;
    memcpy(&w, p, 4);
    Form f = form[(w & 0x03030303) * 0x01041040u >> 24];
    p += f.len;
    switch (f.kind) {
      case 0: prog.push_back({(Op)f.op, 0}); break;
      case 1:
        if ((*p == ' ' || *p == '\t') && word(p + 1, w, len)) { bool neg = *p == '\t'; p += len + 2; prog.push_back({PUSH, neg ? -((cell)w << 1) : (cell)w << 1}); }
        else prog.push_back({PUSH, number()});
        break;
      case 2: {
        cell k = number();
        if (k < 0 || isBig(k)) die(2, "bad copy or slide count");
        prog.push_back({(Op)f.op, k >> 1});
        break;
      }
      case 3: { int l = label(); if (f.op == LABEL && where[l] < 0) where[l] = (int64_t)prog.size(); prog.push_back({(Op)f.op, l}); break; }
      default: bad();
    }
  }
  int c;
  while ((c = next()) >= 0) {
    if (c == ' ') {
      c = next();
      if (c == ' ') prog.push_back({PUSH, number()});
      else if (c == '\n') {
        c = next();
        if (c < 0) bad();
        prog.push_back({c == ' ' ? DUP : c == '\t' ? SWAP : DROP, 0});
      } else if (c == '\t') {
        c = next();
        if (c != ' ' && c != '\n') bad();
        cell k = number();
        if (k < 0 || isBig(k)) die(2, "bad copy or slide count");
        prog.push_back({c == ' ' ? COPY : SLIDE, k >> 1});
      } else bad();
    } else if (c == '\n') {
      int d = next(), e = next();
      if (e < 0) bad();
      if (d == ' ') { Op op = e == ' ' ? LABEL : e == '\t' ? CALL : JMP; int l = label(); if (op == LABEL && where[l] < 0) where[l] = (int64_t)prog.size(); prog.push_back({op, l}); }
      else if (d == '\t') { if (e == '\n') prog.push_back({RET, 0}); else prog.push_back({e == ' ' ? JZ : JN, label()}); }
      else if (e == '\n') prog.push_back({END, 0});
      else bad();
    } else {
      c = next();
      if (c == ' ') {
        int d = next(), e = next();
        if (d == ' ' && e >= 0) prog.push_back({e == ' ' ? ADD : e == '\t' ? SUB : MUL, 0});
        else if (d == '\t' && (e == ' ' || e == '\t')) prog.push_back({e == ' ' ? DIV : MOD, 0});
        else bad();
      } else if (c == '\t') {
        c = next();
        if (c == ' ') prog.push_back({STORE, 0});
        else if (c == '\t') prog.push_back({LOAD, 0});
        else bad();
      } else if (c == '\n') {
        int d = next(), e = next();
        if ((d != ' ' && d != '\t') || (e != ' ' && e != '\t')) bad();
        prog.push_back({d == ' ' ? (e == ' ' ? PUTC : PUTN) : (e == ' ' ? GETC : GETN), 0});
      } else bad();
    }
  }
  for (Ins &in : prog)
    if (in.op >= LABEL && in.op <= JN && in.op != LABEL) {
      if (where[in.arg] < 0) die(2, "jump to a missing label");
      in.arg = where[in.arg];
    }
  prog.push_back({END, 0});
  free(table);
}
// The whole file without comments, followed by zero bytes.
static char *readProgram(const char *file, size_t &n) {
  int fd = osOpen(file);
  if (fd < 0) die(2, "cannot open program");
  size_t cap = (size_t)1 << 16;
  n = 0;
  struct stat st;
  if (!fstat(fd, &st) && st.st_size > 0) cap = (size_t)st.st_size + 1;
  char *b = (char *)malloc(cap + 64);
  for (;;) {
    if (!b) die(5, "memory limit exceeded");
    ssize_t r = read(fd, b + n, (unsigned)std::min<size_t>(cap - n, 1 << 30));
    if (r < 0 && errno == EINTR) continue;
    if (r < 0) die(2, "cannot read program");
    if (r == 0) break;
    n += (size_t)r;
    if (n == cap) { cap *= 2; b = (char *)realloc(b, cap + 64); }
  }
  close(fd);
  size_t k = 0;
  auto space = [](char c) { return (c == ' ') | (c == '\t') | (c == '\n'); };
  while (k < n) {                                        // skip what is clean already, in blocks
    bool ok = true;
    for (size_t j = k; j < std::min(n, k + 256); j++) ok &= space(b[j]);
    if (!ok) break;
    k += 256;
  }
  if (k < n) { size_t i = k; for (; i < n; i++) if (space(b[i])) b[k++] = b[i]; n = k; }
  memset(b + n, 0, 64);
  prog.reserve(n / 12 + 16);
  return b;
}

// ---------- exact interpreter (slow, checks everything) ----------
static void interpret() {
  std::vector<size_t> calls;
  cell *sp = stackBase;
  size_t pc = 0;
  auto need = [&](size_t n) { if ((size_t)(sp - stackBase) < n) die(4, "stack underflow"); };
  auto bin = [&](cell (*f)(Ctx *)) { need(2); ctx.a = sp[-2]; ctx.b = sp[-1]; ctx.sp = sp; cell r = f(&ctx); sp--; sp[-1] = r; };
  for (;;) {
    curIns = pc;
    if (optProfile) profile[pc]++;
    const Ins &in = prog[pc++];
    switch (in.op) {
      case PUSH: if ((char *)(sp + 8) > (char *)stackBase + STACK_BYTES) die(4, "stack overflow"); *sp++ = in.arg; break;
      case DUP: need(1); *sp = sp[-1]; sp++; break;
      case COPY: need((size_t)in.arg + 1); *sp = sp[-1 - in.arg]; sp++; break;
      case SWAP: need(2); std::swap(sp[-1], sp[-2]); break;
      case DROP: need(1); sp--; break;
      case SLIDE: need((size_t)in.arg + 1); sp[-1 - in.arg] = sp[-1]; sp -= in.arg; break;
      case ADD: bin(hAdd); break;
      case SUB: bin(hSub); break;
      case MUL: bin(hMul); break;
      case DIV: bin(hDiv); break;
      case MOD: bin(hMod); break;
      case STORE: need(2); ctx.a = sp[-2]; ctx.b = sp[-1]; sp -= 2; ctx.sp = sp; hStore(&ctx); break;
      case LOAD: need(1); ctx.a = sp[-1]; ctx.sp = sp; sp[-1] = hLoad(&ctx); break;
      case LABEL: break;
      case CALL: if (calls.size() > 100000000) die(4, "call stack overflow"); calls.push_back(pc); pc = (size_t)in.arg; break;
      case JMP: pc = (size_t)in.arg; break;
      case JZ: need(1); if (*--sp == 0) pc = (size_t)in.arg; break;
      case JN: need(1); if (*--sp < 0) pc = (size_t)in.arg; break;
      case RET: if (calls.empty()) die(4, "return with empty call stack"); pc = calls.back(); calls.pop_back(); break;
      case END: return;
      default: need(1); ctx.a = *--sp; ctx.sp = sp;
        (in.op == PUTC ? hPutc : in.op == PUTN ? hPutn : in.op == GETC ? hGetc : hGetn)(&ctx);
    }
  }
}

static char *reserve(size_t bytes, bool code = false, bool lazy = true) {
  char *p = osReserve(bytes, code, lazy);
  if (!p) die(5, "cannot reserve memory");
  return p;
}

#include "quick.h"
#if defined(__x86_64__)
#include "jit.h"
#else
static bool jitRun() { return false; }
static void showSamples() {}
#endif

static void osFault(char *p, void *u) {
  const char *m = NAME ": internal crash\n";
  bool known = true;
  if (stackBase && p >= (char *)stackBase - GUARD && p < (char *)stackBase) m = NAME ": stack underflow\n";
  else if (stackBase && p >= (char *)stackBase + STACK_BYTES && p < (char *)stackBase + STACK_BYTES + GUARD) m = NAME ": stack overflow\n";
  else if (callBase && p >= callBase - GUARD && p < callBase + 4096) m = NAME ": call stack overflow\n";
#if defined(_WIN32)
  else if (((EXCEPTION_POINTERS *)u)->ExceptionRecord->ExceptionCode == EXCEPTION_STACK_OVERFLOW) m = NAME ": call stack overflow\n";
#endif
  else known = false;
  flushOut();
  if (write(2, m, (unsigned)strlen(m))) {}
  if (!known) {
    // where it happened, to find the cause of a crash that does not come back
    say(2, "bad access to %p, heap %p stack %p calls %p main %p\n", (void *)p, (void *)heap, (void *)stackBase, (void *)callBase, (void *)&osFault);
#if defined(__x86_64__) && defined(__linux__)
    auto r = ((ucontext_t *)u)->uc_mcontext.gregs;
    say(2, "rip %p rsp %p rax %llx rcx %llx rdx %llx rbx %llx rsi %llx rdi %llx r12 %llx r13 %llx\n", (void *)r[REG_RIP], (void *)r[REG_RSP],
      r[REG_RAX], r[REG_RCX], r[REG_RDX], r[REG_RBX], r[REG_RSI], r[REG_RDI], r[REG_R12], r[REG_R13]);
#endif
  }
  (void)u;
  osExit(4);
}
static void osTimeUp() {
  flushOut();
  showProfile();
  say(2, NAME ": time limit exceeded\n");
  osExit(124);
}
#if defined(__x86_64__) && defined(__linux__)
static void onSample(int, siginfo_t *, void *u) {
  if (samples.size() < samples.capacity()) samples.push_back((u64)((ucontext_t *)u)->uc_mcontext.gregs[REG_RIP]);
}
static void startSampling() {
  samples.reserve(1 << 20);
  struct sigaction sp{};
  sp.sa_sigaction = onSample;
  sp.sa_flags = SA_SIGINFO | SA_ONSTACK | SA_RESTART;
  sigaction(SIGPROF, &sp, nullptr);
  itimerval iv{{0, 250}, {0, 250}};
  setitimer(ITIMER_PROF, &iv, nullptr);
}
#else
static void startSampling() { die(2, "--sample works only on Linux on x86-64"); }
#endif

#if defined(BUNDLED)
static std::string bundled() {
  std::string dir = osProgramFile();
  size_t k = dir.find_last_of("/\\");
  return (k == std::string::npos ? std::string() : dir.substr(0, k + 1)) + BUNDLED;
}
#endif

#if defined(_WIN32)
int main() { return osMain(); }
static int realMain(int argc, char **argv) {
#else
int main(int argc, char **argv) {
#endif
  const char *file = nullptr;
#if defined(BUNDLED)
  static std::string own = bundled();
  file = own.c_str();
  inNul = true;
#endif
  bool usage = false;
  for (int i = 1; i < argc; i++) {
    std::string a = argv[i];
    if (a == "--interp") optInterp = true;
    else if (a == "--floor") optFloor = true;
    else if (a == "--strict") optStrict = optInterp = true;
    else if (a == "--profile") optProfile = optInterp = true;
    else if (a == "--sample") optSample = true;
    else if (a == "--time" && i + 1 < argc) optTime = atof(argv[++i]);
    else if (a == "--mem" && i + 1 < argc) optMemMB = (size_t)atol(argv[++i]);
    else if (a == "--batch" && i + 1 < argc) optBatch = atoi(argv[++i]);
    else if (a == "--nul") inNul = true;
    else if (a == "--quick") optQuick = true;
    else if (a == "--version") { printf("%s %s\n", NAME, VERSION); return 0; }
    else if (a[0] == '-') usage = true;
    else if (!file) file = argv[i];
    else inFiles.push_back(a);
  }
#if defined(BUNDLED)
  if (usage || (inFiles.empty() && osKeyboard())) {
    fprintf(stderr,
      "usage: " NAME " [options] file      run a file\n"
      "       " NAME " [options] < file    run what comes in\n"
      "  --time SEC    stop after SEC seconds (exit status 124)\n"
      "  --mem MB      memory limit (default 4096)\n"
      "  --version     print the version\n");
    return 2;
  }
#endif
  if (!file || usage) {
    fprintf(stderr,
      "usage: wsrun [options] program.ws [input files...]\n"
      "  --interp      use the exact interpreter instead of compiling\n"
      "  --quick       use the quick interpreter, as on processors other than x86-64\n"
      "  --floor       division rounds down (default: towards zero)\n"
      "  --strict      interpret, and reject reads of heap cells that were never written\n"
      "  --time SEC    stop after SEC seconds (exit status 124)\n"
      "  --mem MB      heap limit (default 4096)\n"
      "  --nul         append one NUL character to the input\n"
      "  --batch N     run to the first read, then serve jobs from stdin, N at a time\n"
      "  --profile     interpret, then print instruction counts to stderr\n"
      "  --sample      print to stderr where a timer found the compiled program, as instruction and count\n"
      "  --version     print the version\n");
    return 2;
  }
  size_t size;
  char *src = readProgram(file, size);
  parse(src, size);
  free(src);
  if (!inFiles.empty() && !optBatch) inFd = -1;

  heap = (cell *)reserve(RESERVE, false, false);
#if defined(MADV_HUGEPAGE)
  madvise(heap, RESERVE, MADV_HUGEPAGE);
#endif
  char *st = reserve(STACK_BYTES + 2 * GUARD);
  osGuard(st, GUARD);
  osGuard(st + GUARD + STACK_BYTES, GUARD);
  stackBase = (cell *)(st + GUARD);
  ctx.sp = stackBase;
  ctx.limit = (u64)1 << 17;
  if (!osCommit(heap, ctx.limit * 4)) die(5, "memory limit exceeded");
  osCatchFaults();
  if (optTime > 0) osTimer(optTime);
  if (optSample) startSampling();
  if (!optInterp && !optQuick && jitRun()) return 0;
  if (!optInterp) quickRun();
  profile.resize(prog.size());
  interpret();
  flushOut();
  showProfile();
  return 0;
}
