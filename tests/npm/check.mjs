// shims
import * as fc from 'fast-check'; import { faker } from '@faker-js/faker'; import { Eta } from 'eta/core';
const p = x => console.log(typeof x === "string" ? x : JSON.stringify(x));
p([...await fc.sample(fc.array(fc.integer()), { seed: 42, numRuns: 5 })]); p([...await fc.sample(fc.record({ a: fc.string(), b: fc.option(fc.double()), c: fc.oneof(fc.boolean(), fc.bigInt().map(String)) }), { seed: 7, numRuns: 6 })]);
faker.seed(123); p([faker.person.fullName(), faker.internet.email(), faker.lorem.sentence(), faker.finance.iban(), faker.location.city(), faker.string.uuid(), faker.color.rgb(), faker.number.float({ max: 5 }), faker.helpers.shuffle([1, 2, 3, 4, 5]), faker.date.between({ from: '2020-01-01', to: '2021-01-01' })]);
const eta = new Eta(); p(eta.renderString('Hi <%= it.n %> <% for (const x of it.l) { %>[<%~ x %>]<% } %>', { n: '<b>', l: ['<i>', 2] }));
const last = e => p(e.message.split('\n').slice(0, 4).join('|'));
try { await fc.assert(fc.property(fc.array(fc.nat()), a => a.length < 4 || a[2] < 50), { seed: 3 }) } catch (e) { last(e) }
try { await fc.assert(fc.asyncProperty(fc.string(), fc.date(), async (s, d) => { await null; return s.length < 5 || d.getTime() % 2 === 0 }), { seed: 9 }) } catch (e) { last(e) }
