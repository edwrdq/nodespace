
## Two crashes, once each, under full load (25 Dec, 13:30) - watching
During 60,000 random programs, `wsrun` reported "internal crash" once (seed 50, program 1299) and, minutes later, Python aborted with a corrupted heap while freeing its own syntax tree. The program ran 3,000 more times with the same output, and the runner is clean under the address and undefined-behaviour sanitizers. Two unrelated programs failing once each points to the machine under load rather than to this code, but that is not proven.
