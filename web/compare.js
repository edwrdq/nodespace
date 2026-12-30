// Starts native.js in a sandboxed frame, and says where two outputs differ.
let source;
const load = async (name) => {
  const response = await fetch(name);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.text();
};

// The frame has an origin of its own, so what runs in it can read nothing of this site's.
const FRAME = `<script>
  let worker;
  onmessage = ({ data }) => {
    worker = new Worker(URL.createObjectURL(new Blob([data.source], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => parent.postMessage(data, '*');
    worker.onerror = (e) => parent.postMessage({ type: 'broken', message: e.message }, '*');
    worker.postMessage({ code: data.code });
  };
<\/script>`;

// handler receives the worker's messages; returns a function that ends the run
export function runNative(code, handler) {
  let frame, ended = false;
  const listen = (e) => { if (frame && e.source === frame.contentWindow) handler(e.data); };
  const end = () => { ended = true; removeEventListener('message', listen); frame?.remove(); };
  (async () => {
    source ??= (await load('vendor/inspect.js')) + '\n' + (await load('native.js'));
    if (ended) return;
    frame = document.createElement('iframe');
    frame.sandbox = 'allow-scripts';
    frame.hidden = true;
    frame.srcdoc = FRAME;
    frame.onload = () => frame.contentWindow.postMessage({ source, code }, '*');
    addEventListener('message', listen);
    document.body.append(frame);
  })().catch((e) => handler({ type: 'broken', message: e.message }));
  return end;
}

// The first line where the two differ, counting from 1, or 0. Where an error was thrown is not compared: every
// engine words its stack in its own way.
export function firstDifference(a, b) {
  const lines = (s) => s.split('\n').filter((l) => !/^\s+at /.test(l));
  const x = lines(a), y = lines(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return i + 1;
  return 0;
}
