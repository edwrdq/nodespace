// Uses real packages from npm; the engine must print what node prints. See tests/npm.py
import * as marked from 'marked';
var md = '# Title\n\nHello *world* **bold** `code` [link](http://a.b "t") ![img](x.png)\n\n- a\n- b\n  1. c\n  2. d\n\n> quote\n> more\n\n```js\nvar x = 1 < 2;\n```\n\n| a | b |\n|---|:-:|\n| 1 | 2 |\n\n---\n\n<div>html</div>\n\nline  \nbreak ~~del~~ https://auto.link and &copy; \\*esc\\*\n\n- [x] done\n- [ ] todo\n\n[ref]: http://ref.com\n[ref] text\n\nSetext\n---\n';
console.log(marked.marked.parse(md)); console.log(JSON.stringify(marked.marked.lexer(md)).length);
