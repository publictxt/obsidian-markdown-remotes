import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkedPages, pagesWithLinks } from '../src/core/copy/linked.ts';

const files = new Set(['wiki/index.md', 'wiki/a.md', 'wiki/sub/b.md', 'notes/c.md', 'v1.2.md', 'top.md', 'wiki/pic.png', 'wiki/pic.png.md', 'wiki/A b.md']);
const linked = (text: string) => linkedPages('wiki/index.md', text, files);

test('linkedPages: wikilinks and Markdown links, with .md or without', () => {
	assert.deepEqual(linked('[[a]] [[sub/b|B]] [c](../notes/c.md#h) [t](/top) [s](A%20b.md) ![[C]]'), ['wiki/a.md', 'wiki/sub/b.md', 'notes/c.md', 'top.md', 'wiki/A b.md']);
});

test('linkedPages: a name with a dot is a page; an attachment is not', () => {
	assert.deepEqual(linked('[[v1.2]] ![[pic.png]]'), ['v1.2.md']);
});

test('linkedPages: each once; not itself, the web, code, folders or what is not there', () => {
	assert.deepEqual(linked('[[a]] [a](a.md) [[index]] [[#h]] [w](https://x.com/a.md) `[[top]]` [f](sub/) [up](..) [[nope]]'), ['wiki/a.md']);
});

test('pagesWithLinks: what the vault lacks, the page first', () => {
	assert.deepEqual(pagesWithLinks('i.md', ['a.md', 'b.md'], new Set(['a.md'])), ['i.md', 'b.md']);
	assert.deepEqual(pagesWithLinks('i.md', ['a.md', 'b.md'], new Set(['i.md'])), ['a.md', 'b.md']);
});

test('pagesWithLinks: none when no linked page is left', () => {
	assert.deepEqual(pagesWithLinks('i.md', ['a.md'], new Set(['a.md'])), []);
	assert.deepEqual(pagesWithLinks('i.md', [], new Set()), []);
});
