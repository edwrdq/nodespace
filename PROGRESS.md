# Progress

1. [x] Whitespace runner: `runner/`, tests `tests/test_runner.py`, `tests/fuzz_runner.py`
2. [x] small language "Blank": `lang/blank.py`, docs `lang/README.md`, tests `tests/test_lang.sh`
3. [x] JS integers, strings, variables, control flow, functions
4. [x] JS decimals
5. [x] objects, arrays, closures, exceptions, GC
6. [x] test262: 100% (54,111 of 54,111)
7. [x] benchmarks against node: `tools/bench.py`. The user decided on no README (2026-12-25): do not create one.

Setup: `tools/setup.sh`, then `make`.

Tests: `make test` runs all of them side by side (about half a minute). `tools/test262.py --log` runs all of test262 (about 90 s, 16 cores) and adds a line to `TEST262.md`; failures are in `results/full-failures.txt`.

## The current goal (2026-12-25, from START_TIME, at least 16 hours)
Work in this order, then start again; never let the test262 rate drop.
1. Speed: `tools/bench.py`, `tools/hot.py file.js` (instructions per engine function; `-s` sampled, `-l` per bytecode case). The runner must learn nothing about JavaScript.
2. Unmodified npm packages: programs in `tests/npm/`, run by `tests/npm.py` (88 of 88 equal to node; `// shims, browser` as the first line gives a program stand-ins for browser globals and the browser files of its packages). Add a package to `build/npm` with npm install, write a program, copy `package.json` and the lock file back.
3. Intl: all services exist. Known gaps: `formatRange` picks other fields than ICU in rare cases, generic zone names with a country ("Côte d'Ivoire Time").
4. Agents and Atomics.waitAsync: done.
5. test262 failures: none left.
6. Random programs against node: `tests/fuzz_js.py COUNT SEED` (one kind of program alone: `-k ordering`, `classy`, `naming`, `driven`, `leaving`, `watching`, `regexes`, `placing` or `bytes`; differing programs are kept in build/fuzz_js; shrink with `tests/fuzz_js_shrink.py`), `fuzz_syntax.py`, `fuzz_api.py` (calls of every built-in with odd arguments: `COUNT SEED PARTS -v`, and `Temporal` or `Intl` for those: a few hundred of 100,000 calls differ, mostly in the wording of errors), `fuzz_intl.py` (`COUNT SEED dtf` for dates), `fuzz_dates.py`, `fuzz_numbers.py`. What is left of `fuzz_js` with other seeds is wording of a few error messages.

Where things are: `engine/b_math.bl` Math functions, `b_callsite.bl` error messages, `b_numfmt.bl`, `b_tzformat.bl` dates, `b_numzcoll.bl` collation, `b_num*.bl` other Intl services; generated tables in `*data.bl` and `unicode.bl` (scripts in `tools/gen_*.js`).

Release: write `tools/notes/vX.Y.Z.md`, then push the tag `vX.Y.Z` (see `.github/workflows/release.yml`; `tests/test_release.py` tests a finished program, `tools/package.sh` builds one).

Commit with `sh tools/save.sh "message"`, which also pushes.
