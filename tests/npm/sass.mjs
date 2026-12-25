// shims
// Sass, compiled from Dart to JavaScript
import * as sass from 'sass';
const p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x));
p(sass.info.split('\n')[0]);
const scss = `@use "sass:math"; @use "sass:color"; @use "sass:list"; @use "sass:map"; @use "sass:string"; @use "sass:selector"; @use "sass:meta";
$base: 16px !default; $map: (small: 1px, "large": 2em, nested: (a: 1)); $primary: #336699;
%placeholder { margin: 0 auto; }
@mixin box($w, $h: $w, $rest...) { width: $w; height: $h; @content; &:hover { opacity: .5 } }
@function double($n) { @if $n > 10 { @return $n * 2; } @else if $n == 5 { @return five; } @return $n + 1; }
.card { @extend %placeholder; @include box(10px, 20px) { color: red; } font: #{$base}/1.5 "A b"; width: calc(100% - #{$base * 2}); 
  .inner & { x: math.div(10px, 3); } &__title { y: double(20) double(5) double(1); } > a + b { z: map.get($map, small); }
  @media (min-width: 100px) and (max-width: math.div(1000px, 2)) { display: none; } }
@each $k, $v in $map { @if meta.type-of($v) != map { .k-#{$k} { v: $v; } } }
@for $i from 1 through 3 { .c-#{$i} { w: 10% * $i; c: color.mix($primary, white, 20% * $i); } }
$i: 3; @while $i > 0 { .w#{$i} { i: $i; } $i: $i - 2; }
.colors { a: color.adjust($primary, $lightness: 10%); b: color.scale($primary, $saturation: -20%); c: rgba($primary, .4); d: color.change(red, $hue: 120deg); e: color.to-space(#abc, oklch); f: hsl(210deg 50% 40%); g: color.channel($primary, "red", rgb); }
.strings { a: string.to-upper-case("abc"); b: string.slice("hello", 2, 3); c: string.index("hello", "l"); d: list.join(1 2, 3 4, comma); e: list.length(1 2 3); f: math.round(2.5) math.pow(2, 10) math.sqrt(2) math.$pi; g: selector.nest(".a", "&:b"); }
@supports (display: grid) { .g { display: grid; } } @font-face { font-family: "X"; src: url(x.woff); }
/* loud #{1 + 1} */ // silent
.a { .b { .c { d: e } } &.x, &-y { f: g } } a:not(.q):is(.r, .s) { t: 1e3 .5 -2; }`;
p(sass.compileString(scss).css); p(sass.compileString(scss, { style: 'compressed' }).css);
p(sass.compileString('.a\n  b: 1px + 2px\n  &:c\n    d: e\n', { syntax: 'indented' }).css);
const r = sass.compileString('@use "lib"; .q { w: lib.$w; h: twice(4px); }', { sourceMap: true, functions: { 'twice($x)': ([x]) => new sass.SassNumber(x.assertNumber().value * 2, 'px') }, importers: [{ canonicalize: u => u === 'lib' ? new URL('mem:lib') : null, load: () => ({ contents: '$w: 7px; .fromlib { a: b }', syntax: 'scss' }) }] }); p(r.css); p(r.sourceMap.mappings);
for (const bad of ['a { b: $x }', 'a { b: 1px + 1s }', 'a {', '@include nope;', '@error "mine";', 'a { b: math.div(1, 2) }', 'b', 'a { @extend .zzz; }', '}']) try { p(sass.compileString(bad).css) } catch (e) { p(e.sassMessage || e.message); if (e.span) p([e.span.start.line, e.span.start.column, e.span.text]) }
p((await sass.compileStringAsync('a{b:c}')).css); p(String(new sass.SassColor({ red: 1, green: 2, blue: 3, alpha: .5 }))); p(String(new sass.SassList([new sass.SassString('a'), sass.sassTrue, sass.sassNull])));
