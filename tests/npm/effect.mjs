// shims
import { Effect, Schema, Stream, Result, Option, Context, Layer, Duration, HashMap, Schedule } from 'effect';
const p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x));
for (const f of [
 async () => Effect.runPromise(Effect.gen(function* () { const x = yield* Effect.succeed(1); yield* Effect.sleep('10 millis'); const y = yield* Effect.all([Effect.succeed(2), Effect.promise(async () => 3)], { concurrency: 2 }); return [x, y] })),
 async () => Effect.runPromise(Effect.result(Effect.fail('bad'))),
 async () => String(await Effect.runPromiseExit(Effect.die('x'))),
 async () => { const S = Schema.Struct({ n: Schema.NumberFromString, o: Schema.optional(Schema.String) }); return Schema.decodeUnknownSync(S)({ n: '12' }) },
 async () => { const S = Schema.Struct({ n: Schema.Number }); try { Schema.decodeUnknownSync(S)({ n: 'x' }) } catch (e) { return e.message } },
 async () => Effect.runPromise(Stream.range(1, 10).pipe(Stream.filter(x => x % 2 == 0), Stream.map(x => x * x), Stream.runCollect)),
 async () => String(Duration.format(Duration.millis(123456))), async () => [...HashMap.make(['a', 1], ['b', 2])],
 async () => Effect.runPromise(Effect.catch(Effect.fail(3), e => Effect.succeed(e + 1)))]) p(await f().catch(e => 'ERR ' + e.message));
