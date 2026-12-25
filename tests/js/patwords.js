// patterns: which values are read for holes, and what is said when an inner value is missing
const row=(f)=>{let r;try{r=String(f())}catch(e){r=e.message}console.log(f.toString().slice(4)+' | '+r)};
let P={},x,y,z,o={},u={b:undefined,c:null,d:{e:undefined}},f=()=>u,k='b',q={toString(){return 'b'}},s=Symbol('s');
row(()=>({b:{[k]:x}}=f()));row(()=>({b:{[k]:x}}=u));row(()=>{const {b:{[k]:x}}=f()});row(()=>{const {b:{[k]:x}}=u});row(()=>({b:{...x}}=f()));row(()=>({b:{...x}}=u));row(()=>{const {b:{...x}}=u});row(()=>{const {b:{...x}}=f()});
row(()=>({b:{}}=f()));row(()=>({b:{}}=u));row(()=>{const {b:{}}=u});row(()=>({b:{x}}=f()));row(()=>({b:{x}}=u));row(()=>({b:{x:y}}=f()));row(()=>({b:{x:y}}=u));row(()=>({b:{x:o.a}}=u));row(()=>({b:{x:y=1}}=u));row(()=>({b:{x=1}}=f()));
row(()=>({[k]:{x}}=f()));row(()=>({[k]:{x}}=u));row(()=>({[k]:{[k]:x}}=u));row(()=>({[k]:{[k]:x}}=f()));row(()=>({[q]:{x}}=u));row(()=>({[q]:{[k]:x}}=u));row(()=>({[k]:{}}=u));row(()=>({[k]:{...x}}=f()));row(()=>{const {[k]:{[k]:x}}=u});row(()=>{const {[k]:{x}}=u});row(()=>{const {[k]:{...x}}=u});
row(()=>({d:{e:{x}}}=u));row(()=>({d:{e:{[k]:x}}}=u));row(()=>({d:{e:{...x}}}=u));row(()=>({d:{e:{}}}=u));row(()=>({d:{[k]:{[k]:x}}}=u));row(()=>({d:{[k]:{x}}}=u));row(()=>({c:{[k]:x}}=u));row(()=>({c:{x}}=u));
row(()=>({b:{[k]:x}=y}=u));row(()=>({b:{x}=y}=u));row(()=>({b:{...x}=y}=u));row(()=>({b:{}=y}=u));row(()=>({b:{x}=u.b}=u));row(()=>({b:{[k]:x}=f().b}=u));row(()=>({b:{x}=f(2)}={b:null}));
row(()=>([{x}]=[]));row(()=>([{[k]:x}]=[]));row(()=>([{...x}]=[]));row(()=>([{}]=[]));row(()=>([{x}=y]=[]));row(()=>([{[k]:x}=y]=[]));row(()=>{const [{[k]:x}]=[]});row(()=>{const [{x}]=[]});row(()=>[{x}]=u.zz);
row(()=>({b:[x]}=u));row(()=>({b:[x]}=f()));row(()=>({[k]:[x]}=u));row(()=>({c:[]}=u));row(()=>([[x]]=[1]));row(()=>([[x]=y]=[]));
row(()=>(({b:{[k]:x}})=>1)(u));row(()=>(({b:{x}})=>1)(u));row(()=>(({b:{...x}})=>1)(u));row(()=>{for(const {b:{[k]:x}} of [u]);});row(()=>{for({b:{[k]:x}} of [u]);});row(()=>{for({b:{x}} of [u]);});row(()=>{for(const {b:{x}} of [u]);});
row(()=>({1:{x}}=u));row(()=>({1:{[k]:x}}=u));row(()=>({[s]:{x}}=u));row(()=>({[s]:{[k]:x}}=u));row(()=>({'a-b':{[k]:x}}=u));row(()=>({[1+1]:{x}}=u));row(()=>({b:{x,y}}=[u,1]));row(()=>({b:{[k]:x}}={a:u}));row(()=>({b:{[k]:x}}=u.d));row(()=>({b:{[k]:x}}=f().d));row(()=>({b:{[k]:x}}=(1,u)));row(()=>({z, b:{[k]:x}}=u));row(()=>({b:{[k]:x},z}=u));
row(()=>({q:{b:{x}=t()}}={q:{}}));row(()=>({q:{b:{x}=t()}}={}));row(()=>({q:{x}=t()}={}));row(()=>({[k]:{x}=t()}={}));row(()=>({[k]:{q:x}=(1,void 0)}={}));row(()=>({[k]:{[k]:x}=t()}={}));row(()=>({[k]:{...x}=t()}={}));row(()=>({a:{[k]:x}=t()}={}));
row(()=>({[k]:{q:{x}}=(1,{})}={}));row(()=>({[k]:{q:{x}}=t()}={}));row(()=>({a:{q:{x}}=(1,{})}={}));row(()=>({a:{q:{[k]:x}}=(1,{})}={}));row(()=>({a:{q:{[k]:x}}=t()}={}));
row(()=>([{x}=t()]=[]));row(()=>([{q:{x}}=t()]=[]));row(()=>([{q:{x}}=(1,{})]=[]));row(()=>([{q:{[k]:x}}=(1,{})]=[]));row(()=>([{[k]:x}=t()]=[]));row(()=>([[{x}=t()]]=[[]]));row(()=>({a:[{x}=t()]}={a:[]}));
row(()=>({a:{q:P.a}}={}));row(()=>({a:{q:x=1}=t()}={}));row(()=>({a:{q:P.a}=t()}={}));row(()=>({a:{q:[x]}=t()}={}));row(()=>({a:{q:[x]}=(1,{})}={}));row(()=>({a:{q:{}}=(1,{})}={}));row(()=>({a:{q:{y:x}}=(1,{})}={}));row(()=>({a:{q:{y:x}=t()}=(1,{})}={}));
row(()=>({a:{q:{y:{x}}=(1,{})}=(1,{})}={}));row(()=>({a:{[k]:{y:x}}=(1,{})}={}));row(()=>({a:{[k]:{[k]:x}}=(1,{})}={}));row(()=>({a:{[k]:{[k]:x}}=t()}={}));
row(()=>({b:{x}=t()}=t()));row(()=>({b:{x}=t()}=null));row(()=>{const {b:{x}=t(1)}=y});row(()=>{const {b:[x]=t(1)}=y});row(()=>(({b:{x}=t(1)})=>1)());row(()=>({b:{x}=y}=z));row(()=>({b:{x}={}}=z));row(()=>({b:[x]=[]}=z));row(()=>{function f({b:{x}={}}){} f()});row(()=>{const {b:{x}={}}=z});row(()=>{const {b:{x}={}}=t()});row(()=>{const {b:{x}={}}=t().q});row(()=>{for(const {b:{x}={}} of [1,null]);});row(()=>({q:{b:{x}={}}}={}));row(()=>({q:{b:{x}=y}}={}));row(()=>({q:{b:[x]=[1]}}={}));row(()=>{const [{b:{x}={}}]=[]});

