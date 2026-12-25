// the ANTLR runtime: streams, tokens, a hand-made automaton for a lexer, intervals and trees
import antlr4, { CharStreams, CommonTokenStream, ParserRuleContext, InputStream } from 'antlr4';
const p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x));
p(Object.keys(antlr4).sort());
const s = CharStreams.fromString('a😀bc'); p([s.size, s.LA(1), s.LA(2), s.getText(0, 1), s.toString()]); s.consume(); p([s.index, s.LA(-1)]);
const i = new InputStream('hello', true); i.seek(3); p([i.LA(1), i.LA(9)]); try { while (true) i.consume() } catch (e) { p(String(e.message || e)) }
const t = new antlr4.CommonToken([null, s], 1, 0, 0, 1); t.text = 'x\ny'; p(t.toString()); p(t.clone().text);
const c = new ParserRuleContext(null, -1); p([c.getChildCount()]);
const n = c.addTokenNode(t); p([c.getChildCount(), c.getText(), n.getText()]);
