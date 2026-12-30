// Compiles the engine and runs programs off the page's thread, so that a run can be stopped by ending the worker.
import { parse, compile } from './ws2wasm.js';
import { run } from './machine.js';

let engine;

onmessage = async ({ data }) => {
  if (data.type === 'compile') {
    try {
      const { bytes, constants, start } = compile(parse(data.source));
      engine = { module: await WebAssembly.compile(bytes), constants, start };
      postMessage({ type: 'ready', engine });
    } catch (e) {
      postMessage({ type: 'broken', message: e.message });
    }
  } else if (data.type === 'engine') {
    engine = data.engine;
  } else if (data.type === 'run') {
    const input = new TextEncoder().encode(data.program + '\0');   // the engine reads up to a NUL
    const from = performance.now();
    let error;
    try {
      run(engine, input, (bytes) => postMessage({ type: 'output', bytes }, [bytes.buffer]));
    } catch (e) {
      error = e instanceof WebAssembly.RuntimeError && e.message.includes('unreachable') ? 'calls too deep'
        : e instanceof RangeError && e.message.includes('grow') ? 'out of memory' : e.message;
    }
    postMessage({ type: 'done', error, ms: performance.now() - from });
  }
};
