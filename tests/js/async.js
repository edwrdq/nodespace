// the order in which jobs run
const log = [];
const sleep = (ms, v) => new Promise(r => setTimeout(() => r(v), ms));
async function a() { log.push('a1'); await null; log.push('a2'); const v = await sleep(20, 'slept'); log.push(v); return 'A'; }
async function* ag() { for (let i = 0; i < 3; i++) { await sleep(1); yield i; } }
Promise.resolve().then(() => log.push('t1')).then(() => log.push('t2'));
queueMicrotask(() => log.push('micro')); setTimeout(() => log.push('timer0'), 0);
const pa = a(); log.push('sync');
(async () => {
  for await (const x of ag()) log.push('ag' + x);
  console.log(await pa, await Promise.all([1, sleep(5, 2), Promise.resolve(3)]), await Promise.race([sleep(9, 'slow'), sleep(2, 'fast')]));
  console.log(await Promise.allSettled([Promise.reject(new Error('no')), 1]).then(r => r.map(x => x.status)), await Promise.any([Promise.reject(1), 2]));
  try { await Promise.reject(new TypeError('bad')); } catch (e) { console.log(e.message); } finally { console.log('done'); }
  console.log(log.join(' '));
})();
