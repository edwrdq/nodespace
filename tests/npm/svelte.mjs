// svelte's compiler: client and server code, scoped styles, warnings and errors
import { compile, compileModule, parse, preprocess, migrate, VERSION } from 'svelte/compiler';
const p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x));
p(VERSION);
const src = `<script>
  let { items = [], title } = $props();
  let count = $state(0);
  let double = $derived(count * 2);
  $effect(() => { console.log(count) });
  function add() { count += 1; items = [...items, count] }
</script>
<svelte:head><title>{title}</title></svelte:head>
<h1 class="big" class:odd={count % 2}>{title} {double}</h1>
{#if items.length > 2}<p>many</p>{:else if items.length}<p>few</p>{:else}<p>none</p>{/if}
<ul>{#each items as item, i (item)}<li style:color={i ? 'red' : 'blue'}>{i}: {item}</li>{/each}</ul>
{#await fetchIt() then v}{v}{:catch e}{e.message}{/await}
<button onclick={add} disabled={count > 5}>add</button>
<input bind:value={title}>
{#snippet row(x)}<b>{x}</b>{/snippet}{@render row(3)}{@html '<i>raw</i>'}
<style>h1.big { color: red } ul li:first-child > b { margin: 0 } .unused { x: y } :global(body) { padding: 0 }</style>`;
for (const generate of ['client', 'server']) { const r = compile(src, { filename: 'App.svelte', generate, dev: false }); p(r.js.code); p(r.css ? r.css.code : 'no css'); p(r.warnings.map(w => [w.code, w.message, w.start && w.start.line])); p(r.js.map.mappings.length) }
p(compile('<script>export let a; $: b = a * 2; let b;</script>{b}<slot name="x" {a}/>', { filename: 'Old.svelte' }).js.code);
p(compileModule('let n = $state([1]); export function f() { n.push(2); return n.length }', { filename: 'm.svelte.js' }).js.code);
for (const bad of ['{#if x}', '<div>{a b}</div>', '<script>let a = $state(); a = $state(1)</script>', '<p></b>', '{#each x}y{/each}{/if}']) try { compile(bad, { filename: 'bad.svelte' }); p('ok') } catch (e) { p([e.name, e.code, e.message, e.start && e.start.line, e.position]) }
p(parse('<a href="x{y}z">{@const q = 1}{q}</a>', { modern: true }).fragment.nodes[0].attributes[0]);
p((await preprocess('<script lang="ts">let a: number</script><style>b{}</style>', { script: ({ content, attributes }) => ({ code: content.replace(': number', '') + JSON.stringify(attributes) }), style: ({ content }) => ({ code: content.toUpperCase() }) })).code);
p(migrate('<script>export let a = 1; $: b = a + 1;</script><button on:click={() => a++}>{b}</button><slot />').code);
