console.log([1,2,3], {a:1,b:"x",c:[1,{d:2}]}, "s", 'x'.repeat(3));
let o={x:1,get y(){return this.x+1}}; console.log(o.y, Object.keys(o), JSON.stringify({a:[1,2,{b:null}],c:"q\n"}));
class A{ constructor(x){this.x=x} m(){return this.x*2} static s(){return 's'} #p=5; p(){return this.#p} }
class B extends A{ constructor(){super(21)} m(){return super.m()+1} }
let b=new B; console.log(b.m(), b.p(), B.s(), b);
function* g(){ let r = yield 1; try { yield r*2 } finally { console.log('fin') } } let it=g(); console.log(it.next(), it.next(4), it.return(9), it.next());
console.log([3,1,2].sort(), [1,2,3].map(x=>x*x).filter(x=>x>1).reduce((a,b)=>a+b,0));
try { null.x } catch(e) { console.log(e.message, e instanceof TypeError) }
async function f(){ await null; console.log('async'); return 7 } f().then(v=>console.log(v)); Promise.resolve(1).then(console.log);
console.log("abc".replace(/b/, m=>m.toUpperCase()), /(\d+)-(\d+)/.exec("a 12-34"), "a,b,c".split(","));
let {a,...rest}={a:1,b:2,c:3}; console.log(a,rest); let [p,,q=5]=[1,2]; console.log(p,q);
for (const [k,v] of new Map([[1,2],["a","b"]])) console.log(k,v);
console.log(new Set([1,2,2,3]), Math.PI, Math.sin(1), Math.exp(1), 2**0.5, (123.456).toFixed(1), new Date(0).toISOString());
console.log(eval("1+2"), typeof undefinedVar, 10n**20n, new Uint8Array([1,2,300]));
var t=0; for (var i=0;i<100000;i++){ t+=i%7 } console.log(t);
