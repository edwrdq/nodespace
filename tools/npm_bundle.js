// Makes one input for the engine out of a program that uses npm packages, and prints what node prints for it.
// usage: node tools/npm_bundle.js program.js bundle.js expected.txt
// The packages are used exactly as npm delivers them (build/npm/node_modules). Like node does, each file becomes the
// body of a function (exports, require, module, __filename, __dirname). There are no Node modules: requiring one throws.
const fs = require('fs'), path = require('path'), vm = require('vm'), { createRequire, isBuiltin } = require('module'), util = require('util');
const [program, out, expected] = process.argv.slice(2);
const ROOT = path.resolve(__dirname, '..', 'build', 'npm'), files = new Map(), links = {};
function pkgOf(file) { for (let d = path.dirname(file); d.length >= ROOT.length; d = path.dirname(d)) if (fs.existsSync(d + '/package.json') && JSON.parse(fs.readFileSync(d + '/package.json')).name) return d; }
const isESM = f => !fs.existsSync(f) || !/js$/.test(f) || f.endsWith('.mjs') || /^\s*(import|export)\b\s*[\w{*"'$]/m.test(fs.readFileSync(f, 'utf8'));
const BROWSER = fs.readFileSync(program, 'utf8').startsWith('// shims, browser');
function browserMap(file) {
  // the "browser" field: replacements for files that need Node
  const d = pkgOf(file); if (!d) return null;
  const b = JSON.parse(fs.readFileSync(d + '/package.json')).browser;
  return b && typeof b === 'object' ? { d, b } : null;
}
function resolve(from, name) {
  const m = browserMap(from);
  if (m && name in m.b && !name.startsWith('.')) { if (m.b[name] === false) return '(empty)'; return resolve(from, m.b[name].startsWith('.') ? path.resolve(m.d, m.b[name]) : m.b[name]); }
  if (name.startsWith('node:')) name = name.slice(5);
  if (isBuiltin(name)) try { return createRequire(from).resolve(name + '/'); } catch { return null; }      // the package of that name made for browsers
  let r; try { r = createRequire(from).resolve(name); } catch { return null; }
  if (isBuiltin(r)) return null;
  if (!name.startsWith('.') && name === (name[0] === '@' ? name.split('/').slice(0, 2).join('/') : name.split('/')[0])) {
    // "browser" may also name one file to use for the whole package (for programs that start with "// shims, browser files")
    const d = pkgOf(r), b = d && JSON.parse(fs.readFileSync(d + '/package.json')).browser;
    if (typeof b === 'string' && BROWSER && !b.includes('min')) { const f = fileOf(path.resolve(d, b)); let ok = isFile(f) && !isESM(f); if (ok) try { new vm.Script('(function () {' + fs.readFileSync(f, 'utf8') + '\n})'); } catch { ok = false; } if (ok) return f; }
  }
  if (!name.startsWith('.') && isFile(r) && /\.[mc]?js$/.test(r)) try { new vm.Script('(function () {' + fs.readFileSync(r, 'utf8') + '\n})'); } catch {
    // node may load an ES module here; take what the package has for "require" instead, if it has that
    const d = pkgOf(r), pick = e => { if (!e || typeof e === 'string') return e; for (const k in e) if (Array.isArray(e) || ['node', 'require', 'default'].includes(k)) { const x = pick(e[k]); if (x) return x; } };
    const f = d && pick((JSON.parse(fs.readFileSync(d + '/package.json')).exports || {})['.']); if (f) r = path.resolve(d, f);
  }
  const t = browserMap(r);
  if (t) for (const k in t.b) if (k.startsWith('.') && [k, k + '.js', k + '/index.js'].some(x => path.resolve(t.d, x) === r)) {
    if (t.b[k] === false) return '(empty)';
    const f = path.resolve(t.d, t.b[k]);
    if (!isESM(f)) return f;
  }
  return r;
}
// a program whose first line is "// shims" gets tools/npm_shims.js
const SHIMS = fs.readFileSync(program, 'utf8').startsWith('// shims') ? fs.readFileSync(__dirname + '/npm_shims.js', 'utf8') : '';
const id = f => path.relative(ROOT, f).replace(/^node_modules\//, '');
const wrap = (name, src) => `__files[${JSON.stringify(name)}] = function (exports, require, module, __filename, __dirname) {${src}\n};`;
// ---- programs made of ES modules: node loads them with vm.SourceTextModule; the engine finds each module by its path ----
async function esm() {
  const lines = [], mods = new Map(), parts = new Map();
  const ctx = vm.createContext({ setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask });
  ctx.console = vm.runInContext('(function (f) { return { log: function () { f(Array.prototype.slice.call(arguments)); }, warn: function () {}, error: function () {} }; })', ctx)(v => { lines.push(util.format(...v)); });
  vm.runInContext(SHIMS, ctx);
  const add = (file, name, src) => { const m = new vm.SourceTextModule(src, { context: ctx, identifier: name }); mods.set(file, m); m.file = file; m.modname = name; parts.set(name, src); return m; };
  const main = add(path.resolve(program), path.basename(program), fs.readFileSync(program, 'utf8')), bare = [];
  await main.link((spec, from) => {
    const base = from === main ? ROOT + '/main.mjs' : from.file, rel = spec.startsWith('.');
    const file = rel ? fileOf(path.resolve(path.dirname(base), spec)) : resolveImport(spec, base), name = id(file);
    const m = mods.get(file) || add(file, name, moduleText(file, ctx));
    if (!rel || path.join(path.dirname(from.modname), spec) !== name && from !== main) bare.push([path.dirname(from.modname), spec, m]);
    return m;
  });
  await main.evaluate();
  const src = parts.get(path.basename(program)); parts.delete(path.basename(program));
  for (const [dir, spec, m] of bare) {
    // the engine looks for a package beside the module that asks for it: pass its exports on from there
    const at = /^\.\.?$/.test(spec) ? dir + '/' + spec : path.join(dir, spec), up = './' + '../'.repeat(at.split('/').length - 1) + m.modname;
    if (at !== m.modname) parts.set(at, `export * from ${JSON.stringify(up)};` + ('default' in m.namespace ? ` export { default } from ${JSON.stringify(up)};` : ''));
  }
  await new Promise(r => setTimeout(r, 50));
  fs.writeFileSync(out, 'console.warn = console.error = function () {};' + (SHIMS && '\n\x01' + SHIMS) + [...parts].map(([n, s]) => '\n\x02' + n + '\n' + s).join('') + '\n\x03' + path.basename(program) + '\n' + src);
  fs.writeFileSync(expected, lines.map(l => l + '\n').join(''));
}
// a CommonJS file imported by an ES module: a module around it that exports its properties, as node makes one
function moduleText(file, ctx) {
  const src = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.json')) return 'export default ' + src;
  try { new vm.Script('(function () {' + src + '\n})'); } catch { return src; }
  const deps = [...new Set([...src.matchAll(/\brequire\((["'])([^"']+)\1\)/g)].map(m => m[2]))];
  if (deps.length) return deps.map((d, i) => `import * as __r${i} from ${JSON.stringify(d)};`).join('') + `const module = { exports: {} };\n(0, eval)(${JSON.stringify('(function (exports, require, module) {' + src + '\n})')}).call(module.exports, module.exports, n => { const r = { ${deps.map((d, i) => `${JSON.stringify(d)}: __r${i}`).join(', ')} }[n]; return r.default || r; }, module);\nexport default module.exports;\n` + [...new Set([...src.matchAll(/\bexports\.(\w+)\s*=/g)].map(m => m[1]))].filter(k => k !== 'default' && k !== '__esModule').map((k, i) => `const __${i} = module.exports.${k}; export { __${i} as ${k} };`).join('\n');
  const m = { exports: {} }; vm.runInContext(`(function (exports, require, module) {${src}\n})`, ctx, { filename: file }).call(m.exports, m.exports, undefined, m);
  const names = Object.keys(m.exports).filter(k => k !== 'default' && /^[A-Za-z_$][\w$]*$/.test(k));
  return `const module = { exports: {} };\n(0, eval)(${JSON.stringify('(function (exports, require, module) {' + src + '\n})')}).call(module.exports, module.exports, undefined, module);\nexport default module.exports;\n` + names.map((k, i) => `const __${i} = module.exports.${k}; export { __${i} as ${k} };`).join('\n');
}
const isFile = f => fs.existsSync(f) && fs.statSync(f).isFile();
function fileOf(f) {
  // a file, or a directory with a package.json of its own
  for (const x of [f, f + '.js', f + '.mjs']) if (isFile(x)) return x;
  if (isFile(f + '/package.json')) { const j = JSON.parse(fs.readFileSync(f + '/package.json')), m = j.module || j.main; if (m) return fileOf(path.resolve(f, m)); }
  return isFile(f + '/index.js') ? f + '/index.js' : f;
}
function resolveImport(spec, base) {
  // the entry for ES modules: conditions "module", "browser", "import" and "default"
  if (spec[0] === '#') {
    // the package's own "imports"
    const d = pkgOf(base), m = JSON.parse(fs.readFileSync(d + '/package.json')).imports || {}, one = e => typeof e === 'string' ? e : one(e.browser || e.default || e.import);
    if (m[spec]) return fileOf(path.resolve(d, one(m[spec])));
  }
  const parts = spec.split('/'), n = spec[0] === '@' ? 2 : 1, pkg = parts.slice(0, n).join('/'), sub = ['.', ...parts.slice(n)].join('/');
  let d = path.dirname(base); while (!fs.existsSync(d + '/node_modules/' + pkg + '/package.json')) { if (d === '/') throw new Error('no package ' + pkg); d = path.dirname(d); }
  d += '/node_modules/' + pkg;
  const j = JSON.parse(fs.readFileSync(d + '/package.json')), pick = e => { if (typeof e === 'string') return e; for (const k in e) if (['module', 'worker', 'browser', 'import', 'default'].includes(k)) { const r = pick(e[k]); if (r) return r; } };
  let e = j.exports, star = '';
  if (e && Object.keys(e)[0]?.startsWith('.')) {
    let k = sub; if (!(k in e)) { k = Object.keys(e).filter(x => x.includes('*') && sub.startsWith(x.split('*')[0]) && sub.endsWith(x.split('*')[1])).sort((a, b) => b.length - a.length)[0]; if (k) star = sub.slice(k.indexOf('*'), sub.length - (k.length - k.indexOf('*') - 1)); }
    e = e[k]; if (!e) throw new Error('no export ' + spec);
  }
  return fileOf(path.resolve(d, e ? (pick(e) || e.node || Object.values(e).find(x => typeof x === 'string' && x.endsWith('.js')) || j.main).replaceAll('*', star) : sub === '.' ? j.module || j.main || 'index.js' : sub));
}
const START = `var __files = {}, __links = {}, __cache = {};
function __load(id) {
  if (__cache[id]) return __cache[id].exports;
  var m = __cache[id] = { exports: {}, id: id, loaded: false }, ok = false;
  try { __files[id].call(m.exports, m.exports, function (n) { return __require(id, n); }, m, '/' + id, '/' + id.replace(/\\/?[^\\/]*$/, '')); ok = true; }
  finally { if (!ok) delete __cache[id]; }
  m.loaded = true;
  return m.exports;
}
function __require(from, name) {
  var to = __find(from, name);
  if (!to) { var e = new Error("Cannot find module '" + name + "'"); e.code = 'MODULE_NOT_FOUND'; throw e; }
  return __load(to);
}`;
const text = f => { let s = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/^#!.*/, ''); return f.endsWith('.json') ? 'module.exports = ' + s : s; };
if (program.endsWith('.mjs')) { esm(); return; }
const lines = [], show = v => { lines.push(util.format(...v)); };
const ctx = vm.createContext({ setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask });
ctx.console = vm.runInContext('(function (f) { return { log: function () { f(Array.prototype.slice.call(arguments)); }, warn: function () {}, error: function () {}, info: function () {}, debug: function () {} }; })', ctx)(show);
vm.runInContext(SHIMS, ctx); vm.runInContext(START, ctx);
ctx.__find = (from, name) => {
  const src = from === '(main)' ? ROOT + '/main.js' : ROOT + '/node_modules/' + from, r = resolve(src, name);
  if (r === null) return undefined;
  const i = r === '(empty)' ? r : id(r);
  (links[from] = links[from] || {})[name] = i;
  if (!files.has(i)) { files.set(i, r === '(empty)' ? '' : text(r)); try { vm.runInContext(wrap(i, files.get(i)), ctx, { filename: i }); } catch (e) {
      // not a script (an ES module, say): requiring it throws, but the rest of the program goes on
      files.set(i, `throw new SyntaxError(${JSON.stringify(e.message)})`); vm.runInContext(wrap(i, files.get(i)), ctx);
    } }
  return i;
};
const main = wrap('(main)', fs.readFileSync(program, 'utf8'));
process.on('uncaughtException', e => { console.error(e); process.exit(1); });
vm.runInContext(main + "\n__load('(main)');", ctx, { filename: program });
process.on('exit', () => {
  // the console of the engine prints strings as they are; everything else is the program's business
  const quiet = "console.warn = console.error = console.info = console.debug = function () {};";
  const find = `__links = ${JSON.stringify(links)};\nfunction __find(from, name) { return __links[from] && __links[from][name]; }\n${quiet}`;
  const parts = [...SHIMS ? [SHIMS] : [], START + '\n' + find, ...[...files].map(([i, s]) => wrap(i, s)), main + "\n__load('(main)');"];
  fs.writeFileSync(out, parts.map(p => { if (/^[\x01-\x04]/m.test(p) || p.includes('\0')) throw new Error('control character in a source'); return p; }).join('\n\x01'));
  fs.writeFileSync(expected, lines.map(l => l + '\n').join(''));
});
