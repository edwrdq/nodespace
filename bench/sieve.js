const N = 2000000, s = new Array(N + 1).fill(true); let c = 0;
for (let i = 2; i <= N; i++) { if (!s[i]) continue; c++; for (let j = i * i; j <= N; j += i) s[j] = false; }
console.log(c);
