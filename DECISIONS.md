# Decisions

- **Third-party interpreter: `whitespace-rs` (wsc).** Independent, implements the whole standard with arbitrary precision integers, and fast enough to run a large program.
- **Input ends with a NUL character.** Standard Whitespace has no way to detect end of input: reading past it is an error. The caller appends one NUL (`wsrun --nul`, or `printf '\0'`).
- **I/O is bytes.** That is what wsc does. UTF-8 is handled inside the engine.
- **Never divide negative numbers inexactly.** The original Haskell interpreter rounds down, wsc truncates. The engine must give the same answer either way; `wsrun --floor` tests it.
- **Never read a heap cell before writing it.** wsc treats this as an error by default.
- **Never emit `slide 0`.** wsc crashes on it (index out of bounds in its interpreter).
- **Avoid bignums in simple programs.** One 64-bit overflow permanently switches wsc to its slow interpreter.
- **The runner compiles to x86-64**, with an exact checking interpreter (`--interp`) for other machines and for testing the compiler.
- **Batch mode forks at the first read.** The runner starts the program once and copies the process for every input. It is generic: it knows only that the program asked for input.
