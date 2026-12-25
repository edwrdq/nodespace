// Uses real packages from npm; the engine must print what node prints. See tests/npm.py
import leven from 'leven';
import * as P from 'path-to-regexp';
import * as en from 'entities';
import * as mm from 'minimatch';
import * as he from 'he';
import camelcase from 'camelcase';
import cc from 'color-convert';
console.log(leven('kitten', 'sitting'), leven('', 'abc'), leven('distance', 'difference'));
for (const s of ['--foo-bar_baz qux', 'XMLHttpRequest', 'fooBAR', 'Foo-Bar', '']) console.log(camelcase(s), camelcase(s, { pascalCase: true }), camelcase(s, { preserveConsecutiveUppercase: true }));
console.log(JSON.stringify([cc.rgb.hsl(140, 200, 100), cc.keyword.rgb('blue'), cc.rgb.lab(10, 90, 200), cc.hex.cmyk('ff8800'), cc.rgb.ansi256(92, 191, 84)]));
const p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x));
p(P.match('/user/:id{/:x}')('/user/42/z')); p(P.compile('/a/:b')({ b: 'q r' })); p(String(P.pathToRegexp('/*path').regexp));
p(en.encodeHTML('ü&"𝌆') + en.decodeHTML('&uuml;&ampx;&#8364;') + en.escapeUTF8('<ü>'));
p([mm.minimatch('a/b/c.js', '**/*.js'), mm.minimatch.match(['a.js', 'b.txt', '.c.js'], '*.js'), mm.braceExpand('a{1..3}{x,y}')]);
p(he.encode('foo © bar ≠ baz 𝌆 qux', { useNamedReferences: true }) + he.decode('&lt;&notin;&#x1D306;&amp;copy;&NotEqualTilde;'));
