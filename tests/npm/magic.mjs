// shims
import MagicString, { Bundle } from 'magic-string';
const ms = new MagicString('let a = 1;'); ms.overwrite(4, 5, 'bcd').prepend('/*x*/').append('\n'); console.log(ms.toString(), ms.generateMap({ hires: true }).mappings);
const b = new Bundle(); b.addSource({ filename: 'q', content: ms }).addSource({ content: new MagicString('x()\ny()').indent() }); console.log(b.toString(), JSON.stringify(b.generateMap({ file: 'o', includeContent: true })));
