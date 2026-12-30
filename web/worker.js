// Compiles the engine and runs programs off the page's thread, so that a run can be stopped by ending the worker.
import { parse, compile } from './ws2wasm.js';
import { run } from './machine.js';
import { trace } from './trace.js';

let engine;
let program;                                    // the parsed file, kept to compile the watched module
let watched;

async function build(watch) {
  const { bytes, constants, start } = compile(program, { watch });
  return { module: await WebAssembly.compile(bytes), constants, start };
}

onmessage = async ({ data }) => {
  if (data.type === 'compile') {
    try {
      program = parse(data.source);
      engine = await build(false);
      engine.at = Uint32Array.from(program.at);
      engine.source = data.source;
      postMessage({ type: 'ready', engine });
    } catch (e) {
      postMessage({ type: 'broken', message: e.message });
    }
  } else if (data.type === 'engine') {
    engine = data.engine;
  } else if (data.type === 'run') {
    const input = new TextEncoder().encode(data.program + '\0');   // the engine reads up to a NUL
    let module = engine;
    const places = data.watch ? trace() : null;
    let told = 0, at;
    if (places) {
      program ??= parse(engine.source);         // this worker may have been given the engine ready made
      module = watched ??= await build(true);
      at = (pc) => {
        const now = performance.now();
        if (now - told > 60) { told = now; postMessage({ type: 'at', pc }); }
        return places.add(pc);
      };
    }
    const from = performance.now();
    let error;
    try {
      run(module, input, (bytes) => postMessage({ type: 'output', bytes }, [bytes.buffer]), at);
    } catch (e) {
      error = e instanceof WebAssembly.RuntimeError && e.message.includes('unreachable') ? 'calls too deep'
        : e instanceof RangeError && e.message.includes('grow') ? 'out of memory' : e.message;
    }
    postMessage({ type: 'done', error, ms: performance.now() - from, places: places?.places() });
  }
};
