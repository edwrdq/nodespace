
## Two crashes, once each, under full load (25 Dec, 13:30) - watching
During 60,000 random programs, `wsrun` reported "internal crash" once (seed 50, program 1299) and, minutes later, Python aborted with a corrupted heap while freeing its own syntax tree. The program ran 3,000 more times with the same output, and the runner is clean under the address and undefined-behaviour sanitizers. Two unrelated programs failing once each points to the machine under load rather than to this code, but that is not proven.

Again once at 17:20 (`tests/fuzz_js.py 2500 1 -k leaving`, program 1_340, before it printed anything). That program 23,000 times and a one-line program 80,000 times, 16 at once, ran without a crash. As Python's own heap broke in the same way, the computer under full load is a likely cause, not the runner. The runner now prints the address, the registers and its memory areas after "internal crash"; look at them when it happens again.
