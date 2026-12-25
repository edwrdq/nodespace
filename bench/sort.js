let x = 12345; const a = [];
for (let i = 0; i < 200000; i++) { x = (x * 1103515245 + 12345) % 2147483648; a.push(x); }
a.sort((p, q) => p - q); let bad = 0; for (let i = 1; i < a.length; i++) if (a[i - 1] > a[i]) bad++;
console.log(bad, a[0], a[100000], a[199999]);
