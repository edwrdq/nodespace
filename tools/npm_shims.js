// The few things of a browser that packages expect beside the language itself. Run before the program, in node and in the engine alike.
(function (g) {
  g.performance = { now: function () { return 0; } }; g.crypto = { subtle: {}, getRandomValues: function (a) { for (var i = 0; i < a.length; i++) a[i] = i * 37 + 11; return a; } };
  g.window = g.self = g.global = g; g.location = { href: 'http://localhost/', protocol: 'http:', pathname: '/', toString() { return this.href } }; g.process = { cwd: function () { return '/'; }, env: { NODE_ENV: 'production' }, nextTick: function (f) { var a = Array.prototype.slice.call(arguments, 1); queueMicrotask(function () { f.apply(null, a); }); } };
  g.URL = class URL { constructor(s) { const m = /^([a-z][a-z0-9+.-]*:)(\/\/([^\/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(s); if (!m) throw new TypeError('Invalid URL'); this.href = s; this.protocol = m[1]; this.host = this.hostname = m[3] || ''; this.pathname = m[4]; this.search = m[5] || ''; this.hash = m[6] || ''; } toString() { return this.href; } };
  g.TextEncoder = class TextEncoder {
    get encoding() { return 'utf-8'; }
    encode(s = '') { const r = []; for (const ch of String(s).toWellFormed()) { const c = ch.codePointAt(0); if (c < 128) r.push(c); else if (c < 2048) r.push(192 | c >> 6, 128 | c & 63); else if (c < 65536) r.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63); else r.push(240 | c >> 18, 128 | c >> 12 & 63, 128 | c >> 6 & 63, 128 | c & 63); } return new Uint8Array(r); }
    encodeInto(s, u) { const b = this.encode(s); u.set(b.subarray(0, u.length)); return { read: s.length, written: Math.min(b.length, u.length) }; }
  };
  g.TextDecoder = class TextDecoder {
    constructor(label = 'utf-8', o = {}) { this.encoding = label.toLowerCase(); this.fatal = !!o.fatal; }
    decode(b = new Uint8Array()) {
      const u = b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength), n = u.length; let s = '';
      if (this.encoding === 'utf-16le') { for (let i = 0; i + 1 < n; i += 2) s += String.fromCharCode(u[i] | u[i + 1] << 8); return s; }
      for (let i = n > 2 && u[0] === 239 && u[1] === 187 && u[2] === 191 ? 3 : 0; i < n;) {
        const c = u[i++]; let k = c < 128 ? 0 : c >= 194 && c < 224 ? 1 : c >= 224 && c < 240 ? 2 : c >= 240 && c < 245 ? 3 : -1, v = k < 0 ? 0 : k ? c & 63 >> k : c, lo = c === 224 ? 160 : c === 240 ? 144 : 128, hi = c === 237 ? 159 : c === 244 ? 143 : 191;
        for (; k > 0; k--) { if (!(u[i] >= lo && u[i] <= hi)) { k = -1; break; } v = v << 6 | u[i++] & 63; lo = 128; hi = 191; }
        if (k < 0) { if (this.fatal) throw new TypeError('The encoded data was not valid for encoding utf-8'); v = 0xFFFD; }
        s += String.fromCodePoint(v);
      }
      return s;
    }
  };
  g.structuredClone = x => x && typeof x === 'object' ? x instanceof Date ? new Date(x) : x instanceof Map ? new Map([...x].map(e => e.map(g.structuredClone))) : x instanceof Set ? new Set([...x].map(g.structuredClone)) : Array.isArray(x) ? x.map(g.structuredClone) : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, g.structuredClone(v)])) : x;
  g.EventTarget = class EventTarget { #l = []; addEventListener(t, f, o) { this.#l.push([t, f, o && o.once]); } removeEventListener(t, f) { this.#l = this.#l.filter(x => x[0] !== t || x[1] !== f); } dispatchEvent(e) { for (const x of this.#l.slice()) if (x[0] === e.type) { if (x[2]) this.removeEventListener(x[0], x[1]); typeof x[1] === 'function' ? x[1].call(this, e) : x[1].handleEvent(e); } return true; } };
  g.AbortSignal = class AbortSignal extends g.EventTarget { aborted = false; reason = undefined; throwIfAborted() { if (this.aborted) throw this.reason; } };
  g.AbortController = class AbortController { signal = new g.AbortSignal(); abort(r = new Error('This operation was aborted')) { if (this.signal.aborted) return; this.signal.aborted = true; this.signal.reason = r; this.signal.dispatchEvent({ type: 'abort', target: this.signal }); } };
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  g.btoa = s => { let r = ''; for (let i = 0; i < s.length; i += 3) { const v = s.charCodeAt(i) << 16 | s.charCodeAt(i + 1) << 8 | s.charCodeAt(i + 2); r += A[v >> 18] + A[v >> 12 & 63] + (i + 1 < s.length ? A[v >> 6 & 63] : '=') + (i + 2 < s.length ? A[v & 63] : '='); } return r; };
  g.atob = s => { let r = '', v = 0, n = 0; for (const c of s.replace(/=+$/, '')) { v = v << 6 | A.indexOf(c); n += 6; if (n >= 8) { n -= 8; r += String.fromCharCode(v >> n & 255); } } return r; };
})(globalThis);