{ const L = [], it = len => ({ [Symbol.iterator]() { let j = 0; return { next() { L.push('next'); return { get done() { L.push('done'); return j++ >= len; }, get value() { L.push('value'); return j; } }; }, return() { L.push('return'); return {}; } }; } });
  for (const f of [() => { [, x] = it(3); }, () => { [,] = it(1); }, () => { [, , ...x] = it(1); }, () => { const [, , y] = it(1); }, () => { [, x] = [1, 2]; }, () => { (([, a]) => a)(it(2)); }]) { L.length = 0; f(); console.log(L.join(' ')); } }

{
const row=(f)=>{let r;try{r=String(f())}catch(e){r=e.message}console.log(f.toString().slice(4)+' | '+r)};
const o={},n=null,u=undefined,a=[1],f=function g(){},s=Symbol('q'),d={toString(){return 'zz'}},N=NaN,c=class A{},e={toString:undefined};
for(const k of [o,a,f,s,d,/x/,c,new Date(0),new Map,new Proxy({},{}),e,Object.create(null),new Error('m'),new Proxy(f,{}),1n,1.5,null]){for(const [w,t] of [['null',n],['undef',u]]){try{t[k]}catch(x){console.log('get',w,x.message)}try{t[k]=1}catch(x){console.log('set',w,x.message)}try{t[k]()}catch(x){console.log('call',w,x.message)}try{delete t[k]}catch(x){console.log('del',w,x.message)}try{t[k]+=1}catch(x){console.log('comp',w,x.message)}try{t[k]++}catch(x){console.log('inc',w,x.message)}}
 for(const t of [N,'str',true,1n,s,n,u])try{console.log(k in t)}catch(x){console.log('in',x.message)}}
}
