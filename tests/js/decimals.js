// milestone 4: IEEE doubles made of integers
console.log(0.1 + 0.2, 0.1 * 3, 1 / 3, 2 / 3, 10 / 3, 1e21, 1e-7, 123456789.123, 5e-324, 1.7976931348623157e308, 1e308 * 10, -1 / 0, 0 / 0);
console.log(9007199254740991 + 2, 9007199254740993, 2 ** 53, 2 ** 0.5, 2 ** -1074, 2 ** 1024, 0.1 ** 10, (-8) ** (1 / 3), 7.5 % 2, -7.5 % 2, 5.5 % 0.1);
console.log(Object.is(-0, 0), 1 / -0, -0, [-0], 0 === -0, Math.round(-0.4), Math.max(-0, 0), Math.min(0, -0));
console.log((0.000001234).toString(), (1e21 + 1).toString(), (255).toString(16), (0.5).toString(2), (-255.75).toString(36), (1 / 3).toString(3));
console.log((1.005).toFixed(2), (1e21).toFixed(2), (123.456).toFixed(0), (0.5).toFixed(0), (1.5).toFixed(0), (2.5).toFixed(0), (1234.5678).toExponential(2), (0.00015).toPrecision(1), (123456).toPrecision(2), (1.45).toPrecision(2));
console.log(parseFloat('3.14abc'), parseFloat('.5e-3'), parseInt('0x1F'), parseInt('101', 2), Number('  12.5  '), Number('1e1000'), Number(''), Number('0b101'), Number('1_0'), +'-Infinity');
for (const f of ['sqrt', 'cbrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'exp', 'expm1', 'log', 'log2', 'log10', 'log1p', 'fround', 'floor', 'ceil', 'trunc', 'round', 'sign', 'abs', 'clz32'])
  console.log(f, [0.5, -0.5, 1, 2.5, 1e-10, 100, 0].map(x => { const v = Math[f](x); return Number.isInteger(v) ? v : +v.toPrecision(14); }).join(' '));
console.log(Math.atan2(1, -1), Math.hypot(3, 4), Math.pow(2, 10), Math.imul(0xffffffff, 5), Math.PI, Math.E);
let x = 1; for (let i = 0; i < 1000; i++) x = x * 1.0000001 + 1e-9; console.log(x);
let h = 0; for (let i = 1; i <= 2000; i++) h += 1 / i; console.log(h);
let y = 0.5; for (let i = 0; i < 500; i++) y = 3.9 * y * (1 - y); console.log(y);
console.log(0.1 + 0.7, 4.35 * 100, 1.1 + 2.2, 3 * 1.1, 0.7 + 0.1 + 0.3, 1.15.toFixed(1), 8.345.toFixed(2), 1e16 + 1, 123e-20, 4.9406564584124654e-324, 2.2250738585072014e-308);
console.log(12345678901234567890n * 98765432109876543210n, 7n ** 77n, -7n / 2n, -7n % 2n, 1n << 100n, -5n >> 1n, BigInt.asUintN(64, -1n), BigInt('0xff'), 10n > 9, 2n == 2);
