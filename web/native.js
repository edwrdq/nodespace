// Runs a program with the browser's own JavaScript, to compare with the engine. This is joined to vendor/inspect.js
// (Node's util.inspect, so that console.log prints as Node does) and run as a worker inside a sandboxed frame,
// where the program can reach neither this site's page nor its storage.
(() => {
  const { formatWithOptions } = self.util;
  const send = postMessage.bind(self), timeout = setTimeout.bind(self), clear = clearTimeout.bind(self);
  let text = '', total = 0, flushed = 0, indent = '';
  const flush = () => { if (text) send({ type: 'output', text }); text = ''; flushed = Date.now(); };
  const timers = new Set();
  let from, over = false, idle;
  const write = (s) => {
    if (over) return;
    if (total > 1 << 20) throw new RangeError('more than 1 MB of output');
    total += s.length;
    text += s;
    if (text.length > 4096 || Date.now() - flushed > 50) flush();
  };
  const print = (...args) => write(indent + formatWithOptions({}, ...args).replaceAll('\n', '\n' + indent) + '\n');
  const counts = new Map();
  Object.assign(console, {
    log: print, info: print, debug: print, warn: print, error: print,
    group: (...args) => { if (args.length) print(...args); indent += '  '; },
    groupEnd: () => { indent = indent.slice(2); },
    count: (label = 'default') => { counts.set(label, (counts.get(label) || 0) + 1); print(`${label}: ${counts.get(label)}`); },
    assert: (ok, ...args) => { if (!ok) print('Assertion failed' + (args.length ? ':' : ''), ...args); },
    dir: (x) => write(indent + self.util.inspect(x) + '\n'),
  });
  self.process = { stdout: { write: (s) => { write(String(s)); return true; } }, argv: [], env: {}, nextTick: (f, ...a) => queueMicrotask(() => f(...a)) };

  const uncaught = (e, where = '') => {
    let name;
    try { name = e instanceof Error ? `${e.name}: ${e.message}` : self.util.inspect(e); } catch { name = String(e); }
    write(`${where}Uncaught ${name}\n`);
  };

  const finish = () => {
    if (over) return;
    flush();
    over = true;
    send({ type: 'done', ms: performance.now() - from });
  };
  // The program is over when nothing is left to wait for,
  const check = () => {
    clear(idle);
    idle = timeout(() => { if (!timers.size) finish(); }, 20);
  };
  // or, as in Node and in the engine, when something it throws is not caught.
  const thrown = (e) => { uncaught(e); finish(); };
  const later = (repeat) => (f, ms, ...args) => {
    const id = (repeat ? setIntervalNative : timeout)(() => {
      if (over) return;
      if (!repeat) timers.delete(id);
      try { f(...args); } catch (e) { thrown(e); }
      flush();
      check();
    }, ms);
    timers.add(id);
    return id;
  };
  const setIntervalNative = setInterval.bind(self), clearIntervalNative = clearInterval.bind(self);
  self.setTimeout = later(false);
  self.setInterval = later(true);
  self.setImmediate = (f, ...args) => self.setTimeout(f, 0, ...args);
  self.clearTimeout = self.clearInterval = self.clearImmediate = (id) => {
    if (!timers.delete(id)) return;
    clear(id);
    clearIntervalNative(id);
    check();
  };

  addEventListener('unhandledrejection', (e) => { e.preventDefault(); uncaught(e.reason, '(in promise) '); flush(); });
  onmessage = ({ data }) => {
    from = performance.now();
    try { (0, eval)(data.code); } catch (e) { thrown(e); }
    flush();
    check();
  };
})();
