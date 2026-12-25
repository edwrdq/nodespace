# nodespace

A JavaScript engine written in [Whitespace](https://en.wikipedia.org/wiki/Whitespace_(programming_language)), the programming language whose only characters are space, tab and newline.

The engine is one file, [`engine.ws`](engine.ws). It is 4 MB long and contains no visible characters. We recommend reviewing it in an editor that can display whitespace.

It passes **84.19% of [test262](https://github.com/tc39/test262)**, the official conformance suite: 45,557 of 54,111 tests. No test is skipped, edited or special-cased.

## Quick start

```sh
tools/setup.sh          # fetches test262 and the third-party Whitespace interpreter (needs git and cargo)
make                    # builds the runner and engine.ws (needs g++ and python3)
echo 'console.log([1, 2, 3].map(x => x ** 2))' | build/wsrun --nul engine.ws
```

```
[ 1, 4, 9 ]
```

The engine reads a program from standard input, up to a NUL character. Whitespace has no means of detecting the end of its input, so the end has to be sent.

Any conforming Whitespace interpreter will do. The one we did not write is used like this:

```sh
(cat tests/fizzbuzz.js; printf '\0') | third_party/whitespace-rs/target/release/wsc engine.ws
```

## What works

- The whole syntax: classes with private members, generators, async functions, destructuring, modules, tagged templates, `using`, sloppy mode, `with` and direct `eval`.
- Numbers are IEEE 754 doubles. Whitespace has only integers, so every decimal is computed from integers and rounded once. The output is compared with node's on random input, digit by digit.
- Garbage collection, proxies, regular expressions with lookbehind and Unicode sets, typed arrays, shared memory, realms, promises, iterator helpers.

What does not:

- `Temporal` and `Intl` are missing. They account for most of the failing tests.
- Agents: there is one thread, and Whitespace has no way to start another.
- Tail calls are not eliminated.
- There is no clock and no source of randomness in Whitespace. `Date.now()` begins at 1 January 2026 and advances by its own reckoning; `Math.random()` is reproducible.
- There are no files, no network and no `require`. A program can read its own text and print.

## Performance

Whole-process wall-clock time, including startup. Medians of 5 runs on an Intel Core i7-13620H with node v26.14.0; one run each for wsc, which runs with arbitrary-precision integers. Lower is better. Reproduce with `python3 tools/bench.py`.

| program | node | node, no JIT | nodespace on wsrun | nodespace on wsc | wsrun / node |
|---|---:|---:|---:|---:|---:|
| hello | 18 ms | 22 ms | 27 ms | 186 ms | 1.5x |
| bigint | 28 ms | 28 ms | 37 ms | 1.41 s | 1.3x |
| fib | 35 ms | 146 ms | 376 ms | > 30 s | 10.9x |
| nbody | 26 ms | 50 ms | 1.38 s | > 30 s | 53.3x |
| objects | 91 ms | 167 ms | 348 ms | > 30 s | 3.8x |
| sieve | 42 ms | 117 ms | 410 ms | > 30 s | 9.8x |
| sort | 83 ms | 130 ms | 283 ms | > 30 s | 3.4x |
| strings | 68 ms | 87 ms | 283 ms | > 30 s | 4.2x |

`node, no JIT` is `node --jitless`. `wsrun` is our runner, which compiles Whitespace to machine code; `wsc` is the third-party interpreter. The programs are in [`bench/`](bench), and a time counts only if the output is identical to node's.

Node remains the better choice for programs that must finish early. It is, however, visible.

## How it works

| part | where | what |
|---|---|---|
| engine | `engine/*.bl` | lexer, parser, bytecode compiler, virtual machine, collector and library, about 12,000 lines |
| Blank | [`lang/`](lang/README.md) | a small language with functions, variables, arrays and strings that compiles to standard Whitespace |
| runner | `runner/` | runs any Whitespace program; compiles to x86-64, integers of any size. It knows nothing about JavaScript |

`engine.ws` uses only the standard instructions. JavaScript source is compiled to bytecode on the Whitespace heap and run by an interpreter loop, itself about 330,000 Whitespace instructions with everything around it. Values are integers: odd ones are JavaScript integers, even ones are addresses. A conservative mark-and-sweep collector frees the rest.

The reasoning behind each choice is in [DECISIONS.md](DECISIONS.md).

## Tests

```sh
make test                      # everything below, side by side, about half a minute
python3 tools/test262.py       # the full conformance suite, about 90 seconds on 16 cores
```

- `engine.ws` contains only spaces, tabs and newlines, is protected from git and editors, and is exactly what the sources compile to.
- JavaScript programs must print what node prints, on our runner, in its strict mode (floor division, no reads of unwritten cells) and on the third-party interpreter.
- 40,000 random number expressions must match node.
- 1,000 random Whitespace programs must behave the same on our runner and on the third-party interpreter.

Every test runs under a time and a memory limit. The history of the conformance rate is in [TEST262.md](TEST262.md).

## Contributing

Please do not run a formatter on `engine.ws`. Diffs of it are hard to review; change the sources in `engine/` and run `make`. Trailing whitespace is significant. So is the rest.
