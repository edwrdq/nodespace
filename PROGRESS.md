# Progress

1. [x] Whitespace runner: `runner/`, tests `tests/test_runner.py`, `tests/fuzz_runner.py`
2. [x] small language "Blank": `lang/blank.py`, docs `lang/README.md`, tests `tests/test_lang.sh`
3. [x] JS integers, strings, variables, control flow, functions
4. [x] JS decimals
5. [x] objects, arrays, closures, exceptions, GC
6. [ ] test262
7. [x] benchmarks against node: `tools/bench.py`. The user decided on no README (2026-12-25): do not create one.

Setup: `tools/setup.sh`, then `make`.

Tests: `make test` runs all of them side by side (about half a minute). `tools/test262.py --log` runs all of test262 (about 90 s, 16 cores) and adds a line to `TEST262.md`; failures are in `results/full-failures.txt`.
