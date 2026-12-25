// shims
import { createMachine, createActor, assign, setup } from 'xstate'; import * as v from 'valibot'; import { type } from 'arktype'; import * as yup from 'yup'; import { atom, computed, map } from 'nanostores'; import { createStore } from 'zustand/vanilla'; import * as solid from 'solid-js';
const p = x => console.log(typeof x === "string" ? x : JSON.stringify(x));
const m = createMachine({ id: 'light', initial: 'red', context: { n: 0 }, states: { red: { on: { NEXT: { target: 'green', actions: assign({ n: ({ context }) => context.n + 1 }) } } }, green: { initial: 'slow', on: { NEXT: 'red' }, states: { slow: { always: { guard: ({ context }) => context.n > 1, target: 'fast' } }, fast: { type: 'final' } }, onDone: 'end' }, end: { type: 'final' } } });
const a = createActor(m); a.subscribe(s => p([s.value, s.context, s.status])); a.start(); for (let i = 0; i < 4; i++) a.send({ type: 'NEXT' }); p(a.getPersistedSnapshot());
const S = v.object({ name: v.pipe(v.string(), v.minLength(2), v.trim()), age: v.optional(v.pipe(v.number(), v.integer()), 3), tags: v.array(v.union([v.literal('a'), v.number()])) }); p(v.parse(S, { name: 'bob ', tags: ['a', 1] })); p(v.flatten(v.safeParse(S, { name: 'x', age: 1.5, tags: ['b'] }).issues));
const T = type({ name: 'string > 1', 'age?': 'number.integer >= 0', kind: "'a' | 'b'", 'list?': 'string.email[]' }); p(T({ name: 'ab', kind: 'a' })); p(String(T({ name: 'a', age: -1, kind: 'c', list: ['x'] }))); p(T.expression);
const Y = yup.object({ a: yup.number().required().min(3), b: yup.string().email(), c: yup.array().of(yup.date()) }); try { Y.validateSync({ a: 1, b: 'x', c: ['2020-01-01', 'q'] }, { abortEarly: false }) } catch (e) { p([e.name, e.errors]) } p(Y.cast({ a: '5', b: 'q', c: ['2020-01-01'] }));
const c = atom(1), d = computed(c, x => x * 2), l = []; d.subscribe(x => l.push(x)); c.set(5); c.set(6); p(l); const mm = map({ a: 1 }); mm.listen((x, o, k) => p([x, k])); mm.setKey('a', 2);
const z = createStore((set, get) => ({ n: 0, inc: () => set(s => ({ n: s.n + 1 })) })); z.subscribe((s, o) => p([o.n, s.n])); z.getState().inc(); z.getState().inc();
p(Object.keys(solid).length > 20);
