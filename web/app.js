import { runNative, firstDifference } from './compare.js';

const $ = (id) => document.getElementById(id);
const program = $('program'), numbers = $('numbers'), output = $('output'), status = $('status');
const runButton = $('run'), examples = $('example'), watchButton = $('watch');
let watching = false;

const EXAMPLES = {
  'Strings and regexps': `const words = ['space', 'tab', 'newline'];
console.log(words.map(w => w.length));
console.log(0.1 + 0.2, 2n ** 64n);
const re = /(?<first>\\w)(?<rest>\\w*)/;
for (const w of words)
  console.log(w.replace(re, (...m) => m[1].toUpperCase() + m[2]));
`,
  'Classes and generators': `class Queue {
  #items = [];
  push(...xs) { this.#items.push(...xs); return this; }
  *[Symbol.iterator]() {
    while (this.#items.length) yield this.#items.shift();
  }
}

for (const x of new Queue().push('a', 'b', 'c'))
  console.log(x);
console.log(Object.groupBy([1, 2, 3, 4, 5], n => n % 2 ? 'odd' : 'even'));
`,
  'Promises and timers': `const wait = (ms, value) =>
  new Promise(done => setTimeout(() => done(value), ms));

console.log('first');
Promise.all([wait(200, 'slow'), wait(100, 'fast')]).then(console.log);
queueMicrotask(() => console.log('third'));
console.log('second');
`,
  'BigInt factorial': `let product = 1n;
for (let i = 1n; i <= 100n; i++) product *= i;
console.log(product);
console.log(String(product).length, 'digits');
`,
  'Intl and Temporal': `const date = Temporal.PlainDate.from('2026-12-30');
console.log(date.add({ days: 3 }).toString(), date.dayOfWeek);
for (const locale of ['en-GB', 'ja-JP', 'de-DE'])
  console.log(date.toLocaleString(locale, { dateStyle: 'full' }));
console.log(new Intl.NumberFormat('en-IN').format(123456789.5));
`,
};

// ---------- the program ----------
function renumber() {
  const n = program.value.split('\n').length;
  numbers.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n') + '\n\n';
  numbers.scrollTop = program.scrollTop;
}
program.addEventListener('input', () => { renumber(); examples.value = ''; });
program.addEventListener('scroll', () => { numbers.scrollTop = program.scrollTop; });

// Tab indents; after Escape it moves on to the next control, as usual.
let leaving = false;
program.addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !e.shiftKey && !leaving) {
    e.preventDefault();
    program.setRangeText('  ', program.selectionStart, program.selectionEnd, 'end');
    program.dispatchEvent(new Event('input'));
  }
  leaving = e.key === 'Escape';
});

examples.add(new Option('Examples', ''));
for (const name in EXAMPLES) examples.add(new Option(name, name));
examples.addEventListener('change', () => {
  if (!examples.value) return;
  program.value = EXAMPLES[examples.value];
  stopNative();
  history.replaceState(null, '', location.pathname + location.search);
  renumber();
});

// A link carries the program itself, after the #, which browsers do not send to the server.
const toLink = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromLink = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)));
function openLink() {
  let text;
  try { if (location.hash.startsWith('#code=')) text = fromLink(location.hash.slice(6)); } catch {}
  program.value = text ?? EXAMPLES['Strings and regexps'];
  examples.value = text === undefined ? 'Strings and regexps' : '';
  renumber();
  return text !== undefined;
}
$('share').addEventListener('click', async (e) => {
  history.replaceState(null, '', '#code=' + toLink(program.value));
  const button = e.currentTarget;
  try { await navigator.clipboard.writeText(location.href); button.textContent = 'Copied'; }
  catch { button.textContent = 'Link is in the address bar'; }
  setTimeout(() => { button.textContent = 'Copy link'; }, 2000);
});

// ---------- running ----------
const LIMIT = 1 << 20;                      // bytes of output shown
let worker, engine, running = false, decoder, shown = 0, pending = '', timer;

