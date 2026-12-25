// Writes engine/intldata.bl: the texts Intl's services need, one compressed chunk per language.
// Every value is read off node's own Intl by formatting samples and noting where each part lands.
const fs = require('fs');
const LANGS = 'en de fr es it pt nl sv pl ru tr sl ja ko zh ar fa hi he th sr gv'.split(' ');
const locs = {}; // language -> supported locales, the bare language first
const regions = []; for (let i = 0; i < 676; i++) regions.push(String.fromCharCode(65 + i / 26, 65 + i % 26));
for (const l of LANGS) { locs[l] = []; for (const s of ['', '-Hans', '-Hant', '-Latn', '-Arab']) for (const r of ['', ...regions, '419', '150', '001']) { const t = l + s + (r && '-' + r); if (new Intl.NumberFormat(t).resolvedOptions().locale === t) locs[l].push(t); } }
const D = require('./gen_dates.js');
const E = {}; // language -> Map key -> value
const parent = t => t.includes('-') ? t.replace(/-[^-]*$/, '') : null;
const get = (l, p, t) => { for (; t; t = parent(t)) { const v = E[l].get(p + t.toLowerCase()); if (v !== undefined) return v; } };
// store f(locale) under the prefix p for every locale whose parent has another value
const each = (l, p, f, only) => { for (const t of only || locs[l]) { const v = f(t); if (v !== undefined && get(l, p, t) !== v) E[l].set(p + t.toLowerCase(), v); } };
const NAMES = { integer: '\u0001', group: '', decimal: '', fraction: '', minusSign: '-', plusSign: '+', percentSign: '%', currency: '\u00a4', infinity: '\u0001', nan: '\u0001', approximatelySign: '~' };
const pat = parts => { let s = ''; for (const x of parts) s += x.type === 'literal' ? x.value : x.type === 'unit' ? '\u0003' + x.value + '\u0003' : x.type === 'compact' ? '\u0002' + x.value + '\u0002' : NAMES[x.type] ?? '?' + x.type; return s.replace(/\u0001+/g, '\u0001'); };
const nf = (t, o) => new Intl.NumberFormat(t, o), part = (ps, k) => (ps.find(x => x.type === k) || { value: '' }).value;
function symbols(t) {
  const a = nf(t, { minimumFractionDigits: 1 }).formatToParts(-1234567.5), sci = nf(t, { notation: 'scientific' }).formatToParts(0.001);
  const big = a.filter(x => x.type === 'integer').map(x => [...x.value].length), min = nf(t).formatToParts(1234).some(x => x.type === 'group') ? 1 : 2;
  const cur = s => nf(t, { style: 'currency', currency: 'EUR', currencySign: s }).formatToParts(1234567), size = p => { const w = p.filter(x => x.type === 'integer').map(x => [...x.value].length); return w[w.length - 2]; };
  const rng = nf(t).formatRangeToParts(1, 5).filter(x => x.source === 'shared').map(x => x.value).join('');
  return [part(a, 'decimal'), part(a, 'group'), part(a, 'minusSign'), part(nf(t, { signDisplay: 'always' }).formatToParts(1), 'plusSign'), part(nf(t, { style: 'percent' }).formatToParts(1), 'percentSign'),
    part(nf(t).formatToParts(NaN), 'nan'), part(nf(t).formatToParts(Infinity), 'infinity'), part(sci, 'exponentSeparator'), sci.map((x, i) => x.type === 'exponentMinusSign' ? (sci[i - 1].type === 'literal' ? sci[i - 1].value : '') + x.value + (sci[i + 1].type === 'literal' ? sci[i + 1].value : '') : '').join(''), part(nf(t).formatRangeToParts(1.0001, 1.0002), 'approximatelySign'), rng, big[big.length - 2] + '' + min, part(cur('standard'), 'decimal'), part(cur('standard'), 'group'), size(cur('standard')) + '' + size(cur('accounting'))].join('|');
}
// the direction marks around minus, plus and percent signs, which belong to the signs of the numbering system
const marks = t => [[-5, {}, 'minusSign'], [5, { signDisplay: 'always' }, 'plusSign'], [5, { style: 'percent' }, 'percentSign']].map(([n, o, k]) => { const p = nf(t, o).formatToParts(n), i = p.findIndex(x => x.type === k), m = x => x && x.type === 'literal' && /^[\u061c\u200e]+$/.test(x.value) ? x.value : ''; return [k === 'percentSign' ? '' : m(p[i - 1]), m(p[i + 1])]; });
const signs = (t, o) => [nf(t, o).formatToParts(5), nf(t, o).formatToParts(-5), nf(t, { ...o, signDisplay: 'always' }).formatToParts(5)].map(pat).join('|');
const patterns = t => [signs(t), signs(t, { style: 'percent' }), ...['narrowSymbol', 'code', 'name'].map(d => signs(t, { style: 'currency', currency: 'KRW', currencyDisplay: d })), ...['narrowSymbol', 'code'].map(d => signs(t, { style: 'currency', currency: 'KRW', currencyDisplay: d, currencySign: 'accounting' }))].join('|');
const CAT = ['zero', 'one', 'two', 'few', 'many', 'other'], cats = t => new Intl.PluralRules(t).resolvedOptions().pluralCategories;
// one text per plural category that differs from "other": "z", "o", "t", "f", "m" + text, then the rest
const plural = (t, f, samples) => { const by = {}; for (const n of samples) { const r = f(n); if (r) by[r[0]] ??= r[1]; } const other = by.other ?? Object.values(by)[0]; let s = ''; for (const c of CAT.slice(0, 5)) if (by[c] !== undefined && by[c] !== other) s += 'zotfm'[CAT.indexOf(c)] + by[c] + '\u0004'; return s + other; };
const NUMS = [0, 1, 2, 3, 5, 11, 21, 100, 1.5, 0.5, 1000000];
// one entry per magnitude: how many digits stay, then the text for each plural category of what is written
const MANT = [, [1, 2, 3, 5, 1.5, 9], [21, 22, 23, 25, 11, 12, 21.5], [101, 102, 103, 105, 111, 121, 200, 101.5]];
function compact(t, d, o) {
  const f = nf(t, { ...o, notation: 'compact', compactDisplay: d, maximumFractionDigits: 1 }), out = [], pr = new Intl.PluralRules(t, { maximumFractionDigits: 1 });
  for (let e = 3; e <= (/^ja/.test(t) ? 19 : 14); e++) {
    const p1 = f.formatToParts(10 ** e), digits = p1.filter(x => x.type === 'integer').reduce((a, x) => a + [...x.value].length, 0), k = digits || 1;
    if (o && !part(p1, 'compact')) { out.push(k + ''); continue; }
    out.push(k + (digits ? '' : 'e' + part(p1, 'compact') + '\u0004') + plural(t, n => { const p = f.formatToParts(n * 10 ** (e - k + 1)); if (!part(p, 'integer')) return null; return [pr.select(n), pat(p)]; }, MANT[k] || [10 ** (k - 1), 10 ** (k - 1) + 1.5]));
  }
  return out.join('|');
}
const UNITS = Intl.supportedValuesOf('unit'), CUR = Intl.supportedValuesOf('currency');
const unit = (t, u, d) => { const f = nf(t, { style: 'unit', unit: u, unitDisplay: d, notation: u === 'percent' ? 'compact' : 'standard' }), pr = new Intl.PluralRules(t); return plural(t, n => { if (u === 'percent' && n > 999) return null; const p = f.formatToParts(n); return [pr.select(n), pat(p)]; }, NUMS); };
// units with a text of their own, and "{unit} per second" patterns with \u0005 for the unit's text
const OWN = ['kilometer-per-hour', 'mile-per-hour', 'meter-per-second', 'mile-per-gallon', 'liter-per-kilometer'];
const inside = s => (s.match(/\u0003([^\u0003]*)\u0003/) || [])[1];
const per = (t, u, d) => { for (const x of ['gigabyte', 'meter', 'hour', 'liter']) { if (OWN.includes(x + '-per-' + u) || x === u) continue; const one = o => pat(nf(t, { style: 'unit', unit: o, unitDisplay: d }).formatToParts(5)), a = inside(one(x)), b = one(x + '-per-' + u); if (b.includes(a)) { const v = b.replace(a, '\u0005'), bare = x => x.replace(/\u0003.*\u0003/, ''); return v.split('\u0003').length === 3 && bare(v) === bare(one(x)) ? inside(v) : v; } } };
// narrow texts fall back to the short ones, and a missing "per" text to "{unit}/unit"
const unitText = (l, u, d, t) => get(l, 'U' + d[0] + u + ' ', t) ?? (d === 'narrow' ? get(l, 'Us' + u + ' ', t) : undefined);
const perText = (l, u, d, t) => get(l, 'V' + d[0] + u + ' ', t) ?? (d === 'narrow' ? get(l, 'Vs' + u + ' ', t) : undefined) ?? '\u0005/' + inside(unitText(l, u, d, t).replace(/^.*\u0004/, ''));
const curname = (t, c) => { const mk = o => [nf(t, { style: 'currency', currency: c, currencyDisplay: 'name', ...o }), new Intl.PluralRules(t, o)], w = [mk({ maximumFractionDigits: 0 }), mk({ minimumFractionDigits: 1 })];
  return plural(t, x => { const [f, pr] = w[x[1]]; return [pr.select(x[0]), part(f.formatToParts(x[0]), 'currency')]; }, [...NUMS.filter(Number.isInteger).map(n => [n, 0]), ...NUMS.map(n => [n, 1])]); };
