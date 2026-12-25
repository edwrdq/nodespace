let a = 0n, b = 1n; for (let i = 0; i < 20000; i++) [a, b] = [b, a + b];
const s = String(a); console.log(s.length, s.slice(0, 30), s.slice(-30));