function note(text) {
  const span = document.createElement('span');
  span.className = 'note';
  span.textContent = text + '\n';
  output.append(span);
}
function show() {
  if (!pending) return;
  const stick = output.scrollTop + output.clientHeight >= output.scrollHeight - 4;
  output.append(pending);
  pending = '';
  if (stick) output.scrollTop = output.scrollHeight;
}
function finish(text) {
  running = false;
  clearInterval(timer);
  const rest = decoder.decode();
  pending += rest;
  full += rest;
  show();
  runButton.textContent = 'Run (Ctrl+Enter)';
  status.textContent = text;
}
function startWorker() {
  worker = new Worker('worker.js', { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'ready') {
      engine = data.engine;
      runButton.disabled = false;
      status.textContent = 'Ready';
      if (!location.hash) run();
    } else if (data.type === 'broken') {
      status.textContent = 'The engine could not be loaded';
      note(data.message);
    } else if (data.type === 'output' && running) {
      shown += data.bytes.length;
      if (!pending) requestAnimationFrame(show);
      const text = decoder.decode(data.bytes, { stream: true });
      pending += text;
      full += text;
      if (shown > LIMIT) { stop(); note('Stopped: more than 1 MB of output.'); }
    } else if (data.type === 'at' && running) {
      goTo(data.pc, 'running');
    } else if (data.type === 'done' && running) {
      finish(`${(data.ms / 1000).toFixed(2)} s`);
      if (data.places?.length) replay(data.places);
      if (data.error) note('nodespace: ' + data.error);
      if (comparing) compare(data.error);
    }
  };
  worker.onerror = (e) => {
    if (running) finish('Failed'); else status.textContent = 'The engine could not be loaded';
    note(e.message || 'This browser could not start the engine.');
  };
}
function run() {
  if (!engine || running) return;
  running = true;
  full = '';
  ran = program.value;
  stopNative();
  hideReplay();
  output.textContent = '';
  pending = '';
  shown = 0;
  decoder = new TextDecoder();
  runButton.textContent = 'Stop';
  const from = performance.now();
  const tick = () => { status.textContent = `Running, ${((performance.now() - from) / 1000).toFixed(0)} s`; };
  tick();
  timer = setInterval(tick, 500);
  worker.postMessage({ type: 'run', program: program.value, watch: watching });
}
function stop() {
  if (!running) return;
  worker.terminate();                       // the only way to interrupt it
  finish('Stopped');
  startWorker();
  worker.postMessage({ type: 'engine', engine });
}
runButton.addEventListener('click', () => (running ? stop() : run()));

// ---------- comparing ----------
const compareButton = $('compare'), nativeBox = $('native'), nativeOutput = $('native-output'), nativeStatus = $('native-status'), verdict = $('verdict');
let comparing = false, full = '', ran = '', endNative;

function stopNative() {
  endNative?.();
  endNative = undefined;
  nativeOutput.textContent = '';
  nativeStatus.textContent = verdict.textContent = '';
}
// after the engine is done, so that neither run slows the other
function compare(broken) {
  let theirs = '', deadline;
  const add = (text, kind) => {
    const span = document.createElement('span');
    span.textContent = text;
    if (kind) span.className = kind;
    nativeOutput.append(span);
  };
  nativeStatus.textContent = 'Running';
  const over = (status) => {
    clearTimeout(deadline);
    nativeStatus.textContent = status;
    endNative();
    const line = firstDifference(full, theirs);
    verdict.textContent = broken ? '' : line ? `Differs at line ${line}` : 'Same output';
    if (line && /\bDate\b|Math\.random/.test(ran)) add('nodespace has no clock or randomness, so these differ by design.\n', 'note');
  };
  const end = runNative(ran, (data) => {
    if (data.type === 'output') { theirs += data.text; add(data.text); }
    else if (data.type === 'done') over(`${(data.ms / 1000).toFixed(2)} s`);
    else if (data.type === 'broken') { add(data.message + '\n', 'note'); over('Failed'); }
  });
  endNative = () => { clearTimeout(deadline); end(); };
  deadline = setTimeout(() => { add('Stopped after 10 seconds.\n', 'note'); over('Stopped'); }, 10000);
}
compareButton.addEventListener('click', () => {
  comparing = !comparing;
  compareButton.setAttribute('aria-pressed', comparing);
  compareButton.textContent = comparing ? 'Stop comparing' : 'Compare';
  nativeBox.hidden = !comparing;
  nativeBox.closest('.output').classList.toggle('compare', comparing);
  if (comparing) run(); else stopNative();
});
addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
});

