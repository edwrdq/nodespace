// shims
const beautify = require('js-beautify'), csso = require('csso'), { format } = require('sql-formatter'), { Parser } = require('node-sql-parser'), recast = require('recast'); const p = x => console.log(typeof x === "string" ? x : JSON.stringify(x));
p(beautify.js('var a={b:1,c:[1,2,3]};if(a){b()}else{c(function(){return 1})}for(var i=0;i<3;i++){x=y?z:w}', { indent_size: 2 })); p(beautify.css('a{b:c;d:e}@media print{a{b:c}}')); p(beautify.html('<div><p>a<b>c</b></p><script>var a=1;if(a){b()}</script><ul><li>1</li></ul></div>'));
p(csso.minify('a { color: #ff0000; color: red; margin: 0px 0px } b { color: #f00 } .x { padding: 1px; padding-left: 2px }').css);
p(format('select a, b, count(*) from t left join u on t.id = u.id where a > 1 and (b in (1,2) or c like \'x%\') group by a having count(*) > 1 order by b desc limit 5', { language: 'postgresql', keywordCase: 'upper' }));
const q = new Parser(), ast = q.astify('SELECT a, b AS c FROM t WHERE x = 1 ORDER BY a LIMIT 3'); p(ast.where || ast[0].where); p(q.sqlify(ast)); try { q.astify('SELEC 1') } catch (e) { p(e.message.slice(0, 120)) }
const r = recast.parse('// keep\nvar a   = 1; // here\nfoo( a,b )'); r.program.body[0].kind = 'let'; r.program.body[0].declarations[0].id.name = 'zz'; p(recast.print(r).code); p(recast.prettyPrint(r, { tabWidth: 2 }).code);
