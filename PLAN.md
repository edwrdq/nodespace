# nodespace

Build "nodespace": a JavaScript engine in Whitespace, the language made only of spaces, tabs, and newlines. I'm away for ~16 hours, so don't ask questions. Decide, and log why in DECISIONS.md.

## RULES
- the engine is one file, engine.ws, containing only spaces, tabs, and newlines. add a test for this.
- standard Whitespace only, no custom instructions. it must also work in an existing third-party interpreter.
- you may write a small language that compiles to Whitespace, and a fast Whitespace runner in C++. the runner must know nothing about JavaScript.
- write your own engine, don't port one. stay in this folder, no sudo. put a time and memory limit on every test.
- protect engine.ws from editors and git changing its whitespace.
- never edit, skip, or special-case a test.
- commit after every working step with a short, clear message, then push to origin main right away. never force push, and never commit secrets, tokens, or the test262 folder. if a push fails, log it in STUCK.md, keep working, and retry at the next commit.
- if stuck for an hour, write it in STUCK.md and move on.
- keep PROGRESS.md updated so a new session can continue.

## MILESTONES (test, commit, push, then move on)
1. fast Whitespace runner, checked against the third-party one
2. the small language: functions, variables, arrays, strings
3. JS integers, strings, variables, if, loops, functions
4. real JS decimals built from integers, checked against node
5. objects, arrays, closures, exceptions, garbage collection
6. test262: log the pass rate after every session and keep raising it
7. a dead serious README with benchmarks against node