// ---------- the engine's file ----------
const file = $('file'), view = $('view'), lines = $('lines'), fileNumbers = $('file-numbers'), height = $('height');
const reveal = $('reveal');
let bytes, starts, marks = false, top = 0, expected = -1;
const LINE = 20, TALLEST = 8e6;             // browsers cannot scroll much further than this many pixels

const rows = () => Math.ceil(file.clientHeight / LINE);
const lastTop = () => Math.max(0, starts.length - rows() + 2);
const range = () => Math.max(1, height.offsetHeight - file.clientHeight);

function draw() {
  if (!bytes) return;
  const first = Math.floor(top), end = Math.min(starts.length, first + rows());
  const text = [], nums = [];
  const latin = new TextDecoder();
  for (let i = first; i < end; i++) {
    const to = i + 1 < starts.length ? starts[i + 1] - 1 : bytes.length;
    let s = latin.decode(bytes.subarray(starts[i], Math.min(to, starts[i] + 400)));
    if (marks) s = s.replaceAll(' ', '·').replaceAll('\t', '→   ') + (to < bytes.length ? '¬' : '');
    text.push(s);
    nums.push(i + 1);
  }
  lines.textContent = text.join('\n');
  fileNumbers.textContent = nums.join('\n');
  view.style.transform = `translateY(${file.scrollTop}px)`;
  mark.hidden = marked < first || marked >= end;
  mark.style.transform = `translateY(${file.scrollTop + 14 + (marked - first) * LINE}px)`;
}
function scrollToLine(line) {
  top = Math.min(lastTop(), Math.max(0, line));
  file.scrollTop = (top / (lastTop() || 1)) * range();
  expected = file.scrollTop;
  draw();
}
file.addEventListener('scroll', () => {
  if (!bytes) return;
  if (Math.abs(file.scrollTop - expected) > 1) top = (file.scrollTop / range()) * lastTop();
  expected = -1;
  draw();
});
// The wheel and the keys move by lines: the scroll bar alone would skip several at a time.
file.addEventListener('wheel', (e) => {
  if (!bytes || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  e.preventDefault();
  scrollToLine(top + (e.deltaMode === 1 ? e.deltaY : e.deltaY / LINE));
}, { passive: false });
file.addEventListener('keydown', (e) => {
  const to = { ArrowUp: top - 1, ArrowDown: top + 1, PageUp: top - rows() + 1, PageDown: top + rows() - 1, Home: 0, End: Infinity }[e.key];
  if (to === undefined || !bytes) return;
  e.preventDefault();
  scrollToLine(to);
});
new ResizeObserver(() => draw()).observe(file);
reveal.addEventListener('click', () => {
  marks = !marks;
  lines.classList.toggle('marks', marks);
  reveal.textContent = marks ? 'Hide whitespace' : 'Show whitespace';
  reveal.setAttribute('aria-pressed', marks);
  draw();
});

// ---------- watching ----------
const replayBar = $('replay'), seek = $('seek'), play = $('play'), where = $('where'), mark = $('mark');
let places = [], marked = -1, playing = false, frame = 0, names;

// the line of the file that holds byte p
function lineAt(p) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= p) lo = m; else hi = m - 1; }
  return lo;
}
// the function of the engine that instruction pc is in; the map lists "first-instruction name", in order
function nameAt(pc) {
  if (!names?.length) return '';
  let lo = 0, hi = names.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (names[m][0] <= pc) lo = m; else hi = m - 1; }
  return names[lo][1];
}
function goTo(pc, doing) {
  if (!engine || !starts) return;
  marked = lineAt(engine.at[pc]);
  replayBar.hidden = false;
  play.hidden = seek.hidden = doing === 'running';
  where.textContent = `${nameAt(pc)} · line ${(marked + 1).toLocaleString('en-US')}`;
  where.title = where.textContent;
  scrollToLine(marked - Math.floor(rows() / 2));
}
function step() { goTo(places[seek.valueAsNumber]); }
// Play the whole run back in about twelve seconds, however long it took.
function replay(list) {
  places = list;
  seek.max = places.length - 1;
  seek.value = 0;
  playing = true;
  play.textContent = 'Pause';
  let last = performance.now(), position = 0;
  const each = Math.min(250, 12000 / places.length);     // milliseconds to a place
  cancelAnimationFrame(frame);
  const tick = (now) => {
    if (!playing) return;
    if (Math.floor(position) !== seek.valueAsNumber) position = seek.valueAsNumber;   // the bar was moved
    position = Math.min(places.length - 1, position + (now - last) / each);
    last = now;
    seek.value = Math.floor(position);
    step();
    if (position >= places.length - 1) { playing = false; play.textContent = 'Play'; }
    else frame = requestAnimationFrame(tick);
  };
  step();
  frame = requestAnimationFrame(tick);
  play.onclick = () => {
    if (playing) { playing = false; play.textContent = 'Play'; return; }
    playing = true;
    play.textContent = 'Pause';
    if (seek.valueAsNumber >= places.length - 1) seek.value = 0;
    position = seek.valueAsNumber;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
}
function hideReplay() {
  playing = false;
  cancelAnimationFrame(frame);
  replayBar.hidden = true;
  marked = -1;
  draw();
}
seek.addEventListener('input', () => { playing = false; play.textContent = 'Play'; step(); });
watchButton.addEventListener('click', async () => {
  watching = !watching;
  watchButton.setAttribute('aria-pressed', watching);
  watchButton.textContent = watching ? 'Stop watching' : 'Watch it run';
  if (!watching) { hideReplay(); return; }
  if (!names) {
    const response = await fetch('engine.map').catch(() => null);
    names = response?.ok ? (await response.text()).trim().split('\n').map((l) => [parseInt(l, 10), l.slice(l.indexOf(' ') + 1)]) : [];
  }
  if (watching) run();
});

async function fetchEngine() {
  const response = await fetch('engine.ws.gz');
  if (!response.ok) throw new Error(`engine.ws.gz: ${response.status}`);
  let data = new Uint8Array(await response.arrayBuffer());
  if (data[0] === 0x1f && data[1] === 0x8b) {          // unless the server has unpacked it on the way
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    data = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return data;
}

async function load() {
  bytes = await fetchEngine();
  const found = [0];
  let spaces = 0, tabs = 0, newlines = 0;
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (c === 32) spaces++;
    else if (c === 9) tabs++;
    else if (c === 10) { newlines++; if (i + 1 < bytes.length) found.push(i + 1); }
  }
  starts = Uint32Array.from(found);
  const count = (id, n, what) => { $(id).textContent = `${n.toLocaleString('en-US')} ${what}`; };
  count('count-bytes', bytes.length, 'bytes');
  count('count-newlines', newlines, 'newlines');
  count('count-spaces', spaces, 'spaces');
  count('count-tabs', tabs, 'tabs');
  height.style.height = Math.min(TALLEST, starts.length * LINE + 28) + 'px';
  draw();
  status.textContent = 'Compiling engine.ws';
  worker.postMessage({ type: 'compile', source: bytes });
}

openLink();
addEventListener('hashchange', openLink);
startWorker();
load().catch((e) => { status.textContent = 'The engine could not be loaded'; note(e.message); });
