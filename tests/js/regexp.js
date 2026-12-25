console.log('2024-02-29'.match(/(?<y>\d{4})-(?<m>\d\d)-(\d\d)/).groups.y, 'aBc'.replace(/b/i, x => `[${x}]`), 'a1b22'.match(/\d+/g), [...'k=v;x=y'.matchAll(/(\w)=(\w)/g)].map(m => m.slice(1)));
console.log(/(a+)+$/.test('aaaa'), /^(?:(?=a)a|b)*?c/.exec('abc')?.[0], /(?<!\$)\b\d+/.exec('$5 77')[0], /(\w)\1/.exec('hello')[0], 'a,b;c'.split(/[,;]/), 'x'.replace(/(x)/, '$1$1$$'));
console.log(/\u{1F600}/u.test('😀'), /^.$/u.test('😀'), /^.$/.test('😀'), /\p{Lu}/u.exec('abÇ')[0], /[\p{L}--[a-z]]/v.exec('aB')[0], /a.c/s.test('a\nc'), /^b/m.test('a\nb'));
const re = /o/g; console.log(re.test('foo'), re.lastIndex, re.test('foo'), re.lastIndex, re.test('foo'), re.lastIndex, /y/y.test('xy'), String(/[/]\//gi), RegExp('a/b').source);
