// the engine's own tables (Unicode sets, the last match, cached texts) must survive garbage collection
const early = [/\p{Lu}/u.test('É'), /(\w)(\w)/.exec('ab')[2], new Intl.Segmenter('en').segment('e\u0301x')[Symbol.iterator]().next().value.segment.length];
new Function('é1', 'return \\u6262');
let keep = 0;
for (let i = 0; i < 10000; i++) keep += new Array(1000).fill(i).length;
for (let i = 0; i < 100000; i++) keep += [i, { i }, 'x' + i].length;
const a = [];
for (let i = 0; i < 2000; i++) a.push({ v: [i, i + 1, i + 2, i + 3, i + 4, i + 5] });
let bad = 0;
try { new Function('\u200da'); bad++; } catch {}
try { new Function('\\u{6262}c = 1; \\u{62c} = 2'); } catch { bad++; }
console.log(early.join(), keep, a.length, bad, /\p{Lu}/u.test('É'), /\p{Lu}/u.test('é'), RegExp.$1, RegExp.$2, new Intl.Segmenter('en').segment('e\u0301x')[Symbol.iterator]().next().value.segment.length, 'É'.toLowerCase());
