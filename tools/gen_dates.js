const fs = require('fs');
// Date and time data for tools/gen_intl.js, read off node's Intl.DateTimeFormat.
// Patterns are texts in which \x01 and a letter stand for a field:
//   year y Y(two digits) r(related) U(name)  month n N(two digits) a w t (short, long, narrow) A W T (the same standing alone)
//   day d D  weekday e E i (short, long, narrow)  era g  hour h H  minute m M  second s S  day period p(am/pm) b(flexible)  zone z
const WD = [undefined, 'short', 'long'], YE = [undefined, 'numeric', '2-digit'], MO = [undefined, 'numeric', '2-digit', 'short', 'long', 'narrow'], DA = [undefined, 'numeric', '2-digit'];
const fmt = new Map();
const dtf = (t, o) => { const k = t + JSON.stringify(o); if (!fmt.has(k)) { if (fmt.size > 5000) fmt.clear(); fmt.set(k, new Intl.DateTimeFormat(t, { timeZone: 'UTC', numberingSystem: 'latn', ...o })); } return fmt.get(k); };
const parts = (t, o, d) => dtf(t, o).formatToParts(d), val = (ps, k) => (ps.find(p => p.type === k) || { value: '' }).value;
const DAYS = [5, 6, 7, 8, 9, 10, 11].map(d => Date.UTC(2021, 8, d, 15, 4, 7)); // Sunday first
const SAMPLE = Date.UTC(2021, 8, 5, 15, 4, 7); // a Sunday, one-digit month, day, hour (12), minute and second
exports.names = (t, cal) => {
  const c = cal === 'gregory' ? {} : { calendar: cal }, seen = {};
  // the first day of each month of a year, by looking at every day of two years
  // Hebrew: the twelve months of an ordinary year, then the two that Adar becomes in a leap year
  const heb = (o, get) => { const m = [], at = d => val(parts(t, { ...c, ...o }, d), get), add = x => { if (m[m.length - 1] !== x) m.push(x); }; for (let d = Date.UTC(2022, 8, 27); d < Date.UTC(2023, 8, 14); d += 864e5 * 5) add(at(d)); if (m.length !== 12) throw new Error('hebrew ' + t + m); return [...m, at(Date.UTC(2024, 1, 20)), at(Date.UTC(2024, 2, 20))].join('\x04'); };
  const mon = (o, get = 'month') => { if (cal === 'hebrew') return heb(o, get); const m = new Map(); for (let d = Date.UTC(2021, 0, 1); d < Date.UTC(2024, 3, 1); d += 864e5 * 9) { const key = val(parts('en', { ...c, month: 'numeric' }, d), 'month'); if (!m.has(key)) m.set(key, val(parts(t, { ...c, ...o }, d), get)); } if (/chinese|dangi/.test(cal)) return [...Array(12)].map((_, i) => m.get(i + 1 + '')).concat(m.get('2bis')).join('\x04'); return [...m].sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]) || (a[0] < b[0] ? -1 : 1)).map(x => x[1]).join('\x04'); };
  const r = [];
  for (const w of ['short', 'long', 'narrow']) { r.push(mon({ month: w, day: 'numeric' }), mon({ month: w })); }
  for (const w of ['short', 'long', 'narrow']) { r.push(DAYS.map(d => val(parts(t, { ...c, weekday: w, month: 'long', day: 'numeric' }, d), 'weekday')).join('\x04'), DAYS.map(d => val(parts(t, { ...c, weekday: w }, d), 'weekday')).join('\x04')); }
  for (const w of ['short', 'long', 'narrow']) r.push([Date.UTC(-500, 5, 1), Date.UTC(100, 5, 1), Date.UTC(1870, 5, 1), Date.UTC(1915, 5, 1), Date.UTC(1930, 5, 1), Date.UTC(2000, 5, 1), SAMPLE].map(d => val(parts(t, { ...c, era: w, year: 'numeric' }, d), 'era')).join('\x04'));
  return r;
};
// G Q q L: an era narrow, narrow but not reported by resolvedOptions, short but not reported, long; c: the number of a year in its cycle
exports.pattern = (t, ps, names, wide, era, cyc) => {
  const list = names.map(x => x.split('\x04')), two = v => v.length === 2 && v[0] === '0'; let s = '';
  for (const p of ps) {
    const v = p.value; let f;
    switch (p.type) {
      case 'literal': s += v; continue;
      case 'year': f = cyc ? 'c' : v.length === 2 ? 'Y' : 'y'; break;
      case 'relatedYear': f = 'r'; break;
      case 'yearName': f = 'U'; break;
      case 'month': if (/^\d+(bis)?$/.test(v)) f = two(v) ? 'N' : 'n'; else { const o = wide === 'long' ? [2, 3, 0, 1, 4, 5] : wide === 'narrow' ? [4, 5, 0, 1, 2, 3] : [0, 1, 2, 3, 4, 5]; const i = o.find(i => list[i].includes(v)); f = i === undefined ? '?' : 'aAwWtT'[i]; } break;
      case 'day': f = two(v) ? 'D' : 'd'; break;
      case 'weekday': f = '?'; for (const i of wide === 'long' ? [8, 9, 6, 7] : [6, 7, 8, 9]) if (list[i][0] === v) { f = i > 7 ? 'E' : 'e'; break; } break;
      case 'era': { const w = i => list[i][list[i].length - 1] === v; f = era === undefined ? 'g' : w(12) ? era === 'narrow' ? 'G' : era === 'none' ? 'q' : 'g' : w(14) ? era === 'none' ? 'Q' : 'G' : w(13) ? 'L' : 'g'; break; }
      case 'hour': f = two(v) ? 'H' : 'h'; break;
      case 'minute': f = two(v) ? 'M' : 'm'; break;
      case 'second': f = two(v) ? 'S' : 's'; break;
      case 'dayPeriod': f = p.flex ? 'b' : 'p'; break;
      case 'timeZoneName': f = 'z'; break;
      default: f = '?';
    }
    s += '\x01' + f;
  }
  return s;
};
exports.dates = (t, cal, names) => {
  // [key, value] pairs: patterns for every combination of date fields, 54 to a text; then the date styles
  const c = cal === 'gregory' ? {} : { calendar: cal }, out = [], cyc = /chinese|dangi/.test(cal);
  // a Sunday whose month and day have one digit in this calendar
  let S = SAMPLE; if (cal !== 'gregory') while (!['month', 'day'].every(k => /^\d(bis)?$/.test(val(parts('en', { ...c, [k]: 'numeric' }, S), k)))) S += 7 * 864e5;
  const eraOf = (t, o, asked) => { const e = dtf(t, o).resolvedOptions().era; return asked ? e === 'narrow' ? 'narrow' : 'short' : e || (o.dateStyle ? 'style' : 'none'); };
  for (const e of [0, 1]) for (const w of [0, 1, 2]) {
    const l = [];
    for (const m of MO) for (const y of YE) for (const d of DA) {
      if (!w && !m && !y && !d) { l.push(e ? '\x01g' : ''); continue; }
      const o = { ...c, weekday: WD[w], year: y, month: m, day: d, era: e ? 'short' : undefined }; for (const k in o) if (o[k] === undefined) delete o[k];
      // the widths of month and weekday are looked for separately
      const T = e && t === 'de-CH' ? 'de' : t, ps = parts(T, o, S); l.push(   // node 26 crashes on de-CH with an era
        exports.pattern(t, ps.map(x => x), names, m === 'long' ? 'long' : m === 'narrow' ? 'narrow' : 'short', eraOf(T, o, e), cyc).replace(/\x01e/g, w === 2 ? '\x01E' : '\x01e'));
    }
    out.push([e + '' + w, l.join('|')]);
  }
  out.push(['s', ['full', 'long', 'medium', 'short'].map(s => exports.pattern(t, parts(t, { ...c, dateStyle: s }, S), names, s === 'full' || s === 'long' ? 'long' : 'short', 'style', cyc).replace(/\x01e/g, s === 'full' ? '\x01E' : '\x01e')).join('|')]);
  return out;
};
// Ranges of dates: for the largest unit that differs (year, month, day), the text before, the start, what is between, the end, the text after, separated by \x05.
const ENDS = [[Date.UTC(2021, 8, 5), Date.UTC(2022, 4, 8)], [Date.UTC(2021, 7, 1), Date.UTC(2021, 8, 5)], [Date.UTC(2021, 7, 1), Date.UTC(2021, 7, 8)]];
exports.ranges = (t, names) => {
  const out = [], one = (o, wide, e, k) => {
    const ps = dtf(t, o).formatRangeToParts(...ENDS[k]), src = ['shared', 'startRange', 'shared', 'endRange', 'shared'], g = [[], [], [], [], []]; let i = 0;
    for (const p of ps) { while (i < 5 && src[i] !== p.source) i++; if (i > 4) return '?'; g[i].push(p); }
    if (!g[1].length) return '';
    return g.map(x => exports.pattern(t, x, names, wide)).join('\x05').replace(/\x01[eE]/g, '\x01' + e);
  };
  for (const k of [0, 1, 2]) {
    for (const w of [0, 1, 2]) { const l = []; for (const m of MO) for (const y of YE) for (const d of DA) { if (!w && !m && !y && !d) { l.push(''); continue; } const o = { weekday: WD[w], year: y, month: m, day: d }; for (const q in o) if (o[q] === undefined) delete o[q]; l.push(one(o, m === 'long' ? 'long' : m === 'narrow' ? 'narrow' : 'short', w === 2 ? 'E' : 'e', k)); } out.push([k + '' + w, l.join('|')]); }
    out.push([k + 's', ['full', 'long', 'medium', 'short'].map(s => one({ dateStyle: s }, s === 'full' || s === 'long' ? 'long' : 'short', s === 'full' ? 'E' : 'e', k)).join('|')]);
  }
  if (out.some(x => /\?/.test(x[1]))) console.error('range', t, out.filter(x => /\?/.test(x[1])).map(x => x[0]).join(' '));
  return out;
};
const T5 = Date.UTC(2021, 8, 5, 5, 4, 7);
// The same for times: both clocks; hour, with minutes, with a zone too; other half of the day, other hour, other minute.
exports.timeRanges = (t, names) => {
  const out = [];
  const flexible = val(parts(t, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }, T5 + 36e5 * 8), 'dayPeriod') !== val(parts(t, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }, T5 + 36e5 * 15), 'dayPeriod');
  for (const hourCycle of ['h12', 'h23']) for (const o of [{ hour: 'numeric' }, { hour: 'numeric', minute: '2-digit' }, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }, { hour: 'numeric', timeZoneName: 'short' }]) for (const d of [108e5 * 4, 36e5, 18e4]) {
    if (d === 18e4 && !o.minute) { out.push(''); continue; }
    const ps = dtf(t, { hourCycle, ...o }).formatRangeToParts(T5, T5 + d), src = ['shared', 'startRange', 'shared', 'endRange', 'shared'], g = [[], [], [], [], []]; let i = 0;
    for (const p of ps) { while (i < 5 && src[i] !== p.source) i++; if (i > 4) break; g[i].push(flexible && p.type === 'dayPeriod' ? { ...p, flex: 1 } : p); }
    let r = i > 4 || !g[1].length ? '' : g.map(x => exports.pattern(t, x, names)).join('\x05'); if (r.includes('?')) { console.error('time range', t, r); r = ''; }
    out.push(r.includes('\x01H') ? r.replace(/\x01h/g, '\x01H') : r);
  }
  // the width of the hour in a range over several days: both clocks, without and with minutes
  for (const hourCycle of ['h12', 'h23']) for (const o of [{}, { minute: '2-digit' }]) out.push(val(dtf(t, { hourCycle, hour: 'numeric', ...o }).formatRangeToParts(T5, T5 + 864e5), 'hour').length > 1 ? '\x01H' : '\x01h');
  // what joins a date and a range of times: a date in digits, a date with a month's name
  for (const month of ['numeric', 'short']) { const q = dtf(t, { year: 'numeric', month, day: 'numeric', hour: 'numeric', minute: '2-digit' }).formatRangeToParts(T5, T5 + 36e5), i = q.findIndex(x => x.source === 'startRange' || /hour|dayPeriod/.test(x.type)); const e = parts(t, { year: 'numeric', month, day: 'numeric' }, T5).at(-1), g = i > 0 && q[i - 1].type === 'literal' ? q[i - 1].value : ' '; out.push(e.type === 'literal' && g.startsWith(e.value) ? g.slice(e.value.length) : g); }
  return out.join('|');
};
exports.times = (t, names, cal) => {
  const t0 = t; if (cal) t = new Intl.Locale(t, { calendar: cal }).toString();
  // for the 12-hour and the 24-hour clock: hour in one and two digits, alone, with minutes, with seconds; the same with a flexible day period
  const out = [], period = (o, h) => val(parts(t, o, Date.UTC(2021, 8, 5, h, 4, 7)), 'dayPeriod');
  // some locales use the flexible day periods (in the evening) of their own accord
  const p = (o, d) => { const flex = o.dayPeriod || period(o, 13) !== period(o, 20); return exports.pattern(t, parts(t, o, d || T5).map(x => flex && x.type === 'dayPeriod' ? { ...x, flex: 1 } : x), names, 'short'); };
  for (const hc of ['h12', 'h23']) for (const b of [undefined, 'short']) for (const hour of ['numeric', '2-digit']) for (const r of [{}, { minute: '2-digit' }, { minute: '2-digit', second: '2-digit' }]) { const o = { hourCycle: hc, hour, ...r }; if (b) o.dayPeriod = b; out.push(p(o)); }
  out.push(p({ minute: '2-digit', second: '2-digit' }), p({ minute: 'numeric' }), p({ second: 'numeric' }));
  // where the zone goes, for a time and for a date; then what joins a date and a time, by the form of the month and by style
  const swap = (w, a, b) => { const g = x => x && x.replace(/\x01h/g, '\x01H'); w = g(w); a = g(a); b = g(b); if (/^\x01[eE]\.?$/.test(a)) a = w.match(/\x01[eE]\.?/)[0]; const i = w.indexOf(a); if (i < 0) return '?'; w = w.slice(0, i) + '\x02' + w.slice(i + a.length); if (!b) return w; const j = w.indexOf(b); return j < 0 ? '?' : w.slice(0, j) + '\x03' + w.slice(j + b.length); };
  const hm = { hour: 'numeric', minute: '2-digit' }, dm = { year: 'numeric', month: 'numeric', day: 'numeric' };
  out.push(swap(p({ ...hm, timeZoneName: 'short' }), p(hm)), swap(p({ ...dm, timeZoneName: 'short' }), p(dm)));
  for (const o of [{ year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }, { year: 'numeric', month: 'long', day: 'numeric' }, { year: 'numeric', month: 'short', day: 'numeric' }, dm, { weekday: 'short' }]) out.push(swap(p({ ...o, ...hm }), p(o), p(hm)));
  for (const d of ['full', 'long', 'medium', 'short']) out.push(swap(p({ dateStyle: d, timeStyle: 'short' }), p({ dateStyle: d }), p({ timeStyle: 'short' })));
  // time styles for both clocks
  for (const hc of ['h12', 'h23']) for (const s of ['full', 'long', 'medium', 'short']) out.push(p({ timeStyle: s, hourCycle: hc }));
  // the width of the hour depends on how minutes and seconds were asked for, and on the zone: hour in one digit, for both clocks
  const n = 'numeric', w = '2-digit';
  for (const hc of ['h12', 'h23']) {
    const forms = [{ minute: n }, { minute: n, second: n }, { minute: n, second: w }, { minute: w, second: n }, { minute: w, second: w }, { minute: w }, {}];
    for (const hour of [n, w]) {
      for (const r of forms.slice(0, 4)) out.push(p({ hourCycle: hc, hour, ...r }));
      for (const timeZoneName of ['short', 'shortOffset', 'shortGeneric']) for (const r of forms) out.push(p({ hourCycle: hc, hour, ...r, timeZoneName }));
    }
  }
  if (out.some(x => x.includes('?'))) console.error('time pattern', t, out.map((x, i) => x.includes('?') ? i + x : '').join(' '));
  return out.map(x => x.replace(/\u202f/g, '\u202f')).join('|');
};
exports.periods = t => {
  // am, pm; then for three widths the period of every half past an hour, and the word for noon
  const o = [5, 15].map(h => val(parts(t, { hour: 'numeric', hourCycle: 'h12' }, Date.UTC(2021, 8, 5, h)), 'dayPeriod')), r = [o.join('\x04')];
  for (const w of ['short', 'long', 'narrow']) { const l = []; for (let h = 0; h < 24; h++) l.push(val(parts(t, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12', dayPeriod: w }, Date.UTC(2021, 8, 5, h, 30)), 'dayPeriod')); l.push(val(parts(t, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12', dayPeriod: w }, Date.UTC(2021, 8, 5, 12, 0)), 'dayPeriod')); r.push(l.map((x, i) => i && x === l[i - 1] ? '' : x).join('\x04')); }
  return r.join('|');
};
exports.zones = t => {
  // the names of UTC, the text for "GMT", what separates the ends of a range, and the locale's own hour cycle
  const z = (tz, n) => val(new Intl.DateTimeFormat(t, { timeZone: tz, timeZoneName: n }).formatToParts(SAMPLE), 'timeZoneName');
  const sep = new Intl.DateTimeFormat(t, { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' }).formatRangeToParts(SAMPLE, SAMPLE + 864e5 * 900).filter(x => x.source === 'shared').map(x => x.value).join('');
  const g = z('Asia/Dubai', 'shortOffset').match(/^(.*?)([+\u2212\-\u200e]+)4(.*)$/) || ['', 'GMT', '+', ''];
  // the separators of ranges within a month and within a day
  const mid = (o, d) => { const q = new Intl.DateTimeFormat(t, { timeZone: 'UTC', ...o }).formatRangeToParts(SAMPLE, SAMPLE + d), i = q.findIndex(x => x.source === 'endRange'); return i > 0 && q[i - 1].type === 'literal' ? q[i - 1].value.replace(/^\./, '') : sep; };
  // sign and end of offsets: plus and minus in the short form, then in the long form
  const off = ['shortOffset', 'longOffset'].flatMap(n => ['Asia/Dubai', 'Asia/Dubai', 'America/Bogota', 'America/Bogota'].map((tz, i) => (z(tz, n).match(/^.*?([+\u2212\-\u200e]+)0?[45](?::00)?(.*)$/) || ['', i < 2 ? '+' : '-', ''])[1 + i % 2]));
  return [z('UTC', 'short'), z('UTC', 'long'), g[1], g[3], sep, mid({ year: 'numeric', month: 'long', day: 'numeric' }, 864e5 * 3), mid({ hour: 'numeric', minute: '2-digit' }, 36e5), ...off].join('|');
};
// Zones that share all their names form a group, named after its first zone. A text that is only an offset is left out.
const zval = (t, z, n, d) => { const v = val(new Intl.DateTimeFormat(t, { timeZone: z, timeZoneName: n }).formatToParts(d), 'timeZoneName'); return /GMT[+\u2212-]|[+\u2212-]\u200e?\d|\d:\d/.test(v) ? '' : v; };
const JAN = Date.UTC(2024, 0, 5), JUL = Date.UTC(2024, 6, 5), znames = (t, z) => ['short', 'long'].flatMap(n => [zval(t, z, n, JAN), zval(t, z, n, JUL)]);
let zgroups; const groupsOf = () => { if (!zgroups) { const m = new Map(); for (const z of Intl.supportedValuesOf('timeZone')) if (z !== 'UTC') { const k = ['en', 'de', 'fr', 'ja', 'zh', 'es', 'pt', 'ko', 'ar', 'ru'].map(l => znames(l, z).join('|')).join('/'); if (/[^|/]/.test(k)) m.set(k, [...m.get(k) || [], z]); } zgroups = [...m.values()]; } return zgroups; };
// [zone, first zone of its group] for the other zones, under the names of the time zone database too
exports.zoneGroups = () => { const main = new Map(), known = new Set(Intl.supportedValuesOf('timeZone')), r = []; for (const [, to, from] of fs.readFileSync('/usr/share/zoneinfo/tzdata.zi', 'utf8').matchAll(/^L (\S+) (\S+)$/gm)) if (known.has(from) && !known.has(to)) main.set(from, to); for (const g of groupsOf()) for (const z of g) { if (z !== g[0]) r.push([z, g[0]]); if (main.has(z)) r.push([main.get(z), g[0]]); } return r; };
exports.zoneNames = t => groupsOf().map(g => [g[0], [...znames(t, g[0]), ...['shortGeneric', 'longGeneric'].map(n => { const v = new Set(g.slice(0, 12).map(z => zval(t, z, n, JAN))); return v.size === 1 ? [...v][0] : ''; })].join('|')]);
// regional variants worth their own data; every other region takes the closest of them
exports.REGIONS = 'en-GB en-AU en-CA en-IN en-ZA en-001 en-150 de-AT de-CH fr-CA fr-CH fr-BE es-MX es-US es-419 es-AR it-CH pt-PT nl-BE zh-Hant zh-Hant-HK ar-EG ar-SA sr-Latn'.split(' ');
exports.sample = t => [{}, { dateStyle: 'full', timeStyle: 'short' }, { dateStyle: 'medium' }, { month: 'long', day: 'numeric' }, { weekday: 'short', month: 'short', day: 'numeric' }, { hour: 'numeric', minute: '2-digit' }, { hour: 'numeric' }].map(o => new Intl.DateTimeFormat(t, { timeZone: 'UTC', calendar: 'gregory', numberingSystem: 'latn', ...o }).format(SAMPLE)).join('/');
const ALLCALS = ['buddhist', 'chinese', 'coptic', 'dangi', 'ethioaa', 'ethiopic', 'hebrew', 'indian', 'islamic', 'iso8601', 'japanese', 'persian', 'roc'];
exports.CALS = Object.fromEntries('en de fr es it pt nl sv pl ru tr sl ja ko zh ar fa hi he th sr gv'.split(' ').map(l => [l, ALLCALS]));
