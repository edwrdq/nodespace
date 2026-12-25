import * as A from '@asciidoctor/core';
const p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x)); p(Object.keys(A).length > 0);
const text = `= A Title
Ann Author <a@example.org>
v1.0, 2024-01-02
:toc:
:sectnums:

A preamble with *bold*, _italic_, \`mono\`, #mark#, H~2~O, E=mc^2^ and "\`quotes\`" -- (C) ...

== First
* one
** two
. a
. b

term:: definition

[source,js]
----
const a = 1 < 2; // <1>
----
<1> a callout

|===
|A |B

|1 |2
|===

[NOTE]
====
A note with a https://example.org[link] and footnote:[a foot].
====

.A quote
[quote, Someone, Somewhere]
____
Words
____

=== Deeper [[anchor]]
See <<anchor>>, image:x.png[pic], kbd:[Ctrl+C] and {doctitle}.

ifdef::foo[never]
ifndef::foo[always]
`;
const load = A.load || A.default.load, convert = A.convert || A.default.convert;
const d = await load(text, { safe: 'safe', attributes: { 'reproducible': '' } }); p(d.getDocumentTitle ? d.getDocumentTitle() : d.title);
p(await convert(text, { safe: 'safe', standalone: false })); p(await convert('a *b* c', { doctype: 'inline' })); p(await convert(text, { safe: 'safe', backend: 'docbook5' }));
