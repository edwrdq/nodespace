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

## Where milestone 6 stands (2026-12-25)
- Done: Temporal (16 calendars, named time zones), Intl locale layer (`engine/b_intl.bl`: Intl.Locale, getCanonicalLocales, supportedValuesOf, and `canonlist`, `bestavail`, `loclookup`, `coerceopts`, `matcheropt`, `iclass`, `i_supported` for the services).
- Next: the Intl services. NumberFormat first (PluralRules, RelativeTimeFormat, DurationFormat and DateTimeFormat need its digits), then DateTimeFormat (also Temporal's toLocaleString), ListFormat, Collator, Segmenter, DisplayNames. Their locale data should go into `tools/gen_locale.js`.
- Three staging tests passed only because `Intl` was missing and fail until the services exist: internalUsage, quote-string-for-nul-character, revoked-get-function-realm-typeerror.
- Outside Intl: `$262.agent` and Atomics.waitAsync (162 tests), regular expression properties of strings (52), and small groups listed in `results/full-failures.txt`.
