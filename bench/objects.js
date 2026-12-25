class Node { constructor(k, v) { this.k = k; this.v = v; this.l = this.r = null; } }
class Tree { root = null; size = 0;
  set(k, v) { let p = null, n = this.root; while (n) { if (n.k === k) { n.v = v; return; } p = n; n = k < n.k ? n.l : n.r; } const x = new Node(k, v); this.size++; if (!p) this.root = x; else if (k < p.k) p.l = x; else p.r = x; }
  *[Symbol.iterator]() { const st = []; let n = this.root; while (n || st.length) { while (n) { st.push(n); n = n.l; } n = st.pop(); yield n; n = n.r; } } }
const t = new Tree(); let x = 7; for (let i = 0; i < 100000; i++) { x = (x * 16807) % 2147483647; t.set(x % 200000, { i, sq: i * i }); }
let s = 0; for (const n of t) s += n.v.sq % 7; console.log(t.size, s);
