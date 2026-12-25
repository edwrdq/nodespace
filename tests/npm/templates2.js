// shims
const Twig = require("twig"), { opentype } = {}; const p = x => console.log(x);
const t = Twig.twig({ data: "{% macro m(a) %}<{{ a }}>{% endmacro %}{% import _self as s %}{% for k, v in o if v > 1 %}{{ loop.index }}:{{ k|upper }}={{ v }}{{ not loop.last ? \", \" }}{% else %}none{% endfor %} {{ s.m(\"x\") }} {{ \"a b\"|title|replace({\"A\": \"Q\"}) }} {{ [3,1,2]|sort|join(\"-\") }} {{ 1.5|round }} {{ d|date(\"Y-m-d\") }} {% set z = 5 %}{{ z // 2 }} {{ \"x\" ~ z }} {{ n is defined ? 1 : 0 }} {{ \"<b>\"|e }}" }); p(t.render({ o: { a: 1, b: 2, c: 3 }, d: new Date(0) }));
