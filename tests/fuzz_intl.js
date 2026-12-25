// Prints the results of random Intl.NumberFormat and PluralRules calls; the engine and node must print the same.
// The seed is the number in the first line that test runners put in front: var SEED = 1, COUNT = 1000;
var seed = SEED;
function rnd(n) { seed = (seed * 48271) % 2147483647; return seed % n; }
function pick(a) { return a[rnd(a.length)]; }
var LOCALES = 'en en-US en-GB en-IN en-CA de de-CH de-AT fr fr-CA fr-CH es es-MX it it-CH pt pt-PT nl sv pl ru tr sl ja ko zh zh-TW zh-Hant-HK ar ar-EG fa hi he th gv'.split(' ');
var CURRENCIES = ['USD', 'EUR', 'JPY', 'CHF', 'GBP', 'KRW', 'INR', 'XTS'];
var UNITS = ['meter', 'kilometer', 'liter', 'byte', 'percent', 'day', 'celsius', 'kilometer-per-hour', 'meter-per-second', 'byte-per-second', 'liter-per-day', 'mile-per-gallon'];
var MODES = ['ceil', 'floor', 'expand', 'trunc', 'halfCeil', 'halfFloor', 'halfExpand', 'halfTrunc', 'halfEven'];
var VALUES = [0, -0, 1, -1, 2, 3, 5, 11, 21, 100, 999, 1000, 1234.5, -1234.5, 9999.995, 0.5, 1.5, 0.005, -0.004, 1e6, 1.5e6, 2e6, 999999, 123456789, 1e15, 1e21, 1.23e-7, Infinity, -Infinity, NaN, '12345678901234567890.123', '-0', 12345678901234567890n, -5n];
function value() { return rnd(3) ? pick(VALUES) : (rnd(2) ? 1 : -1) * rnd(1000000) / pick([1, 10, 100, 1000, 7]); }
function options(loc) {
  var o = {}, k = rnd(6), a;
  if (k == 1) o.style = 'percent';
  if (k == 2 || k == 3) { o.style = 'currency'; o.currency = pick(CURRENCIES); if (rnd(2)) o.currencyDisplay = pick(['code', 'symbol', 'narrowSymbol', 'name']); if (!rnd(3)) o.currencySign = 'accounting'; }
  if (k == 4) { o.style = 'unit'; o.unit = pick(UNITS); o.unitDisplay = pick(['short', 'narrow', 'long']); }
  if (!rnd(3)) { o.notation = pick(['scientific', 'engineering', 'compact', 'compact']); if (rnd(2)) o.compactDisplay = pick(['short', 'long']); }
  if (!rnd(4)) o.signDisplay = pick(['auto', 'never', 'always', 'exceptZero', 'negative']);
  if (!rnd(4)) o.useGrouping = pick(['min2', 'auto', 'always', true, false]);
  if (!rnd(5)) { a = rnd(4); o.minimumFractionDigits = a; o.maximumFractionDigits = a + rnd(4); }
  if (!rnd(6)) { a = 1 + rnd(4); o.minimumSignificantDigits = a; o.maximumSignificantDigits = a + rnd(5); }
  if (!rnd(8)) o.minimumIntegerDigits = 1 + rnd(6);
  if (!rnd(4)) o.roundingMode = pick(MODES);
  if (!rnd(8)) o.roundingPriority = pick(['auto', 'morePrecision', 'lessPrecision']);
  if (!rnd(8)) o.trailingZeroDisplay = 'stripIfInteger';
  if (!rnd(12)) o.numberingSystem = pick(['arab', 'thai', 'deva', 'hanidec', 'latn', 'mathsans']);
  // left out: other digits with an exponent above 9 (node prints broken characters), Arabic digits in languages with marks of their own
  if (o.numberingSystem == 'mathsans') delete o.notation;
  if (o.numberingSystem && !/^(en|de|es|it|pl|nl|ja|ar)(-[^I]|$)/.test(loc)) delete o.numberingSystem;
  if (o.notation == 'compact' && o.useGrouping == 'auto') delete o.useGrouping;
  return o;
}
function show(f) { try { return JSON.stringify(f()); } catch (e) { return e.name; } }
for (var i = 0; i < COUNT; i++) {
  var l = pick(LOCALES), o = options(l), v = value(), w = value(), t = i % 8;
  var head = i + ' ' + l + ' ' + JSON.stringify(o) + ' ' + String(v) + ' ';
  if (t < 4) console.log(head + show(function () { return new Intl.NumberFormat(l, o).format(v); }));
  else if (t == 4) console.log(head + show(function () { return new Intl.NumberFormat(l, o).formatToParts(v).map(function (p) { return p.type + ':' + p.value; }); }));
  else if (t == 5 && [v, w].some(function (x) { return x == VALUES[30]; })) continue;     // node calls different numbers of 20 digits equal
  // node writes the range of a zero and a rounded negative number as two equal ends, and default digits instead of latn
  else if (t == 5) { if (o.signDisplay && o.signDisplay != 'always') delete o.signDisplay; if (o.numberingSystem == 'latn') delete o.numberingSystem; console.log(head + String(w) + ' ' + show(function () { return new Intl.NumberFormat(l, o).formatRange(v, w); })); }
  else if (t == 6) console.log(head + show(function () { var r = new Intl.NumberFormat(l, o).resolvedOptions(); r.roundingPriority = r.currencySign = '-'; return r; }));
  else { var type = pick(['cardinal', 'ordinal']); console.log(head + type + ' ' + show(function () { return new Intl.PluralRules(l, { type: type }).select(Number(v)) + ' ' + new Intl.PluralRules(l, { type: type }).resolvedOptions().pluralCategories; })); }
}
