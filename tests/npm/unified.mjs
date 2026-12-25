import { unified } from 'unified'; import parse from 'remark-parse'; import gfm from 'remark-gfm'; import rehype from 'remark-rehype'; import html from 'rehype-stringify'; import { parse as p5, serialize, parseFragment } from 'parse5';
import * as meriyah from 'meriyah'; const p = x => console.log(typeof x === "string" ? x : JSON.stringify(x));
const md = '# Hi *there*\n\n| a | b |\n|--|:-:|\n| 1 | ~~2~~ |\n\n- [x] done\n- [ ] not\n\n1. one\n\n   para\n2. two\n\n> quote www.example.com [^1]\n\n```js\nlet a < 1\n```\n\n![i](u "t") <b>x</b> &amp; \\*\n\n[^1]: note\n';
p(String(await unified().use(parse).use(gfm).use(rehype).use(html).process(md))); p(unified().use(parse).use(gfm).parse('a **b**').children[0].children.map(x => [x.type, x.position.start.offset]));
p(serialize(p5('<!doctype html><p>a<p>b<table><tr><td>x</table><b><i>y</b>z</i><script>a<b</script><select><option>1<option>2</select>&notin; &#x80;'))); p(serialize(parseFragment('<li>1<li>2<svg viewbox="0"><foreignobject/></svg>')));
p(meriyah.parseModule('import a, { b as c } from "d"; export default class extends a { #x = 1; static { c() } }', { next: true, ranges: true }));
