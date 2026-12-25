// shims
const ejs = require('./node_modules/ejs/ejs.min.js'), show = require('showdown'), cm = require('commonmark');
console.log(ejs.render('<% for (const x of l) { %><li><%= x %></li><% } %><%- raw %>\n<%# c %>end', { l: ['a', '<b>'], raw: '<i>' })); try { ejs.render('<% if %>', {}) } catch (e) { console.log(e.name) }
const md = '# Title\n\nPara *a* **b** `c` [l](http://x.y "t") ![i](a.png)\n\n- x\n- y\n\n  z\n\n1. one\n2. two\n\n> quote\n\n    code\n\n***\n<div>html</div>\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';
console.log(new show.Converter({ tables: true, strikethrough: true }).makeHtml(md)); console.log(new cm.HtmlRenderer().render(new cm.Parser({ smart: true }).parse(md + '\n"q" -- ...'))); console.log(new cm.XmlRenderer().render(new cm.Parser().parse('*a* b')));
