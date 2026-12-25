// Collation data for tools/gen_locale.js: the order of characters in the root collation, read off node's Intl.Collator.
// O: runs of characters in primary order. Every run is a start (delta to the end of the last run, base 36), a letter for the kind
// and a length: ":" each character is a new primary weight, "!" all share the weight before them, "=" they are the same to a collator.
// A: accents in secondary order, runs again; X: characters that sort like others with a small difference, "c=text" pairs.
const c = new Intl.Collator('en'), b = new Intl.Collator('en', { sensitivity: 'base' });
const inScope = i => i < 0xE80 || (i >= 0x10A0 && i < 0x1100) || (i >= 0x1C80 && i < 0x1CC0) || (i >= 0x1D00 && i < 0x2C00) || (i >= 0x2C60 && i < 0x2C80) || (i >= 0x2DE0 && i < 0x3400) || (i >= 0xA640 && i < 0xA6A0) || (i >= 0xA700 && i < 0xA800) || (i >= 0xFB00 && i < 0xFFFE);
// composed letters with a primary weight of their own
const special = ch => { const d = ch.normalize('NFD'); return d.length === 2 && b.compare(ch, d[0]) !== 0; };
const prim = [], marks = [], expand = [], ignored = [];
for (let i = 0; i < 0x10000; i++) {
  if (!inScope(i)) continue; const ch = String.fromCharCode(i); if (!/\p{Assigned}/u.test(ch) || /\p{Co}/u.test(ch) || ch.normalize('NFD') !== ch && !special(ch)) continue;
  if (c.compare(ch, '') === 0) { ignored.push(i); continue; }
  if (b.compare(ch, '') === 0) { marks.push(ch); continue; }
  const k = ch.normalize('NFKD'); if (k !== ch && !special(ch)) { if (b.compare(k, ch) === 0) continue; }
  prim.push(ch);
}
for (const x of ['æ', 'œ', 'Æ', 'Œ', 'ß', 'ẞ', 'ø', 'đ', 'ł', 'ı', 'ŋ', 'ħ', 'þ', 'ð']) for (const y of ['ae', 'oe', 'ss', 'o', 'd', 'l', 'i', 'n', 'h', 'th']) if (b.compare(x, y) === 0) { expand.push(x + '=' + y); const i = prim.indexOf(x); if (i >= 0) prim.splice(i, 1); }
prim.sort(c.compare); marks.sort(c.compare);
const runs = (l, kind) => {
  const r = []; let last = 0;
  for (let i = 0; i < l.length;) {
    const s = l[i].charCodeAt(0), k = i ? kind(l[i - 1], l[i]) : ':'; let j = i + 1;
    while (j < l.length && l[j].charCodeAt(0) === s + j - i && kind(l[j - 1], l[j]) === k) j++;
    r.push((s - last).toString(36) + k + (j - i > 1 ? (j - i).toString(36) : '')); last = s + j - i; i = j;
  }
  return r.join(' ');
};
exports.data = { O: runs(prim, (x, y) => c.compare(x, y) === 0 ? '=' : b.compare(x, y) === 0 ? '!' : ':'), A: runs(marks, (x, y) => c.compare(x, y) === 0 ? '!' : ':'), I: runs(ignored.map(x => String.fromCharCode(x)), () => ':'), X: expand.join(' ') };
if (require.main === module) {
  const all = Object.values(exports.data).join('\n'); console.log('primary', prim.length, 'marks', marks.length, 'ignored', ignored.length, 'characters', all.length, 'deflated', require('zlib').deflateRawSync(all).length, exports.data.X);
  // the model the engine uses, checked against node on random strings
  const P = new Map(), A = new Map(), IG = new Set(ignored), X = new Map(expand.map(x => x.split('='))); let w = 0;
  let g0 = 0; prim.forEach((x, i) => { if (!i || b.compare(prim[i - 1], x)) { w++; g0 = i; } P.set(x, [w, i - g0]); }); marks.forEach((x, i) => A.set(x, i + 1));
  const key = s => { const p = [], q = [], t = []; const add = (ch, extra) => { const o = ch.codePointAt(0); if (IG.has(o)) return; if (A.has(ch)) { q.push(A.get(ch) + 1); t.push(0); return; }
      const nk = ch.normalize('NFKD'); if (!P.has(ch) && X.has(ch)) { [...X.get(ch)].forEach(y => { add(y, extra + 4); }); return; } if (!P.has(ch) && nk !== ch) { [...nk].forEach(y => add(y, extra + 2)); return; }
      p.push(P.has(ch) ? P.get(ch)[0] : 1e6 + o); q.push(0); t.push(P.has(ch) ? P.get(ch)[1] + extra * 100 : extra * 100); };
    const d = [...s.normalize('NFD')]; for (let i = 0; i < d.length; i++) { const z = i + 1 < d.length ? (d[i] + d[i + 1]).normalize('NFC') : ''; if (z.length === 1 && P.has(z)) { add(z, 0); i++; } else add(d[i], 0); } return [p, q, t]; };
  const cmp = (x, y) => { const a = key(x), d = key(y); for (let l = 0; l < 3; l++) for (let i = 0; ; i++) { const u = a[l][i], v = d[l][i]; if (u === undefined || v === undefined) { if (u !== v) return u === undefined ? -1 : 1; break; } if (u !== v) return u < v ? -1 : 1; } return 0; };
  const pools = ['abcABC áàäÁéêÉñÑøßæ-_.,', 'абвгдеёжзАБВЁйЙ -', 'αβγάΑΒέ ', 'abc123 xyz!?@#$%&*()', 'あいうアイウカガがｶ一', 'אבגד ', 'ابتأإ '].map(x => [...x]); let bad = 0; const seen = new Map();
  for (let i = 0; i < 40000; i++) { const p = pools[i % pools.length], g = () => Array.from({ length: 1 + Math.random() * 4 }, () => p[Math.floor(Math.random() * p.length)]).join(''), x = g(), y = g(); if (cmp(x, y) !== c.compare(x, y)) { bad++; const k = i % pools.length; if ((seen.get(k) || 0) < 3) { seen.set(k, (seen.get(k) || 0) + 1); console.log(JSON.stringify([x, y, cmp(x, y), c.compare(x, y)])); } } }
  console.log('special', prim.filter(special).join(' ')); console.log('wrong', bad, 'of 40000');
}
