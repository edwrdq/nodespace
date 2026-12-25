// milestone 3: integers, strings, variables, if, loops, functions
let a = 7, b = -3, c = 2147483647;
console.log(a + b, a - b, a * b, a % b, b % a, -a, +b, c + 1, c * c);
console.log(a & 5, a | 8, a ^ 2, ~a, a << 3, -17 >> 2, -17 >>> 28, 1 << 31, 1 << 32, 4294967296 | 0, 4294967295 | 0);
console.log(a < b, a > b, a <= 7, a >= 8, a == '7', a === '7', a != 7, a !== 7, NaN == NaN, null == undefined, null === undefined);
for (let i = 0, s = 0; i < 10; i++) { if (i === 3) continue; if (i > 7) break; s += i; console.log(i, s); }
let n = 27, steps = 0; while (n !== 1) { n = n % 2 ? 3 * n + 1 : n / 2; steps++; } console.log(steps);
do { steps -= 10; } while (steps > 0); console.log(steps);
function fib(n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); } console.log(fib(20));
function gcd(a, b) { return b ? gcd(b, a % b) : a; } console.log(gcd(1071, 462));
outer: for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { if (j === 2) continue outer; if (i === 2) break outer; console.log(i, j); }
switch (a) { case 1: console.log('one'); case 7: console.log('seven'); case 8: console.log('through'); break; default: console.log('no'); }
let s = 'héllo wörld \u{1F600}'; console.log(s.length, s.toUpperCase(), s.slice(1, 4), s.indexOf('w'), s.charCodeAt(1), s.codePointAt(12), [...s].length, s.split(' '));
console.log('a' < 'b', 'a' + 1 + 2, 1 + 2 + 'a', '5' * '4', '10' / 4, 'x'.repeat(5), 'abc'.at(-1), 'a-b-c'.replaceAll('-', '+'), ' trim '.trim() + '|', 'ab'.padStart(5, 'xy'), 'ab'.padEnd(5));
console.log(`t${1 + 1}${'n'.concat('ested')}`, 'tab\tnew\\', "it's", typeof s, typeof n, typeof fib, typeof undefined, typeof null, typeof {}, typeof 1n, typeof Symbol());
var h = hoisted(); function hoisted() { return typeof later; } var later = 1; console.log(h);
console.log((function () { return arguments.length; })(1, 2, 3), ((a, b = a * 2, ...r) => [a, b, r])(1), ((a, ...r) => r)(1, 2, 3));
