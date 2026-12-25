import { optimize } from 'svgo/browser';
const p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x));
const pic = `<?xml version="1.0" encoding="utf-8"?><!-- made by hand --><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100px" height="100px" viewBox="0 0 100 100">
<title>Test</title><defs><linearGradient id="gradient-one"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="rgb(0, 128, 0)"/></linearGradient><style type="text/css">.a{fill:red;stroke:#000000} .b .c{x:y} @media print{.a{fill:blue}}</style></defs>
<g transform="translate(10.00001, 20) scale(2)"><g><rect class="a" x="10.123456" y="0.500000" width="20" height="10" fill="url(#gradient-one)"/></g></g>
<path d="M 10 10 L 20 10 L 20 20 L 10 20 Z M 30.123456 30.5 C 30 30 40 40 50.0001 50 S 60 60 70 70 A 5 5 0 0 1 80 80 Q 1 2 3 4 T 5 6 H 7 V 8" style="fill:none;stroke:black;stroke-width:1.0000px" transform="rotate(45 50 50)"/>
<circle cx="5" cy="5" r="0"/><ellipse cx="50" cy="50" rx="10" ry="10" fill="#ffffff" opacity="1"/><polygon points="1,1 2,2 3,1"/><line x1="0" y1="0" x2="10" y2="10" stroke="red"/><text x="1"> a  <tspan>b</tspan></text><g/><use xlink:href="#gradient-one"/></svg>`;
for (const o of [{}, { multipass: true }, { js2svg: { pretty: true, indent: 2 } }, { floatPrecision: 1, plugins: ['preset-default', 'convertStyleToAttrs', 'prefixIds', 'sortAttrs', 'removeDimensions'] }, { plugins: [{ name: 'convertPathData', params: { floatPrecision: 5 } }, 'mergePaths', 'convertShapeToPath', 'removeViewBox', 'cleanupIds', 'reusePaths'] }, { datauri: 'enc' }]) p(optimize(pic, { path: 'pic.svg', ...o }).data);
try { optimize('<svg><g></svg>') } catch (e) { p(e.name); p(e.message) }
p(optimize('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>', { plugins: [{ name: 'mine', fn: () => ({ element: { enter: n => { n.attributes.seen = n.name } } }) }] }).data);
