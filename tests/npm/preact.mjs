// Uses real packages from npm; the engine must print what node prints. See tests/npm.py
import * as P from 'preact';
import * as k from 'preact/hooks';
import r from 'preact-render-to-string';
const h = P.h;
function C(p) { var s = k.useState(5), rf = k.useRef(1); return h('p', { class: 'c', style: { marginTop: 4 } }, s[0], p.x, rf.current, h('br'), null, false, 'é<'); } console.log(r(h('div', { id: 'r', hidden: true, onClick: function () {} }, h(C, { x: 'y' }), h(P.Fragment, null, h('svg', { viewBox: '0 0 1 1' }))))); class Q extends P.Component { constructor() { super(); this.state = { a: 1 }; } render(p, s) { return h('b', null, p.z + s.a); } } console.log(r(h(Q, { z: 2 }))); console.log(r(h('a', null, h('b')), {}, { pretty: true }));
