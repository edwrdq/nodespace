// 'return x' in an async function does not wait before the loops and finally blocks around it
const log=console.log; const tick=(n,tag)=>{let p=Promise.resolve();for(let i=0;i<n;i++)p=p.then(()=>log(tag+i))};
const it=()=>({[Symbol.asyncIterator](){return this},next(){log('next');return Promise.resolve({value:1,done:false})},return(...a){log('return',a.length);return Promise.resolve({})}});
(async()=>{ 
tick(8,'a'); (async()=>{for await (const x of it()) { log('body'); return 0; }})().then(()=>log('done')); await new Promise(r=>setTimeout(r,5));
log('--'); tick(8,'b'); (async()=>{for await (const x of it()) { log('body'); break }})().then(()=>log('done')); await new Promise(r=>setTimeout(r,5));
log('--'); tick(8,'c'); (async()=>{for await (const x of it()) { log('body'); return Promise.resolve(1) }})().then(()=>log('done')); await new Promise(r=>setTimeout(r,5));
log('--'); tick(8,'d'); (async()=>{try { return 0 } finally { log('f') }})().then(()=>log('done')); await new Promise(r=>setTimeout(r,5));
log('--'); tick(8,'e'); (async()=>{ for (const x of [1]) return 0 })().then(()=>log('done')); await new Promise(r=>setTimeout(r,5));
log('--'); tick(8,'f'); (async function*(){for await (const x of it()) { log('body'); return 0; }})().next().then(()=>log('done')); await new Promise(r=>setTimeout(r,5));
})();