const MAJOR = 'XTS USD EUR GBP JPY CNY KRW INR BRL CAD AUD CHF RUB MXN SEK NOK DKK PLN TRY ILS THB TWD HKD SGD NZD ZAR SAR AED EGP IRR CZK HUF'.split(' ');
exports.LANGS = LANGS;
// every code that has a name in English; the names of dialects are stored with script or region
const abc = [...'abcdefghijklmnopqrstuvwxyz'], enDn = type => { const f = new Intl.DisplayNames('en', { type, fallback: 'none' }); return c => { try { return f.of(c) !== undefined; } catch { return false; } }; };
const two = abc.flatMap(a => abc.map(b => a + b)), three = two.flatMap(a => abc.map(b => a + b));
const DSCRIPTS = three.flatMap(a => abc.map(b => a[0].toUpperCase() + a.slice(1) + b)).filter(enDn('script')), known = [...two, ...three].filter(c => { try { return Intl.getCanonicalLocales(c)[0] === c; } catch { return false; } }).filter(enDn('language'));
const VARS = '1606nict 1694acad 1901 1959acad 1994 1996 abl1943 alalc97 aluku ao1990 arevela arevmda baku1926 balanka barla biske boont cornu dajnko ekavsk emodeng fonipa fonupa hepburn ijekavsk jyutping kkcor kscor lipaw luna1918 monoton ndyuka nedis newfound nulik oxendict pamaka petr1708 pinyin polyton posix puter rigik rozaj rumgr scotland scouse simple solba surmiran sursilv sutsilv tarask uccor ucrcor ulster unifon vaidika valencia vallader wadegile'.split(' ');
// currencies of the past too
const CURS = three.map(c => c.toUpperCase()).filter(enDn('currency'));
const enName = new Intl.DisplayNames('en', { type: 'language' });
const DLANGS = [...new Set([...known, 'und', ...'en-US en-GB en-CA en-AU fr-CA fr-CH de-AT de-CH es-ES es-MX es-419 pt-BR pt-PT zh-Hans zh-Hant nl-BE'.split(' '), ...'ar-001 az-Arab fa-AF hi-Latn nds-NL ro-MD sw-CD'.split(' ')])];
const RUNITS = 'second minute hour day week month quarter year'.split(' ');
const sizes0 = {}, memoY = {}, memo = f => { const m = new Map(); return t => { if (!m.has(t)) m.set(t, f(t)); return m.get(t); }; }; const count = (k, n) => sizes0[k] = (sizes0[k] || 0) + n;
function build() { for (const l of LANGS) {
  E[l] = new Map(); const step = (k, f) => { const b = [...E[l]].join().length; f(); count(k, [...E[l]].join().length - b); };
  step('numbers', () => { each(l, 'N', t => symbols(t + '-u-nu-latn')); for (const nu of ['arab', 'arabext']) each(l, 'N' + nu + ' ', t => { const s = symbols(t + '-u-nu-' + nu).split('|'), m = marks(t + '-u-nu-' + nu); s[2] = m[0].join(s[2]); s[3] = m[1].join(s[3]); s[4] = m[2].join(s[4]); return s.join('|'); }); each(l, 'P', t => patterns(t));
    // other digits can have other patterns; the marks around signs belong to the signs. iget looks for these first
    each(l, 'Platn ', t => { const v = patterns(t + '-u-nu-latn'); return v === get(l, 'P', t) && get(l, 'Platn ', t) === undefined ? undefined : v; });
    for (const nu of ['arab', 'arabext']) each(l, 'P' + nu + ' ', t => { let v = patterns(t + '-u-nu-' + nu); const m = marks(t + '-u-nu-' + nu); '-+%'.split('').forEach((c, i) => { if (m[i][0] + m[i][1]) v = v.replaceAll(m[i][0] + c + m[i][1], c); });
      return v === (get(l, 'Platn ', t) ?? get(l, 'P', t)) && get(l, 'P' + nu + ' ', t) === undefined ? undefined : v; }); });
  step('ranges', () => { const pr = new Intl.PluralRules(l), by = {}; for (const n of NUMS) by[pr.select(n)] ??= n;
    E[l].set('R' + l, CAT.map(a => CAT.map(b => by[a] === undefined || by[b] === undefined ? 5 : CAT.indexOf(pr.selectRange(by[a], by[b]))).join('')).join('')); });
  step('lists', () => { const S = l === 'he' ? [...'אבגד'] : [...'ABCD']; for (const ty of ['conjunction', 'disjunction', 'unit']) for (const d of ['short', 'long', 'narrow']) for (const t of locs[l]) {
    const f = new Intl.ListFormat(t, { type: ty, style: d }), g = p => { const o = []; for (let i = 1; i < p.length; i++) { if (p[i].type === 'literal') { o.push(p[i].value); i++; } else o.push(''); } if (p[0].type !== 'element' || p[p.length - 1].type !== 'element') throw new Error('list ' + t); return o; };
    const v = [...g(f.formatToParts(S)), ...g(f.formatToParts(S.slice(0, 2)))].join('|'), k = 'L' + ty[0]; if (v.split('|').length !== 4) throw new Error('list ' + t);
    if ((get(l, k + d[0], t) ?? (d === 'short' ? undefined : get(l, k + 's', t))) !== v) E[l].set(k + d[0] + t.toLowerCase(), v); } });
  step('relative', () => { for (const u of RUNITS) for (const d of ['short', 'long', 'narrow']) for (const t of locs[l]) {
    const f = new Intl.RelativeTimeFormat(t, { style: d }), au = new Intl.RelativeTimeFormat(t, { style: d, numeric: 'auto' }), pr = new Intl.PluralRules(t);
    const put = (k, v) => { if ((get(l, k + d[0] + u + ' ', t) ?? (d === 'narrow' ? get(l, k + 's' + u + ' ', t) : undefined)) !== v) E[l].set(k + d[0] + u + ' ' + t.toLowerCase(), v); };
    const text = p => p.map(x => x.type === 'literal' ? x.value : x.type === 'integer' ? '\u0001' : '').join('').replace(/\u0001+/g, '\u0001');
    put('T+', plural(t, n => [pr.select(n), text(f.formatToParts(n, u))], NUMS)); put('T-', plural(t, n => [pr.select(n), text(f.formatToParts(-n, u))], NUMS));
    put('Q', [-2, -1, 0, 1, 2].map(n => { const p = au.formatToParts(n, u); return p.length === 1 && p[0].type === 'literal' && p[0].value !== f.format(n, u) ? p[0].value : ''; }).join('|')); } });
  step('names', () => { const dn = (t, type, style, o) => new Intl.DisplayNames(t, { type, style, fallback: 'none', ...o });
    for (const t of locs[l]) {
      const put = (k, v) => { if (v !== undefined && get(l, k, t) !== v) E[l].set(k + t.toLowerCase(), v); };
      const all = (k, type, codes) => { const f = dn(t, type, 'long'), g = dn(t, type, 'short'), h = dn(t, type, 'narrow'), std = type === 'language' && ['long', 'short', 'narrow'].map(z => dn(t, type, z, { languageDisplay: 'standard' })); for (const c of codes) { let a = f.of(c), b = g.of(c), n = h.of(c);
        if (std && c.includes('-')) { [a, b, n].forEach((v, i) => { const q = k + 'lsn'[i] + c.toLowerCase() + ' '; if (v === undefined) return; if (v !== std[i].of(c)) { if (!i || v !== [a, b, n][i - 1] || get(l, q, t) !== undefined) put(q, v); } else if (get(l, q, t) !== undefined || i && [a, b, n].slice(0, i).some((w, m) => w !== std[m].of(c))) put(q, '\x06'); }); continue; } put(k + 'l' + c.toLowerCase() + ' ', a); if (b !== a) put(k + 's' + c.toLowerCase() + ' ', b); if (n !== b) put(k + 'n' + c.toLowerCase() + ' ', n); } };
      all('Dr', 'region', [...regions.filter(r => dn('en', 'region', 'long').of(r) !== undefined && Intl.getCanonicalLocales('und-' + r)[0] === 'und-' + r), '419', '001', '150', '002', '019', '142', '009']);
      all('Dl', 'language', DLANGS); all('Ds', 'script', DSCRIPTS); all('Dc', 'currency', CURS); all('Da', 'calendar', Intl.supportedValuesOf('calendar'));
      const x0 = dn(t, 'language', 'long').of('fr'); if (x0) for (const v of VARS) { const w = dn(t, 'language', 'long').of('fr-' + v); if (w && w !== x0) { const m = w.slice(x0.length).replace(/^ *[(（]|[)）]$/g, ''); if (m !== v.toUpperCase()) put('Dv' + v + ' ', m); } }
      all('Df', 'dateTimeField', ['era', 'year', 'quarter', 'month', 'weekOfYear', 'weekday', 'day', 'dayPeriod', 'hour', 'minute', 'second', 'timeZoneName']);
      const w = dn(t, 'language', 'long').of('fr-Latn-BR'), x = dn(t, 'language', 'long').of('fr'), y = dn(t, 'script', 'long').of('Latn'), z = dn(t, 'region', 'long').of('BR');
      if (!w) continue;                                   // no names of its own: the root pattern
      const i = w.indexOf(x), j = w.indexOf(y, i), k = w.indexOf(z, j); if (i || j < 0 || k < 0) console.error('names', t, w, x, y, z); else put('Dp', [w.slice(x.length, j), w.slice(j + y.length, k), w.slice(k + z.length)].join('|'));
      const q = dn(t, 'language', 'long').of('fr-Hant'), m = q && q.slice(x.length); if (m) { const L = dn(t, 'language', 'long'), C = dn(t, 'script', 'long'), p = get(l, 'Dp', t).split('|'); for (const h of DSCRIPTS) { const v = L.of('fr-' + h); if (!v || !C.of(h)) continue; const u = v.slice(x.length + p[0].length, v.length - p[2].length); if (u !== C.of(h) || get(l, 'Dh' + h.toLowerCase() + ' ', t)) put('Dh' + h.toLowerCase() + ' ', u); } }
    } });
  step('dates', () => { const own = [l, ...D.REGIONS.filter(t => t.split('-')[0] === l)], samples = own.map(D.sample);
    // regional data is stored only where it differs from the parent; "Ga" says whose data another region takes
    const up = (k, t) => { for (let p = parent(t); p; p = parent(p)) { const v = E[l].get(k + p.toLowerCase()); if (v !== undefined) return v; } };
    const put = (k, t, v) => { if (up(k, t) !== v) E[l].set(k + t.toLowerCase(), v); };
    for (const t of own) {
      const nm = D.names(t, 'gregory'); nm.forEach((v, i) => { const r = nm.findIndex(x => x === v); put('Gn' + String.fromCharCode(97 + i) + 'gregory ', t, r < i ? '=' + String.fromCharCode(97 + r) : v); });
      for (const [k, v] of D.dates(t, 'gregory', nm)) put('Gd' + k + 'gregory ', t, v);
      for (const [k, v] of D.ranges(t, nm)) put('Gr' + k + ' ', t, v);
      put('Grq ', t, D.timeRanges(t, nm)); put('Gt', t, D.times(t, nm)); put('Gp', t, D.periods(t)); put('Gz', t, D.zones(t));
      if (t === l) for (const c of D.CALS[l] || []) { const n = D.names(t, c); n.forEach((v, i) => { if (i > 5 && i < 12) return; const r = n.findIndex(x => x === v); put('Gn' + String.fromCharCode(97 + i) + c + ' ', t, r < i ? '=' + String.fromCharCode(97 + r) : v); }); for (const [k, v] of D.dates(t, c, n)) put('Gd' + k + c + ' ', t, v); if (c !== 'iso8601') { const v = D.times(t, n, c); if (v !== get(l, 'Gt', t)) put('Gt' + c + ' ', t, v); } }
    }
    for (const [z, v] of D.zoneNames(l)) if (/[^|]/.test(v)) E[l].set('Gx' + z.toLowerCase(), v);
    for (const t of own) if (t !== l) for (const [z, v] of D.zoneNames(t)) if (v !== (E[l].get('Gx' + z.toLowerCase()) || '|||||')) put('Gx' + z.toLowerCase() + ' ', t, v);
    if (l === 'en') for (const [z, v] of D.zoneGroups()) E[l].set('Gy' + z.toLowerCase(), v.toLowerCase());
    for (const t of locs[l]) if (!own.includes(t)) { const x = D.sample(t), i = samples.indexOf(x), p = own.includes(parent(t)) ? own.indexOf(parent(t)) : 0; let best = i; if (i < 0) { const w = x.split('/'); let top = -1; samples.forEach((q, j) => { const n = q.split('/').filter((y, k) => y === w[k]).length; if (n > top) { top = n; best = j; } }); } if (best !== p) E[l].set('Ga' + t.toLowerCase(), own[best].toLowerCase()); }
  });
  step('compact', () => { each(l, 'Cs', t => compact(t, 'short')); each(l, 'Cl', t => compact(t, 'long')); each(l, 'Cc', t => compact(t, 'short', { style: 'currency', currency: 'KRW', currencyDisplay: 'narrowSymbol' })); each(l, 'X', t => pat(nf(t, { style: 'percent', notation: 'compact' }).formatToParts(0.05))); });
  // units and currency names are stored for the languages and D.REGIONS; "Ba" says whose another region takes
  const own = l === 'zh' ? locs[l] : [l, ...D.REGIONS.filter(t => t.split('-')[0] === l)];
  const words = t => [...UNITS.flatMap(u => ['short', 'long'].map(d => nf(t, { style: 'unit', unit: u, unitDisplay: d }).format(5))), ...MAJOR.map(c => curname(t, c))];
  step('regions', () => { const w = own.map(words); for (const t of locs[l]) if (!own.includes(t)) { const x = words(t); let top = -1, best = 0; w.forEach((q, j) => { const n = q.filter((y, k) => y === x[k]).length; if (n > top) { top = n; best = j; } }); const p = own.includes(parent(t)) ? own.indexOf(parent(t)) : 0; if (best !== p) E[l].set('Ba' + t.toLowerCase(), own[best].toLowerCase()); } });
  step('symbols', () => { for (const [p, d] of [['Y', 'symbol'], ['Z', 'narrowSymbol']]) { const f = memo(t => CUR.map(c => part(nf(t, { style: 'currency', currency: c, currencyDisplay: d }).formatToParts(1), 'currency')));
    for (const t of locs[l]) { const up = parent(t) ? f(parent(t)) : p === 'Z' ? memoY[l] : CUR, v = CUR.map((c, i) => f(t)[i] === up[i] ? '' : c + f(t)[i]).filter(x => x).join('|'); if (v) E[l].set(p + t.toLowerCase(), v); } if (p === 'Y') memoY[l] = f(l); } });
  step('curnames', () => { for (const c of ['XTS', ...CURS.filter(c => c !== 'XTS')]) each(l, 'M' + c.toLowerCase() + ' ', t => curname(t, c), own); });
  step('units', () => { for (const u of [...UNITS, ...OWN]) for (const d of ['short', 'narrow', 'long']) for (const t of own) { const v = unit(t, u, d); if (unitText(l, u, d, t) !== v) E[l].set('U' + d[0] + u + ' ' + t.toLowerCase(), v); }
    for (const u of UNITS) for (const d of ['short', 'narrow', 'long']) for (const t of own) { const v = per(t, u, d); if (v !== undefined && perText(l, u, d, t) !== v) E[l].set('V' + d[0] + u + ' ' + t.toLowerCase(), v); } });
} }
if (require.main === module) {
  build();
  if (process.argv[2] === '--check') { let bad = 0, n = 0; const ex = [];
    for (const l of LANGS) for (const d of ['short', 'narrow', 'long']) { let k = 0; for (const a of UNITS) for (const b of UNITS) if (a !== b && !OWN.includes(a + '-per-' + b)) { n++;
      const w = pat(nf(l, { style: 'unit', unit: a + '-per-' + b, unitDisplay: d }).formatToParts(5)), u = pat(nf(l, { style: 'unit', unit: a, unitDisplay: d }).formatToParts(5)), v = perText(l, b, d, l), g = a === 'percent' && d !== 'long' ? u : v.includes('\u0001') ? v.replace('\u0005', inside(u)) : u.replace(inside(u), v.replace('\u0005', inside(u))); if (g !== w) { bad++; if (k++ < 1) ex.push([l, d, a, b, w, g].map(x => x.replace(/\u0003/g, '^')).join(' ')); } }
    } console.error('per units', n, 'wrong', bad, '\n' + ex.join('\n')); }
  let code = '', total = [0, 0], sizes = [];
  // names and other calendars are in a chunk of their own, unpacked only when one is asked for
  const more = k => /^[DM]/.test(k) || /^G[ndrt]\S* /.test(k) && !/gregory /.test(k);
  for (const w of [0, 1]) LANGS.forEach(l => { const c = require('./chunk.js').chunk((w ? 'd_more_' : 'd_intl_') + l, [...E[l]].filter(e => more(e[0]) == w)); code += c.code; sizes.push(...c.sizes); total[0] += c.sizes[1]; total[1] += c.bytes; });
  console.error(JSON.stringify(sizes0), 'characters', total[0], 'deflated', total[1]);
  fs.writeFileSync(__dirname + '/../engine/intldata.bl', `// Generated by tools/gen_intl.js from node's Intl (CLDR ${process.versions.cldr}). Do not edit.
data d_intl_sizes { ${sizes.join(', ')} }
const NLANGS = ${LANGS.length};
fn intllang(s) { return segidx(s, "${LANGS.join('|')}"); }
fn intlload(i, p) { switch (i) { ${LANGS.map((l, i) => `case ${i}: return d_intl_${l}(p); case ${i + LANGS.length}: return d_more_${l}(p);`).join(' ')} } return p; }
${code}`);
}
