// Writes engine/localedata.bl: a sorted table "key=value" with locale aliases, likely subtags and regional preferences.
// Sources: the CLDR files of liblangtag (aliases, lists of codes) and node's own Intl (values from a newer CLDR).
const fs = require('fs'), D = '/usr/share/liblangtag/common/', T = new Map();
const xml = f => fs.readFileSync(D + f, 'utf8').replace(/<!--[^]*?-->/g, ''), put = (k, v) => { if (!T.has(k)) T.set(k, v); };
const meta = xml('supplemental/supplementalMetadata.xml'), lc = s => s.toLowerCase().replace(/_/g, '-');
const each = (tag, f) => { for (const m of meta.matchAll(new RegExp(`<${tag} type="([^"]*)" replacement="([^"]*)"`, 'g'))) f(m[1], m[2]); };
put('ktz-est', 'papty');            // the alias moved in a newer CLDR
const seg = /^[a-z0-9]{3,8}(-[a-z0-9]{3,8})*$/;
each('languageAlias', (a, b) => put('l' + lc(a), lc(b)));
each('scriptAlias', (a, b) => put('s' + lc(a), lc(b)));
each('territoryAlias', (a, b) => { if (/^([A-Z]{2}|\d{3})$/.test(a)) put('t' + lc(a), lc(b)); });
each('variantAlias', (a, b) => put('v' + lc(a), lc(b)));
each('subdivisionAlias', (a, b) => { b = lc(b.split(' ')[0]); put('d' + lc(a), /^([a-z]{2}|\d{3})$/.test(b) ? b + 'zzzz' : b); });
for (const f of fs.readdirSync(D + 'bcp47')) for (const k of xml('bcp47/' + f).matchAll(/<key [^>]*?name="(\w\w)"[^]*?<\/key>/g)) for (const t of k[0].matchAll(/<type [^>]*>/g)) {
  const at = n => (new RegExp(` ${n}="([^"]*)"`).exec(t[0]) || [])[1], name = at('name'), pref = at('preferred');
  if (pref) put(`k${k[1]}-${name}`, pref);
  for (const a of (at('alias') || '').toLowerCase().split(' ')) if (seg.test(a) && a !== name) put(`k${k[1]}-${a}`, pref || name);
}
put('kms-imperial', 'uksystem'); for (const k of ['kb', 'kc', 'kh', 'kk', 'kn']) put(`k${k}-yes`, 'true');
// likely subtags; the value is only the region when the language stays and the script is Latin
const likely = (from, to) => { const m = /^([a-z]+)-Latn-(\w+)$/.exec(to); put('m' + from.toLowerCase(), m && m[1] === from ? m[2].toLowerCase() : to.toLowerCase()); };
const scripts = new Set(['Zyyy', 'Zinh', 'Zzzz', 'Brai']), regions = new Set(['001']);
for (const m of xml('supplemental/likelySubtags.xml').matchAll(/from="([^"]*)" to="([^"]*)"/g)) {
  const from = m[1].replace(/_/g, '-'), to = new Intl.Locale(from).maximize().toString(); scripts.add(m[2].split('_')[1]);
  if (new Intl.Locale(from).toString() === from && to !== from) likely(from, to);
}
const abc = [...'abcdefghijklmnopqrstuvwxyz'];
for (const a of abc) for (const b of abc) for (const c of ['', ...abc]) { const t = a + b + c, l = new Intl.Locale(t); if (l.toString() === t && l.maximize().toString() !== t) likely(t, l.maximize().toString()); }
for (let i = 0; i < 676; i++) { const r = String.fromCharCode(65 + i / 26, 65 + i % 26), n = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }).of(r); if (n && Intl.getCanonicalLocales('und-' + r)[0] === 'und-' + r) regions.add(r); }
const L = s => new Intl.Locale(s);
for (const s of scripts) { const d = L('und-' + s).getTextInfo().direction; if (d && !['Zyyy', 'Zinh', 'Zzzz', 'Brai'].includes(s)) put('r' + s.toLowerCase(), d); }
const cals = r => L('und-' + r).getCalendars().map(c => c === 'gregorian' ? 'gregory' : c).filter(c => c !== 'islamic' && c !== 'islamic-rgsa').join(' ');
const week = r => { const w = L('und-' + r).getWeekInfo(); return w.firstDay + w.weekend.join(''); };
for (const r of regions) {
  const k = r.toLowerCase(); for (const [p, f] of [['c', cals], ['w', week]]) if (r === '001' || f(r) !== f('001')) put(p + k, f(r));
  const z = L('und-' + r).getTimeZones(); if (z && z.length) put('z' + k, z.join(' '));
}
for (const r of Intl.supportedValuesOf ? [...new Set(xml('supplemental/supplementalData.xml').matchAll(/<hours preferred="\w"[^>]*regions="([^"]*)"/g).flatMap(m => m[1].split(/\s+/)))] : []) if (/^[A-Z]{2}$/.test(r)) try { put('h' + lc(r), new Intl.Locale('und-' + r).getHourCycles()[0]); } catch {}
for (const m of xml('supplemental/supplementalData.xml').matchAll(/<hours preferred="(\w)"[^>]*regions="([^"]*)"/g)) for (const x of m[2].split(/\s+/)) if (x) put('h' + lc(x), { H: 'h23', h: 'h12', K: 'h11', k: 'h24' }[m[1]]);
// supported locales
const langs = require('./gen_intl.js').LANGS;
const avail = new Set(), native = { ar: 'arab', hi: 'deva', mr: 'deva' };
const systems = t => { const n = L(t).getNumberingSystems(), x = native[t.split('-')[0]]; if (n.join() === 'latn' && x) n.push(x); return n.join(' '); };
for (const l of langs) for (const s of ['', '-Hans', '-Hant', '-Latn', '-Cyrl', '-Arab']) for (const r of ['', ...regions, '419', '150']) { const t = l + s + (r && '-' + r); if (Intl.NumberFormat.supportedLocalesOf(t, { localeMatcher: 'lookup' }).length && new Intl.NumberFormat(t).resolvedOptions().locale === t) avail.add(t); }
for (const t of avail) {
  const up = t.replace(/-[^-]*$/, ''); put('S' + t.toLowerCase(), '');
  for (const [p, f, d] of [['n', systems, 'latn'], ['o', t => L(t).getCollations().join(' '), 'emoji eor']]) if (f(t) !== (up === t ? d : f(up))) put(p + t.toLowerCase(), f(t));
}
for (const k of ['collation', 'currency', 'numberingSystem', 'unit']) put('V' + k, Intl.supportedValuesOf(k).filter(v => k !== 'collation' || langs.some(l => new Intl.Collator(l, { collation: v }).resolvedOptions().collation === v)).join(' '));
// digits of each numbering system, and currencies without two decimals
for (const n of Intl.supportedValuesOf('numberingSystem')) { const d = [...'0123456789'].map(c => new Intl.NumberFormat('en-u-nu-' + n, { useGrouping: false }).format(+c)).join(''); if (n !== 'latn') put('D' + n, d); }
for (const c of Intl.supportedValuesOf('currency')) { const d = new Intl.NumberFormat('en', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits; if (d !== 2) put('F' + c.toLowerCase(), d + ''); }
// the root collation, see gen_coll.js
for (const [k, v] of Object.entries(require('./gen_coll.js').data)) put('X' + k, v);
const { code, sizes, bytes } = require('./chunk.js').chunk('d_locale', T), count = {}; for (const [k] of T) count[k[0]] = (count[k[0]] || 0) + 1;
console.error('entries', T.size, 'characters', sizes[1], 'deflated', bytes, 'locales', avail.size, JSON.stringify(count));
fs.writeFileSync(__dirname + '/../engine/localedata.bl', `// Generated by tools/gen_locale.js from CLDR data. Do not edit.
const LCELLS = ${sizes[0]}; const LCHARS = ${sizes[1]}; const LLINES = ${sizes[2]};
${code}`);
