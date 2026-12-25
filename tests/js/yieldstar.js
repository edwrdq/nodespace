function* a(n){ if(n>0){ yield 'v'+n; return n; } return 0; }
var T=(n,f)=>console.log(n,JSON.stringify([...f()]));
T('+=',function*(){ let n=1; n += yield* a(2); yield n; });
T('+ left',function*(){ let n=1; yield n + (yield* a(2)); });
T('call',function*(){ yield [1,2,yield* a(3)].join(); });
T('plain',function*(){ let n=yield* a(2); yield n; });
T('+= yield',function*(){ let n=1; n += yield 5; yield String(n); });
T('array it',function*(){ yield 1 + ((yield* [7,8]) === undefined ? 1 : 2); });
var o={k:1}; T('member',function*(){ o.k += yield* a(4); yield o.k; });
T('ret',function*(){ try { return 1 + (yield* a(1)); } finally { yield 'f'; } });
T('nest',function*(){ yield [yield* a(1), yield* a(2), (yield* a(0)) + (yield* a(3))].join(); });
var it=(function*(){ try { var q=5+(yield* (function*(){ try { yield 1; yield 2 } finally { yield 'c' } })()); } finally { yield 'z'; } })(); console.log(JSON.stringify([it.next(), it.return(9), it.next(), it.next(), it.next()]));
var i2=(function*(){ var q; try { q = 5+(yield* a(1)); yield q; q = 7 + (yield* { [Symbol.iterator]() { return { next(){ return {done:false,value:0} }, throw(e){ return {done:true,value:e} } } } }); } catch(e){ q='E'+e } yield q; })(); console.log(JSON.stringify([i2.next(), i2.next(), i2.next(), i2.throw(3), i2.next()]));
(async()=>{ async function* g(n){ yield n; return n } let n=10, o=[]; for await (const x of (async function*(){ n += yield* g(4); yield n; yield [1, yield* g(5)].join(); })()) o.push(x); console.log(o.join(' ')); })();
