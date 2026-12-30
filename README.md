# nodespace

<img src="docs/engine-ws.png" width="420" alt="engine.ws open in a viewer: hundreds of numbered lines that look empty">

A JavaScript engine written in [Whitespace](https://en.wikipedia.org/wiki/Whitespace_(programming_language)), a language whose only characters are space, tab and newline. Whitespace gives you a stack, a heap, integers, jumps and byte input and output. This is what happens when you push that as far as it goes.

**[Try it in your browser](https://edwrdq.github.io/nodespace/)**

The whole engine is one file, [`engine.ws`](engine.ws). It is 14.8 MB and looks empty.

```sh
$ echo 'console.log([1, 2, 3].map(x => x * 2))' | nodespace
[ 2, 4, 6 ]
```

It passes all 54,111 tests of [test262](https://github.com/tc39/test262), the official JavaScript conformance suite, with none skipped.

## Install

Linux and macOS (also Git Bash on Windows):

```sh
curl -fsSL https://github.com/edwrdq/nodespace/releases/latest/download/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://github.com/edwrdq/nodespace/releases/latest/download/install.ps1 | iex
```

Or download an archive from [Releases](https://github.com/edwrdq/nodespace/releases) and keep `nodespace` and `engine.ws` in the same folder.

## Use

```sh
nodespace file.js
echo 'console.log(1 + 1)' | nodespace
```

## How it works

Nobody wrote the Whitespace by hand. There are three parts:

- **Blank** ([`lang/`](lang/)) is a small language that compiles to Whitespace.
- **The engine** ([`engine/`](engine/)) is about 36,500 lines of Blank, including generated Unicode and locale tables: parser, bytecode compiler, virtual machine, garbage collector, regular expressions, `Intl` and `Temporal`.
- **The runner** ([`runner/`](runner/)) is a C++ Whitespace runner that compiles to x86-64. It knows nothing about JavaScript.

Whitespace only has integers, so numbers with fractions are built from integer arithmetic.

The engine uses only standard Whitespace, so it also runs, far more slowly, in an interpreter that was not written for it, [whitespace-rs](https://github.com/CensoredUsername/whitespace-rs):

```sh
printf 'console.log(1 + 1)\0' | wsc -e big engine.ws
```

There is a longer explanation [here](https://edwrdq.github.io/nodespace/how.html).

## Speed

Fast for Whitespace, slower than Node.

Times include startup, i7-13620H, node 26:

| Benchmark | node | nodespace | Ratio |
|---|---:|---:|---:|
| hello | 22 ms | 27 ms | 1.2x |
| bigint | 28 ms | 37 ms | 1.3x |
| strings | 67 ms | 160 ms | 2.4x |
| sort | 86 ms | 225 ms | 2.6x |
| objects | 91 ms | 242 ms | 2.7x |
| sieve | 40 ms | 163 ms | 4.1x |
| fib | 40 ms | 194 ms | 4.9x |
| nbody | 29 ms | 148 ms | 5.2x |

ARM processors use an interpreter, about 10 times slower. On Apple silicon the installer picks the Intel build if Rosetta is there.

The [browser version](web/) compiles to WebAssembly instead and is several times slower than the native runner.

## Limits

- It is an engine, not a replacement for Node: no `require`, files or network.
- Whitespace has no clock or randomness. Time is simulated, the time zone is UTC, and `Math.random()` repeats on every run.
- Uncaught errors are printed, but the exit status is still 0.

## Build

Needs `make`, a C++17 compiler and Python 3.

```sh
make                   # the runner and engine.ws
make build/nodespace   # the program people install
```

Tests also need Node.js 26 and Rust:

```sh
tools/setup.sh              # gets whitespace-rs and test262
make test
python3 tools/test262.py
```

## Who made this

I wrote the [plan and rules](PLAN.md). Claude Code wrote the code, and its choices are logged in [DECISIONS.md](DECISIONS.md).

## License

[MIT](LICENSE). The copy of Node's `util.inspect` in `web/vendor/` has its own [MIT license](web/vendor/inspect.LICENSE).
