// shims
const { transform } = require('sucrase');
const src = 'import React, { type FC, useState as us } from "react";\nenum Color { Red = 1, Green = "g" }\nexport const A: FC<{ x?: number }> = ({ x = 1, ...r }) => <div {...r} a="b">{x!}&nbsp;<></></div>;\nexport default class Q<T> { private a: number = 1; constructor(public b: string) {} f?(): void; g<K>(x: K): x is K { return x as any } }\nconst z = a?.b?.[c] ?? d;\ntype X = string;';
for (const t of [['typescript', 'jsx'], ['typescript', 'jsx', 'imports'], ['typescript', 'jsx', 'imports', 'react-hot-loader']]) console.log(transform(src, { transforms: t, production: true, filePath: 'a.tsx' }).code);
try { transform('let a = {', { transforms: [] }) } catch (e) { console.log(e.message) }
