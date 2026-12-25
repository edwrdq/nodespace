// A chunk is a sorted text table, lines of "key=value", deflated and written as a Blank data function.
const zlib = require('zlib');
exports.chunk = (name, entries) => {
  const es = [...entries].map(([k, v]) => { if (/[=\n]/.test(k) || /\n/.test(v)) throw new Error('bad entry ' + k); return [k, v]; });
  es.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  for (let i = 1; i < es.length; i++) if (es[i][0] === es[i - 1][0]) throw new Error('twice: ' + es[i][0]);
  const text = es.map(e => e.join('=')).join('\n') + '\n', z = zlib.deflateRawSync(Buffer.from(text, 'utf8'), { level: 9, memLevel: 9 });
  const cells = []; let b = 0n, n = 0n;
  for (const x of z) { b |= BigInt(x) << n; n += 8n; if (n >= 20n) { cells.push(Number(b & 0xfffffn)); b >>= 20n; n -= 20n; } }
  cells.push(Number(b), 0, 0);
  const body = cells.join(', ').replace(/(.{1,180})(, |$)/g, '$1,\n').replace(/,\n$/, '');
  return { code: `data ${name} { ${body} }\n`, sizes: [cells.length, text.length, es.length], bytes: z.length };
};
