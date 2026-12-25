# Blank

A small language that compiles to standard Whitespace. Every value is an integer of any size.

```
const N = 10;              enum { A, B, C }          // compile-time numbers
fields 2 { proto, props }                            // o.proto means o[2]
var counter = 1;           array buf[100];           // global cells
macro isint(v) = v % 2;                              // expression macro
fn max(a, b) { if (a > b) return a; return b; }
```

- **Statements:** `var if else while do for break continue return switch throw try catch`. A `switch` case takes a list of constants, does not fall through, and compiles to a binary search.
- **Memory:** `p[i]` reads or writes the cell at `p + i`. `__heap` is the first free address.
- **Function values:** `&f` is a number, `icall(f, args...)` calls it.
- **Strings:** `"text"` is whatever the program's `fn __str(chars, length)` returned for it at startup.
- **Built in:** `putc putn readc readn halt`.
- **Exceptions:** `throw e` unwinds through callers to the nearest `try`; the compiler removes temporaries from the data stack on the way.
- **Division:** `/` and `%` are only portable when the result does not depend on rounding of negative numbers.

## How it maps to Whitespace

Whitespace has no local variables, so every local has a fixed heap address. When a call may re-enter the
current function, the locals that are still needed are first copied to a shadow stack (`__shadow` to `__sp`).
If the program defines `fn gc`, temporaries are also moved to locals before any call that can reach it, so all
live values can be found in `0..__vars_end` and on the shadow stack.
- `break` inside a `switch` leaves the enclosing loop, not the switch.
- **Tables:** `data name { 1, 2, 3 }` defines a function: `name(p)` writes the numbers to `p` and returns the address after them. Numbers up to 20 bits are packed three to a literal.
- **Weights:** `hot case X:` says that this case is common; the compiler puts it nearer the root of the dispatch tree.
- **Addresses:** `&global` is the address of a global variable. Globals are neighbours in the order they are declared.
