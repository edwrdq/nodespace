// Random calls of every built-in function, with random receivers and arguments. Prints what comes back and what became of the receiver.
// The same file runs in node and in the engine (see fuzz_api.py); COUNT and SEED are put in front,
// and globalThis.KIND = 'Temporal' or 'Intl' for those two.
let st = SEED; const R = () => { st = st + 0x6D2B79F5 | 0; let t = Math.imul(st ^ st >>> 15, 1 | st); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rnd = n => Math.floor(R() * n), pick = a => a[rnd(a.length)];
const NAMES = ['Object', 'Function', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'BigInt', 'Date', 'RegExp', 'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'Error', 'AggregateError', 'TypeError', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView',
  'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array', 'Promise', 'Proxy', 'Reflect', 'JSON', 'Atomics', 'Iterator', 'Math'];
const SKIP = /^(Math\.(random|sin|cos|tan|a?sinh?|a?cosh?|a?tanh?|atan2|exp|expm1|log\w*|cbrt|hypot|pow)|Date\.now|Date|Atomics\.(wait|waitAsync|pause)|Error\.(captureStackTrace|stackTraceLimit|prepareStackTrace)|Promise.*|.*toLocale\w*|.*\.localeCompare|Function\.prototype\.(caller|arguments)|Function|Array\.fromAsync|.*\.stack|.*\.constructor)$/;
const KIND = globalThis.KIND;
const fns = [], str = k => typeof k === 'symbol' ? `[${k.description}]` : '.' + k;
const add = (name, o) => {
  for (const k of Reflect.ownKeys(o)) {
    const d = Reflect.getOwnPropertyDescriptor(o, k), n = name + str(k); if (SKIP.test(n)) continue;
    if (d.get) fns.push([n + ' (get)', d.get, o]); if (d.set) fns.push([n + ' (set)', d.set, o]);
    if (typeof d.value === 'function') fns.push([n, d.value, o]);
  }
};
if (KIND) for (const k of Reflect.ownKeys(globalThis[KIND])) { const c = globalThis[KIND][k]; if (typeof c !== 'function' && typeof c !== 'object') continue; const n = KIND + str(k); if (typeof c === 'function') { fns.push(c.prototype ? ['new ' + n, (...a) => new c(...a), undefined] : [n, c, globalThis[KIND]]); if (c.prototype) fns.push([n, c, undefined]); } if (k !== 'Now') { add(n, c); if (c.prototype) add(n + '.prototype', c.prototype); } }
else for (const n of NAMES) { const c = globalThis[n]; if (typeof c === 'function' && !SKIP.test(n)) { fns.push([n, c, undefined]); fns.push(['new ' + n, (...a) => new c(...a), undefined]); } add(n, c); if (c.prototype) add(n + '.prototype', c.prototype); }
if (!KIND) { add('TypedArray', Object.getPrototypeOf(Int8Array)); add('TypedArray.prototype', Object.getPrototypeOf(Int8Array.prototype));
for (const [n, i] of [['ArrayIterator', [][Symbol.iterator]()], ['MapIterator', new Map().entries()], ['SetIterator', new Set().values()], ['StringIterator', ''[Symbol.iterator]()], ['RegExpStringIterator', ''.matchAll(/a/g)], ['Generator', Object.getPrototypeOf((function* () { })())], ['IteratorHelper', [].values().map(x => x)]]) add(n, Object.getPrototypeOf(i));
for (const n of ['parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'encodeURI', 'decodeURIComponent', 'decodeURI', 'escape', 'unescape']) fns.push([n, globalThis[n], undefined]); }
else for (const n of ['Date.prototype', 'Number.prototype', 'BigInt.prototype', 'String.prototype', 'Array.prototype']) for (const k of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'localeCompare', 'toLocaleUpperCase', 'toLocaleLowerCase', 'toTemporalInstant']) if (globalThis[n.slice(0, -10)].prototype[k] && k !== 'toString') fns.push([n + '.' + k, globalThis[n.slice(0, -10)].prototype[k], undefined]);
fns.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

if (globalThis.ONLY) { console.log(fns.map(f => f[0]).join('\n')); COUNT = 0; }
if (globalThis.LIST) { const have = new Map(fns.map(f => [f[0], f])); fns.length = 0; for (const n of LIST) if (have.has(n)) fns.push(have.get(n)); }

// values: [text, maker]
const N = ['0', '-0', '1', '-1', '2', '3', '5', '10', '0.5', '-1.5', '1e21', '1e-7', '123.456', 'NaN', 'Infinity', '-Infinity', '255', '256', '65536', '4294967295', '4294967296', '2147483648', '-2147483649', '9007199254740991', '1.7976931348623157e308', '5e-324', '16', '36', '100', '1e3'];
const T = ["''", "'a'", "'abc'", "'aXbXc'", "'  x '", "'12'", "'0x1f'", "'1e3'", "'-5'", "'\\u{1F600}b'", "'\\ud800'", "'\\xdf\\u0130'", "'length'", "'0'", "'a,b,,c'", "'$1$&$<n>'", "'%41%zz'", "'%E4%BD%A0'", "'g'", "'2020-01-02T03:04:05Z'", "'2021-02-30'", "'Feb 3 2001 4:05 PM'", "'[1,{\"a\":2}]'", "'{\"b\":[1,2,{}],\"a\":null}'", "'default'", "'NFD'", "'\\xe9\\u1e9b\\u0323'"];
const F = ['x => x', '(a, b) => a - b', '(a, b) => a > b', 'function () { return this === globalThis ? "global" : this }', '() => undefined', 'x => [x, x]', '(a, x) => a + x', 'x => { throw new RangeError("cb " + typeof x) }', '(k, v) => v', '(...a) => a.length', 'class A { constructor(x) { this.x = x } }', 'function f(a, b = 1) { }', 'function* () { yield 1; yield 2 }', 'x => x == 2'];
const O = ['null', 'undefined', 'true', 'false', '5n', '-7n', '2n ** 70n', 'Symbol.iterator', 'Symbol("s")', '{}', '{ a: 1, b: "x" }', '{ length: 3, 0: "p", 2: "q" }', '{ valueOf() { return 7 } }', '{ toString() { return "ts" } }', '{ valueOf() { return {} }, toString() { return {} } }', '{ [Symbol.toPrimitive](h) { return h === "number" ? 4 : h } }', '{ get a() { return 9 }, set a(v) { this.z = v } }',
  '{ value: 3, writable: true }', '{ get: () => 1, configurable: true }', '{ enumerable: true, value: undefined }', '{ get: 5 }', '{ next() { return { done: this.n > 2, value: this.n++ } }, n: 0, return() { this.r = 1; return {} } }', '{ [Symbol.iterator]() { let i = 0; return { next: () => ({ done: i > 3, value: i++ }) } } }', '{ __proto__: null, k: 1 }', 'Object.freeze([1, 2])', 'Object.freeze({ f: 1 })',
  '{ maxByteLength: 16 }', '{ alphabet: "base64url", omitPadding: true }', '{ lastChunkHandling: "strict" }', '{ cause: 0 }', '{ ignoreCase: 1 }', '{ size: 2, has: x => x == 1, keys: () => [1, 9].values() }', 'JSON.rawJSON("1e3")', 'new Boolean(false)', 'new Number(-0)', 'new String("so")', 'Object(3n)', 'Object(Symbol.for("os"))'];
const A = ['[]', '[1, 2, 3]', '[3, 1, , 2]', '["b", "a", undefined, null]', '[[1, "a"], [2, "b"]]', '[1, [2, [3, [4]]]]', '[NaN, -0, 0]', 'Array(3)', 'Object.assign([1, 2], { x: 1 })', '[1n, 2n]', '[..."hello"]', '(function () { return arguments })(1, 2, 3)', 'Array.from({ length: 12 }, (_, i) => i * 7 % 5)', 'new Proxy([1, 2, 3], {})'];
const D = ['new Date(0)', 'new Date(1e12)', 'new Date(NaN)', 'new Date(2020, 1, 29, 12, 30, 15, 500)', 'new Date(-1)', 'new Date(8.64e15)', 'new Date("2024-12-31T23:59:59.999Z")'];
const X = ['/a/', '/(a)(?<n>b)?/g', '/\\d+/y', '/x*/g', '/[^\\w]/giu', '/^.$/ms', '/(?:)/dg', '/\\p{L}/v', '/b/i'];
const C = ['new Map([[1, "a"], ["k", {}]])', 'new Map()', 'new Set([1, 2, 3])', 'new Set(["a", NaN, -0])', 'new WeakMap()', 'new WeakSet()', 'new WeakRef({})', 'new Map([[NaN, 1]]).entries()', 'new Set([1, 2]).values()', '[1, 2, 3].values()', '[5, 6].entries()', '"ab"[Symbol.iterator]()', '"aXbX".matchAll(/X/g)', '(function* () { try { yield 1; yield 2 } finally { yield "f" } })()', '[1, 2, 3, 4].values().filter(x => x % 2)', 'Iterator.from({ next: () => ({ done: true, value: 1 }) })', '[1, 2].values().flatMap(x => [x, x])'];
const B = ['new ArrayBuffer(8)', 'new ArrayBuffer(4, { maxByteLength: 12 })', 'new SharedArrayBuffer(8)', 'new DataView(new ArrayBuffer(8), 1)', 'new DataView(Uint8Array.of(1, 2, 3, 250, 5, 6, 240, 63).buffer)', 'new Int8Array([1, -2, 300])', 'new Uint8Array([1, 2, 3, 4, 5])', 'new Uint8ClampedArray([1.5, -1, 999])', 'new Int16Array(3)', 'new Uint16Array([1, 65535])', 'new Int32Array([5, -6, 7])', 'new Uint32Array(2)', 'new Float16Array([1.1, 1e9])', 'new Float32Array([1.1, NaN, -0])', 'new Float64Array([1.1, 2.5, -3])', 'new BigInt64Array([1n, -2n])', 'new BigUint64Array([1n, -2n])', 'new Uint8Array(new ArrayBuffer(8, { maxByteLength: 16 }), 2)'];
const E = ['new Error("m")', 'new TypeError("t", { cause: 1 })', 'new AggregateError([1], "ag")'];
const Q = s => s.split('|').map(x => `'${x}'`), P = c => a => a.map(x => `Temporal.${c}.from('${x}')`);
const TD = P('PlainDate')(['2020-02-29', '1999-12-31', '-000001-03-01', '2024-07-15[u-ca=japanese]', '2023-09-16[u-ca=hebrew]', '2024-02-10[u-ca=chinese]', '-271821-04-19', '+275760-09-13']);
const TT = P('PlainTime')(['00:00', '12:34:56.789', '23:59:59.999999999', '05:06:07.000000001']);
const TDT = P('PlainDateTime')(['2020-02-29T12:30', '1969-12-31T23:59:59.5', '2024-07-15T08:00[u-ca=gregory]', '2021-01-31T00:00:00.123456789']);
const TI = P('Instant')(['1970-01-01T00:00Z', '2024-03-10T07:30:15.123456789Z', '1883-11-18T17:00Z', '+275760-09-13T00:00Z']);
const TZ = P('ZonedDateTime')(['2024-03-10T01:30[America/New_York]', '2020-02-29T12:00+01:00[Europe/Paris]', '1970-01-01T00:00[UTC]', '2024-11-03T01:30-05:00[America/New_York]', '2024-07-15T08:00[+05:30]']);
const TU = P('Duration')(['P1Y2M3W4DT5H6M7.008009001S', 'PT0S', '-P1M', 'PT36H', 'P40D', '-PT90M', 'P1W', 'PT0.5S']);
const TM = P('PlainMonthDay')(['02-29', '12-25']), TY = P('PlainYearMonth')(['2020-02', '1999-12', '-271821-04']);
const TS = Q('2020-02-29|2020-02-30|12:34|P1D|P1Y2M|-PT5M|2020-01-01T00:00Z|2020-01-01T00:00+01:00[Europe/Paris]|2020-13-01|02-29|2020-02|UTC|America/New_York|+05:30|Nowhere/City|day|hours|year|nanosecond|weeks|month|iso8601|gregory|hebrew|next|previous|M02|2020-01-01[u-ca=buddhist]||x|2016-12-31T23:59:60|T10|20200101|-000000-01-01');
const TO = ['{ year: 2021, month: 5, day: 31 }', '{ year: 2021, monthCode: "M02", day: 30 }', '{ month: 13 }', '{ day: 1 }', '{ hour: 25 }', '{ hour: 12, minute: 61 }', '{ years: 1, months: -1 }', '{ months: 1, days: 31 }', '{ hours: 24 }', '{ days: 1.5 }', '{ day: 0 }', '{ era: "ce", eraYear: 5, month: 1, day: 1, calendar: "gregory" }', '{ year: 2020 }', '{ timeZone: "Asia/Tokyo" }', '{ year: 2020, month: 2, day: 9, timeZone: "UTC" }', '{ plainTime: "10:00", timeZone: "UTC" }', '{ year: 2020, calendar: "iso8601" }', '{ month: 2, monthCode: "M03", day: 1 }',
  '{ overflow: "reject" }', '{ overflow: "constrain" }', '{ overflow: "bad" }', '{ largestUnit: "month" }', '{ largestUnit: "hours" }', '{ largestUnit: "year", smallestUnit: "day" }', '{ smallestUnit: "minute", roundingIncrement: 15 }', '{ smallestUnit: "hour", roundingMode: "ceil" }', '{ smallestUnit: "week" }', '{ smallestUnit: "second", roundingIncrement: 7 }', '{ smallestUnit: "day", roundingMode: "halfEven", relativeTo: "2020-01-01" }', '{ relativeTo: "2020-02-29" }', '{ unit: "hours" }', '{ unit: "days", relativeTo: "2024-01-01" }', '{ unit: "month", relativeTo: "2024-01-31" }', '{ fractionalSecondDigits: 3 }', '{ fractionalSecondDigits: 10 }', '{ calendarName: "always" }', '{ calendarName: "critical" }', '{ timeZoneName: "never", offset: "never" }', '{ disambiguation: "reject" }', '{ disambiguation: "later" }', '{ offset: "prefer" }', '{ largestUnit: "bad" }', '{ smallestUnit: "year", largestUnit: "day" }', '{ direction: "next" }'];
const TALL = [TD, TT, TDT, TI, TZ, TU, TM, TY];
const IL = Q('en|de|fr|es|ja|ar|hi|zh|pt-BR|en-GB|en-US|ru|ko|it|tr|sv|pl|th-TH-u-nu-thai|de-DE-u-co-phonebk|en-u-ca-buddhist|xx-invalid-toolong|i|en_US|zh-Hant-TW||root|en-u-hc-h23|EN-latn-us|sr-Cyrl|x-priv').concat('["de", "en"]', '[]', '["x"]', 'undefined', 'undefined', 'undefined', 'null', '{}', '[5]', 'new Intl.Locale("fr-CA")');
const IS = Q('a|b|A|\\xe9|z\\xe9bra|USD|EUR|US|Latn|gregory|day|days|month|quarter|currency|calendar|unit|region|language|script|dateTimeField|timeZone|collation|numberingSystem|hello world. Bye!|12345.678|1e400|-0|\\u{1F600} ok');
const IO = ['{ style: "currency", currency: "EUR" }', '{ style: "currency" }', '{ style: "percent" }', '{ style: "unit", unit: "meter" }', '{ style: "unit", unit: "parsec" }', '{ notation: "compact" }', '{ notation: "scientific" }', '{ minimumFractionDigits: 3 }', '{ maximumFractionDigits: 0 }', '{ maximumFractionDigits: 101 }', '{ minimumFractionDigits: 5, maximumFractionDigits: 2 }', '{ maximumSignificantDigits: 3 }', '{ minimumIntegerDigits: 4 }', '{ useGrouping: false }', '{ useGrouping: "min2" }', '{ signDisplay: "always" }', '{ roundingIncrement: 5, maximumFractionDigits: 2, minimumFractionDigits: 2 }', '{ roundingIncrement: 3 }', '{ roundingMode: "floor" }', '{ currency: "us" }', '{ numeric: "auto" }', '{ numeric: true }', '{ type: "ordinal" }', '{ type: "disjunction" }', '{ type: "region" }', '{ type: "currency", fallback: "none" }', '{ type: "language" }', '{ type: "unit", style: "narrow" }', '{ type: "bad" }', '{ granularity: "word" }', '{ granularity: "sentence" }', '{ granularity: "x" }', '{ sensitivity: "base" }', '{ usage: "search" }', '{ caseFirst: "upper" }', '{ ignorePunctuation: true }',
  '{ dateStyle: "full" }', '{ timeStyle: "short" }', '{ dateStyle: "short", timeStyle: "long" }', '{ dateStyle: "full", month: "long" }', '{ year: "numeric", month: "long" }', '{ weekday: "long" }', '{ hour: "numeric", hour12: true }', '{ timeZone: "America/New_York", timeZoneName: "short" }', '{ timeZone: "Bad/Zone" }', '{ era: "short" }', '{ fractionalSecondDigits: 2 }', '{ fractionalSecondDigits: 4 }', '{ month: "bad" }', '{ calendar: "hebrew" }', '{ calendar: "!" }', '{ numberingSystem: "arab" }', '{ hours: 1, minutes: 30 }', '{ years: 1, days: -1 }', '{ days: 2, seconds: 5.5 }', '{ hours: 5, minutes: 3, seconds: 9 }', '{ style: "digital" }', '{ style: "long" }', '{ style: "narrow" }', '{ style: "short" }', '{ localeMatcher: "bad" }', '{ language: "es" }', '{ region: "419" }', '{ script: "Bad!" }', '{ hourCycle: "h23", numberingSystem: "latn" }', '["a", "b", "c"]', '["one"]', '["x", "y"]', '["a", 5]'];
const IC = ['Collator', 'DateTimeFormat', 'DisplayNames', 'DurationFormat', 'ListFormat', 'Locale', 'NumberFormat', 'PluralRules', 'RelativeTimeFormat', 'Segmenter'], IR = {};
const iopt = { DisplayNames: ['{ type: "region" }', '{ type: "language" }', '{ type: "currency" }', '{ type: "script" }', '{ type: "calendar" }', '{ type: "dateTimeField" }'], Segmenter: ['undefined', '{ granularity: "word" }'], NumberFormat: IO.slice(0, 4).filter(x => x !== '{ style: "currency" }').concat('{ notation: "compact" }', '{ maximumSignificantDigits: 3 }'), DateTimeFormat: ['undefined', '{ dateStyle: "full" }', '{ timeStyle: "short" }', '{ year: "numeric", month: "long" }', '{ timeZone: "Asia/Tokyo", hour: "numeric" }'], ListFormat: ['undefined', '{ type: "disjunction" }'], RelativeTimeFormat: ['undefined', '{ numeric: "auto" }'], PluralRules: ['undefined', '{ type: "ordinal" }'], DurationFormat: ['undefined', '{ style: "digital" }', '{ style: "long" }'], Collator: ['undefined', '{ numeric: true }', '{ sensitivity: "base" }'], Locale: ['undefined', '{ region: "CH" }'] };
for (const c of IC) IR[c] = ['en', 'de', 'fr', 'ja', 'ar', 'es'].flatMap(l => iopt[c].map(o => `new Intl.${c}('${l}', ${o})`));
const TR = { PlainDate: TD, PlainTime: TT, PlainDateTime: TDT, Instant: TI, ZonedDateTime: TZ, Duration: TU, PlainMonthDay: TM, PlainYearMonth: TY };
const kreceiver = n => { const m = /^\w+\.(\w+)/.exec(n), g = /^Date/.test(n) ? D : /^Num/.test(n) ? N : /^Str/.test(n) ? IS : /^Arr/.test(n) ? A : /^Big/.test(n) ? ['5n', '-1234567n'] : KIND === 'Intl' ? IR[m[1]] : TR[m[1]]; return g && rnd(12) ? pick(g) : pick(pick([N, T, O, D, ...TALL, ...Object.values(IR)])); };
const small = N.slice(0, 13).concat('7', '12', '1970', '2020', '31');
const karg = (n, i) => KIND === 'Intl' ? (/^new|^Intl.\w+$|toLocale|localeCompare|supportedLocales/.test(n) ? (i === (/localeC/.test(n) ? 1 : 0) ? pick(IL) : rnd(6) ? pick(IO) : pick(pick([IS, N, O]))) : pick(pick([N, IS, IO, D, IS, rnd(3) ? N : O, IL, pick(TALL)])))
  : /^new|^Temporal.\w+$|from\w/.test(n) && rnd(4) ? pick(/Instant|Epoch/.test(n) ? ['5n', '-7n', '2n ** 70n', '10n ** 18n', ...small] : small) : rnd(8) ? pick(pick([TS, TO, TO, TO, small, TR[/^(?:new )?\w+\.(\w+)/.exec(n)[1]] || TU, TU, pick(TALL)])) : pick(pick([N, T, O, D]));
const ANY = [N, T, F, O, A, D, X, C, B, E], cache = new Map();
const make = t => { let f = cache.get(t); if (!f) cache.set(t, f = (0, eval)(`() => (${t[0] === '{' ? '(' + t + ')' : t})`)); return f(); };
const LIKELY = { Array: [A], String: [T], Number: [N], Boolean: [O], BigInt: [O], Date: [D], RegExp: [X], Map: [C], Set: [C], WeakMap: [C], WeakSet: [C], WeakRef: [C], ArrayBuffer: [B], SharedArrayBuffer: [B], DataView: [B], TypedArray: [B], Error: [E], Function: [F], Object: [O, A], Symbol: [O], Iterator: [C], Generator: [C] };
const receiver = n => { const b = /^(\w+)\.prototype|^(\w+)(Iterator|Helper|Generator)/.exec(n), g = b && (b[1] ? LIKELY[b[1]] : [C]); return rnd(8) && g ? pick(pick(g)) : pick(pick(ANY)); };
const ARGS = { String: [T, X, N], Array: [F, N, A], TypedArray: [N, F, A, B], Date: [N, T], DataView: [N], Map: [N, T, F], Set: [C, N], RegExp: [T], Object: [O, A, T], Reflect: [O, T, F, A], Atomics: [B, N], JSON: [T, O, A], Iterator: [F, N, C], Number: [N], Math: [N], ArrayBuffer: [N], Uint8Array: [T, A, N, O] };
const arg = n => { const g = ARGS[/^(new )?(\w+)/.exec(n)[2]]; return rnd(4) && g ? pick(pick(g)) : rnd(3) ? pick(pick([N, T, F, O])) : pick(pick(ANY)); };

const seen = new Set(), num = x => Object.is(x, -0) ? '-0' : String(x);
function show(v, d = 0) {
  switch (typeof v) {
    case 'string': return JSON.stringify(v.length > 300 ? v.slice(0, 300) + '~' + v.length : v); case 'number': return num(v); case 'bigint': return v + 'n'; case 'symbol': case 'undefined': case 'boolean': return String(v);
    case 'function': return `fn ${typeof v.name === 'string' ? v.name : '?'}/${typeof v.length === 'number' ? v.length : '?'}` + (Object.keys(v).length ? props(v, d) : '');
  }
  if (v === null) return 'null'; if (v === globalThis) return '<global>';
  if (seen.has(v)) return '<seen>'; if (d > 4) return '<deep>'; seen.add(v);
  const tag = Object.prototype.toString.call(v).slice(8, -1); let s = tag;
  if (/^Temporal\./.test(tag)) try { return `${tag} ${v.toString()}`; } catch (e) { return `${tag} !${e.message}`; }
  if (/^Intl\./.test(tag) && v.resolvedOptions) try { s += ' ' + JSON.stringify(v.resolvedOptions()); } catch (e) { s += ` !${e.message}`; }
  if (tag === 'Intl.Locale') try { return s + ' ' + v; } catch (e) { return s + ' !' + e.message; }
  try {
    if (v instanceof Error) return `${v.name}: ${v.message}` + (Object.hasOwn(v, 'cause') ? ' cause ' + show(v.cause, d + 1) : '') + (Object.hasOwn(v, 'errors') ? ' errors ' + show(v.errors, d + 1) : '');
    if (ArrayBuffer.isView(v)) { if (v instanceof DataView) return `DataView ${v.byteOffset}+${v.byteLength} ` + show(v.buffer, d + 1); return `${tag}(${v.byteOffset}+${v.length})[${Array.prototype.slice.call(v, 0, 40).map(x => show(x)).join(' ')}]`; }
    if (v instanceof ArrayBuffer) return `ArrayBuffer(${v.byteLength}${v.resizable ? '/' + v.maxByteLength : ''}${v.detached ? ' detached' : ''})[${v.detached ? '' : new Uint8Array(v).slice(0, 40)}]`;
    if (v instanceof SharedArrayBuffer) return `SharedArrayBuffer(${v.byteLength}${v.growable ? '/' + v.maxByteLength : ''})[${new Uint8Array(v).slice(0, 40)}]`;
    if (v instanceof Date && tag === 'Date') return 'Date ' + num(Date.prototype.getTime.call(v));
    if (v instanceof RegExp && tag === 'RegExp') return `${v} at ${show(v.lastIndex, d + 1)}`;
    if (v instanceof Map && tag === 'Map') s = 'Map{' + [...Map.prototype.entries.call(v)].slice(0, 20).map(([k, x]) => show(k, d + 1) + '=>' + show(x, d + 1)).join(', ') + '}';
    else if (v instanceof Set && tag === 'Set') s = 'Set{' + [...Set.prototype.values.call(v)].slice(0, 20).map(x => show(x, d + 1)).join(', ') + '}';
    else if (/Iterator|Helper|Generator/.test(tag) && typeof v.next === 'function' && !Object.hasOwn(v, 'next')) { const r = []; for (let i = 0; i < 6; i++) { const q = v.next(); r.push(show(q, d + 1)); if (q.done) break; } s = `${tag}<${r.join(' ')}>`; }
    else if (v instanceof Boolean || v instanceof Number || v instanceof String || v instanceof BigInt || v instanceof Symbol) { let p; try { p = v.valueOf(); } catch { p = '?'; } if (typeof p !== 'object') s = `${tag}(${show(p)})`; }
    const pr = Object.getPrototypeOf(v); if (pr === null) s += ' noproto';
  } catch (e) { s += ` !${e && e.name}: ${e && e.message}`; }
  return s + props(v, d);
}
function props(v, d) {
  let ks; try { ks = Reflect.ownKeys(v); } catch (e) { return ` !keys ${e.message}`; }
  if (typeof v === 'function') ks = ks.filter(k => !/^(length|name|prototype|arguments|caller)$/.test(String(k)));
  const r = []; for (const k of ks.slice(0, 40)) { const q = Reflect.getOwnPropertyDescriptor(v, k); if (!q || k === 'stack') continue; const f = (q.writable === false ? 'w' : '') + (q.enumerable ? '' : 'e') + (q.configurable ? '' : 'c'); r.push(`${str(k).replace(/^\./, '')}${f && '|' + f}:${q.get || q.set ? (q.get ? 'get' : '') + (q.set ? 'set' : '') : show(q.value, d + 1)}`); }
  return `{${r.join(', ')}}` + (Object.isExtensible(v) ? '' : Array.isArray(v) && Object.getOwnPropertyDescriptor(v, 'length')?.writable ? 'X' : Object.isFrozen(v) ? 'F' : 'X');
}
for (let i = 0; i < COUNT; i++) {
  const [n, f, holder] = pick(fns), isProto = /prototype|Iterator[.[]|Helper|Generator/.test(n), rt = isProto ? KIND ? kreceiver(n) : receiver(n) : null, as = Array.from({ length: rnd(4) + (rnd(3) ? 1 : 0) + (KIND && rnd(3) === 0 && /^new/.test(n) ? 5 : 0) }, (_, i) => KIND ? karg(n, i) : arg(n)).slice(0, KIND ? 9 : 4);
  if (/repeat|pad(Start|End)/.test(n) && as.some(a => /e|\d{4}|Inf/.test(a))) continue;      // huge strings
  if (/Array|Buffer|fill|length|grow|resize|transfer|Object\.(assign|defineProp)|Reflect/.test(n) && [rt, ...as].some(a => /^\d{5,}|^1e(21|3)|^1\.79/.test(a)) && !/^(BigInt|Math)/.test(n)) continue;
  if (/set\)|setFloat/.test(n) && /Tag.*rawJSON|freeze/.test(n + rt) || /setFloat/.test(n) && !/^-?[\d.]+$/.test(as[1])) continue;      // the bits of NaN are not specified
  if (/Iterator.prototype.(drop|take)/.test(n) && /1e21|e308/.test(as[0])) continue;      // test262 wants an error, node has none
  if (/Array.prototype.toString/.test(n) && /values|matchAll|entries|[Ii]terator|function\*/.test(rt)) continue;      // iterators have a method join here
  if (/getOwnProperty|ownKeys|PrototypeOf|__proto__|TypedArray.prototype.set$/.test(n) && [rt, ...as].some(a => /Error|Iterator|Buffer|BigInt64|BigUint64|Generator|function\*/.test(a))) continue;      // stack, newer methods, order of two checks
  if (/parseInt/.test(n) && as[1] === '36' && as[0].length > 12 || /freeze|seal|new Proxy|revocable|PrototypeOf|__proto__/.test(n) && [rt, ...as].some(a => /maxByte|Iterator/.test(a)) || /stringify/.test(n) && (/^(5e-324|1e-7|0.5)$/.test(as[2]) || as[1] === 'x => [x, x]')) continue;      // last digit, odd wording
  if (KIND && /DateTimeFormat.prototype.format|Now/.test(n) && (!as.length || as[0] === 'undefined')) continue;      // the current time
  if (KIND === 'Intl' && (as.includes("''") || /getCalendars|getNumberingS|select|DisplayNames.prototype.of/.test(n) || /'es', \{ year/.test(rt) || as.some(a => /th-TH/.test(a)) && /oll|compare/i.test(n) || /ja.*full/.test(rt) || as.some(a => /^2n \*\*/.test(a)))) continue;      // see DECISIONS.md
  let line = `${i} ${n} ${rt === null ? '' : '<' + rt + '>'}(${as.join(' ; ')})`, r, self, av;
  try { self = rt === null ? holder : make(rt); av = as.map(make); } catch (e) { console.log(line, '!make', e.message); continue; }
  try { r = Reflect.apply(f, self, av); seen.clear(); line += ' = ' + (r === self && typeof r === 'object' ? '<this>' : show(r)); } catch (e) { seen.clear(); line += ' ! ' + (e instanceof Error ? show(e) : 'thrown ' + show(e)); }
  if (rt !== null && self !== null && typeof self === 'object') { seen.clear(); line += ' # ' + show(self); }
  if (av.length && av[0] !== null && typeof av[0] === 'object') { seen.clear(); line += ' @ ' + show(av[0]); }
  console.log(line);
}
