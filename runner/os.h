// What the runner needs from the operating system: memory that is reserved but only used where it is touched,
// files, a timer and the reporting of bad memory accesses. Linux, macOS and Windows.
#pragma once
#include <algorithm>
#include <cerrno>
#include <cstdarg>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fcntl.h>
#include <string>
#include <sys/stat.h>
#include <time.h>
#include <vector>
#if defined(_WIN32)
#define WIN32_LEAN_AND_MEAN
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <shellapi.h>
#include <io.h>
// words that Windows takes for itself
#undef small
#undef near
#undef far
#undef CONST
#undef FAR
#undef NEAR
#else
#include <csignal>
#include <sys/mman.h>
#include <sys/time.h>
#include <sys/wait.h>
#include <unistd.h>
#if defined(__APPLE__)
#include <mach-o/dyld.h>
#endif
#endif

static void osFault(char *address, void *context);      // a bad memory access; does not return
static void osTimeUp();                                 // the timer of osTimer; does not return

#if defined(_WIN32)
static UINT oldCodePage = 0;                             // of the console, which outlives this process
[[noreturn]] static void osExit(int code) {
  if (oldCodePage) SetConsoleOutputCP(oldCodePage);
  TerminateProcess(GetCurrentProcess(), (UINT)code);
  for (;;) Sleep(1000);
}
static std::wstring wide(const char *s) {
  int n = MultiByteToWideChar(CP_UTF8, 0, s, -1, nullptr, 0);
  std::wstring w((size_t)(n > 0 ? n : 1), 0);
  MultiByteToWideChar(CP_UTF8, 0, s, -1, &w[0], n);
  w.resize(wcslen(w.c_str()));
  return w;
}
static std::string narrow(const wchar_t *s) {
  int n = WideCharToMultiByte(CP_UTF8, 0, s, -1, nullptr, 0, nullptr, nullptr);
  std::string r((size_t)(n > 0 ? n : 1), 0);
  WideCharToMultiByte(CP_UTF8, 0, s, -1, &r[0], n, nullptr, nullptr);
  r.resize(strlen(r.c_str()));
  return r;
}
static int osOpen(const char *file) { return _wopen(wide(file).c_str(), _O_RDONLY | _O_BINARY); }
// Windows counts reserved memory only once it is committed: the handler below commits what is touched.
struct Lazy { char *from, *to; DWORD protect; };
static std::vector<Lazy> lazies;
static char *osReserve(size_t bytes, bool code = false, bool lazy = true) {
  char *p = (char *)VirtualAlloc(nullptr, bytes, MEM_RESERVE, PAGE_NOACCESS);
  if (p && lazy) lazies.push_back({p, p + bytes, (DWORD)(code ? PAGE_EXECUTE_READWRITE : PAGE_READWRITE)});
  return p;
}
static bool osCommit(void *p, size_t bytes) { return VirtualAlloc(p, bytes, MEM_COMMIT, PAGE_READWRITE) != nullptr; }
static void osGuard(char *p, size_t bytes) {             // takes the part away from the region it lies in
  for (Lazy &l : lazies) if (p >= l.from && p < l.to) { if (p == l.from) l.from = p + bytes; else l.to = p; return; }
}
static LONG CALLBACK onException(EXCEPTION_POINTERS *e) {
  DWORD code = e->ExceptionRecord->ExceptionCode;
  if (code == EXCEPTION_STACK_OVERFLOW) osFault(nullptr, e);
  if (code != EXCEPTION_ACCESS_VIOLATION && code != EXCEPTION_IN_PAGE_ERROR && code != EXCEPTION_ILLEGAL_INSTRUCTION) return EXCEPTION_CONTINUE_SEARCH;
  char *p = code == EXCEPTION_ILLEGAL_INSTRUCTION ? (char *)e->ExceptionRecord->ExceptionAddress : (char *)e->ExceptionRecord->ExceptionInformation[1];
  if (code == EXCEPTION_ACCESS_VIOLATION) for (Lazy &l : lazies) {
    if (p < l.from || p >= l.to) continue;
    const size_t CHUNK = 1 << 18;
    char *a = std::max(l.from, (char *)((uintptr_t)p & ~(uintptr_t)(CHUNK - 1))), *b = std::min(l.to, (char *)(((uintptr_t)p | (CHUNK - 1)) + 1));
    MEMORY_BASIC_INFORMATION m;
    if (VirtualQuery(p, &m, sizeof m) && m.State == MEM_COMMIT) break;       // there already: a real error
    if (VirtualAlloc(a, (size_t)(b - a), MEM_COMMIT, l.protect)) return EXCEPTION_CONTINUE_EXECUTION;
    static const char m2[] = "out of memory\n";
    if (_write(2, m2, sizeof m2 - 1)) {}
    osExit(5);
  }
  osFault(p, e);
  return EXCEPTION_CONTINUE_SEARCH;
}
static void osCatchFaults() {
  ULONG room = 1 << 16;
  SetThreadStackGuarantee(&room);
  AddVectoredExceptionHandler(1, onException);
}
static double timerSeconds;
static void osTimer(double s) {
  if (s <= 0) return;
  timerSeconds = s;
  CreateThread(nullptr, 0, [](void *) -> DWORD { Sleep((DWORD)(timerSeconds * 1000)); osTimeUp(); return 0; }, nullptr, 0, nullptr);
}
[[maybe_unused]] static std::string osProgramFile() {
  std::wstring w(32768, 0);
  w.resize(GetModuleFileNameW(nullptr, &w[0], (DWORD)w.size()));
  return narrow(w.c_str());
}
[[maybe_unused]] static bool osKeyboard() { return _isatty(0); }
static int realMain(int argc, char **argv);
// The program's calls use the stack of a thread of our own, which Windows extends as it is used.
static const size_t CALL_BYTES = (size_t)1 << 30;
static int osMain() {
  int n = 0;
  wchar_t **w = CommandLineToArgvW(GetCommandLineW(), &n);
  static std::vector<std::string> args;
  static std::vector<char *> ptrs;
  for (int i = 0; i < n; i++) args.push_back(narrow(w[i]));
  for (std::string &a : args) ptrs.push_back(&a[0]);
  ptrs.push_back(nullptr);
  for (int fd = 0; fd < 3; fd++) _setmode(fd, _O_BINARY);
  if (_isatty(1) || _isatty(2)) { oldCodePage = GetConsoleOutputCP(); SetConsoleOutputCP(CP_UTF8); }
  HANDLE t = CreateThread(nullptr, CALL_BYTES, [](void *) -> DWORD { int r = realMain((int)args.size(), ptrs.data()); fflush(stdout); osExit(r); }, nullptr, STACK_SIZE_PARAM_IS_A_RESERVATION, nullptr);
  if (!t) { fprintf(stderr, "cannot start: no memory for the stack\n"); return 5; }
  WaitForSingleObject(t, INFINITE);
  return 0;
}
#else
[[noreturn]] static void osExit(int code) { _exit(code); }
static int osOpen(const char *file) { return open(file, O_RDONLY); }
#if !defined(MAP_NORESERVE)
#define MAP_NORESERVE 0
#endif
static char *osReserve(size_t bytes, bool code = false, bool = true) {
  char *p = (char *)mmap(nullptr, bytes, PROT_READ | PROT_WRITE | (code ? PROT_EXEC : 0), MAP_PRIVATE | MAP_ANON | MAP_NORESERVE, -1, 0);
  return p == MAP_FAILED ? nullptr : p;
}
static bool osCommit(void *, size_t) { return true; }
static void osGuard(char *p, size_t bytes) { mprotect(p, bytes, PROT_NONE); }
static void osCatchFaults() {
  static char alt[65536];
  stack_t ss{};
  ss.ss_sp = alt;
  ss.ss_size = sizeof alt;
  sigaltstack(&ss, nullptr);
  struct sigaction sa{};
  sa.sa_sigaction = [](int, siginfo_t *si, void *u) { osFault((char *)si->si_addr, u); };
  sa.sa_flags = SA_SIGINFO | SA_ONSTACK;
  sigaction(SIGSEGV, &sa, nullptr);
  sigaction(SIGBUS, &sa, nullptr);
  struct sigaction sb{};
  sb.sa_handler = [](int) { osTimeUp(); };
  sb.sa_flags = SA_ONSTACK;
  sigaction(SIGALRM, &sb, nullptr);
}
static void osTimer(double s) {                          // 0 stops it
  itimerval it{};
  it.it_value.tv_sec = (time_t)s;
  it.it_value.tv_usec = (suseconds_t)((s - (double)(time_t)s) * 1e6);
  setitimer(ITIMER_REAL, &it, nullptr);
}
[[maybe_unused]] static std::string osProgramFile() {
  std::string s(65536, 0);
#if defined(__APPLE__)
  uint32_t n = (uint32_t)s.size();
  if (_NSGetExecutablePath(&s[0], &n)) return "";
#else
  ssize_t n = readlink("/proc/self/exe", &s[0], s.size() - 1);
  if (n < 0) return "";
#endif
  char *r = realpath(s.c_str(), nullptr);                // through links, so that a link to the program finds its files
  if (!r) return s.c_str();
  s = r;
  free(r);
  return s;
}
[[maybe_unused]] static bool osKeyboard() { return isatty(0); }
#endif

// printf to a file descriptor
static void say(int fd, const char *format, ...) {
  char b[2000];
  va_list v;
  va_start(v, format);
  int n = vsnprintf(b, sizeof b, format, v);
  va_end(v);
  if (n > 0 && write(fd, b, (unsigned)std::min(n, (int)sizeof b - 1))) {}
}
