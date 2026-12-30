// The check view's filter over a check: what it leaves, and the ticks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SourceCheck } from '../src/core/check/check.ts';
import { forkableByFolder, forkableUnder, selectedPaths } from '../src/core/check/selection.ts';
import { matchTags } from '../src/core/tags/filter.ts';
import type { TagsState } from '../src/vault/tags/tags.ts';
import { folderOpen, newSourceUi, setListsOpen } from '../src/ui/check/source-ui.ts';
import { answered, filterAction, filtering, narrowed, needsTags, newFilterUi } from '../src/ui/check/filter-ui.ts';

const PAGES = { 'w/a.md': ['dev'], 'w/b.md': ['books'], 'n/c.md': ['dev', 'books'], 'n/d.md': [] };
const check: SourceCheck = {
	url: 'https://example.com/a/b',
	head: { branch: 'main', commit: 'c'.repeat(40), tree: 't'.repeat(40) },
	changes: [{ path: 'w/b.md', status: 'modified', from: null }],
	reason: null,
	followed: null,
	mirrors: [],
	mirrored: new Map(),
	forks: [],
	forked: new Map(),
	files: [...Object.keys(PAGES), 'pic.png'].sort(),
};
const ready: TagsState = { state: 'ready', unread: 0, pages: new Map(Object.entries(PAGES).map(([p, t]) => [p, matchTags(t)])) };
const on = (tag: string) => {
	const ui = newFilterUi();
	filterAction(ui, 'filter', undefined);
	filterAction(ui, 'filter-tags', undefined);
	filterAction(ui, 'tag-include', tag);
	return ui;
};

test('nothing is left out until a tag is set, or while the filter is hidden', () => {
	const ui = newFilterUi();
	assert.equal(narrowed(check, ui, ready), check);
	filterAction(ui, 'filter', undefined);
	assert.equal(narrowed(check, ui, ready), check);
	filterAction(ui, 'filter-tags', undefined);
	filterAction(ui, 'tag-include', 'dev');
	assert.deepEqual(narrowed(check, ui, ready).files, ['n/c.md', 'w/a.md']);
	filterAction(ui, 'filter', undefined);
	assert.equal(narrowed(check, ui, ready), check);
	filterAction(ui, 'filter', undefined);
	assert.ok(filtering(ui));
	filterAction(ui, 'tag-clear', undefined);
	assert.equal(narrowed(check, ui, ready), check);
});

test('the same answer, not a new one, until the check, the tags or the filter change', () => {
	const ui = on('dev');
	const one = narrowed(check, ui, ready);
	assert.equal(narrowed(check, ui, ready), one);
	filterAction(ui, 'tag-mode', undefined);
	assert.notEqual(narrowed(check, ui, ready), one);
	// Acknowledged: another check, of the same files.
	assert.deepEqual(narrowed({ ...check, changes: [] }, ui, ready).changes, []);
});

test('while tags are being read, a set filter shows no files', () => {
	assert.deepEqual(narrowed(check, on('dev'), { state: 'reading', done: 0, total: 1 }).files, []);
	assert.deepEqual(narrowed(check, on('dev'), { state: 'reading', done: 0, total: 1 }).changes, []);
	assert.deepEqual(narrowed(check, on('dev'), { state: 'error', message: 'x' }).files, []);
});

test('a folder\'s tick box covers the files shown; hidden ticks stay', () => {
	const shown = narrowed(check, on('dev'), ready);
	assert.deepEqual(forkableUnder(shown, 'w', 'all'), ['w/a.md']);
	assert.deepEqual([...forkableByFolder(shown, 'all').keys()].sort(), ['n', 'w']);
	const ticks = new Set(['w/a.md', 'n/d.md', 'w/b.md']);
	assert.deepEqual(selectedPaths(check, ticks).sort(), ['n/d.md', 'w/a.md', 'w/b.md']);
	// w/b.md is hidden in what's new as well.
	assert.deepEqual(selectedPaths(shown, ticks).sort(), ['w/a.md']);
});

test('what\'s new keeps removals and pages it couldn\'t read; other files go', () => {
	const news: SourceCheck = {
		...check,
		changes: [
			{ path: 'w/a.md', status: 'modified', from: null },
			{ path: 'w/b.md', status: 'added', from: null },
			{ path: 'n/c.md', status: 'renamed', from: 'n/old.md' },
			{ path: 'w/gone.md', status: 'removed', from: null },
			{ path: 'w/unread.md', status: 'added', from: null },
			{ path: 'pic.png', status: 'added', from: null },
		],
	};
	assert.deepEqual(narrowed(news, on('dev'), ready).changes.map((ch) => ch.path), ['w/a.md', 'n/c.md', 'w/gone.md', 'w/unread.md']);
	// Not read yet: only removals.
	assert.deepEqual(narrowed(news, on('dev'), { state: 'reading', done: 0, total: 1 }).changes.map((ch) => ch.path), ['w/gone.md']);
});

test('folders in all files start closed, filter or not, until the user opens them', () => {
	const ui = newSourceUi();
	assert.equal(folderOpen(check, ui, 'w', 'all'), false);
	ui.filter = on('dev');
	assert.equal(folderOpen(narrowed(check, ui.filter, ready), ui, 'w', 'all'), false);
	ui.folders.all.set('w', true);
	assert.equal(folderOpen(narrowed(check, ui.filter, ready), ui, 'w', 'all'), true);
});

test('folders are kept per list: one in what\'s new and other changes opens and closes apart', () => {
	const ui = newSourceUi();
	assert.equal(folderOpen(check, ui, 'w', 'new'), true);
	assert.equal(folderOpen(check, ui, 'w', 'other'), true);
	ui.folders.other.set('w', false);
	assert.equal(folderOpen(check, ui, 'w', 'new'), true);
	assert.equal(folderOpen(check, ui, 'w', 'other'), false);
	});

test('sections start open except other changes and are independent per source', () => {
	const ui = newSourceUi();
	assert.deepEqual(ui.sections, { new: true, other: false, mirrors: true, forks: true, all: true });
	ui.sections.new = false;
	ui.sections.other = true;
	assert.equal(ui.sections.mirrors, true);
	assert.deepEqual(newSourceUi().sections, { new: true, other: false, mirrors: true, forks: true, all: true });
});

test('a followed combo sets the filter to it, and selected again clears it', () => {
	const ui = newFilterUi();
	filterAction(ui, 'tag-combo', 'Dev -old');
	assert.deepEqual([[...ui.tags.include], [...ui.tags.exclude], ui.tags.mode], [['dev'], ['old'], 'all']);
	filterAction(ui, 'tag-combo', 'dev -old');
	assert.equal(filtering({ ...ui, open: true, tagsOpen: true }), false);
});

const copied: SourceCheck = { ...check, mirrored: new Map([['w/a.md', 'm/a.md']]), forked: new Map([['n/c.md', 'f/c.md'], ['w/b.md', 'f/b.md']]) };
const showing = (copies: string, tag?: string) => {
	const ui = tag === undefined ? newFilterUi() : on(tag);
	if (tag === undefined) filterAction(ui, 'filter', undefined);
	filterAction(ui, 'filter-copies', copies);
	return ui;
};

test('copies: mirrored, forked or neither, in what\'s new and all files; all leaves nothing out', () => {
	assert.deepEqual(narrowed(copied, showing('mirrored'), ready).files, ['w/a.md']);
	assert.deepEqual(narrowed(copied, showing('forked'), ready).files, ['n/c.md', 'w/b.md']);
	assert.deepEqual(narrowed(copied, showing('forked'), ready).changes.map((ch) => ch.path), ['w/b.md']);
	assert.deepEqual(narrowed(copied, showing('neither'), ready).files, ['n/d.md', 'pic.png']);
	assert.equal(narrowed(copied, showing('all'), ready), copied);
	assert.equal(showing('nonsense').copies, 'all');
});

test('copies don\'t wait for tags; with a tag set, both narrow', () => {
	const reading: TagsState = { state: 'reading', done: 0, total: 1 };
	assert.deepEqual(narrowed(copied, showing('forked'), reading).files, ['n/c.md', 'w/b.md']);
	assert.ok(answered(showing('forked'), reading));
	assert.ok(!answered(showing('forked', 'dev'), reading));
	assert.deepEqual(narrowed(copied, showing('forked', 'dev'), ready).files, ['n/c.md']);
});

const named = (name: string, tag?: string) => {
	const ui = showing('all', tag);
	filterAction(ui, 'filter-name', undefined);
	ui.name = name;
	return ui;
};

test('a name: every word, any case, in the file name and not its folder; spaces alone set nothing', () => {
	const files = ['notes/Plain Text.md', 'notes/text.png', 'text/Caf\u00e9.md'];
	const c: SourceCheck = { ...check, files, changes: files.map((path) => ({ path, status: 'removed' as const, from: null })) };
	const left = (name: string) => narrowed(c, named(name), ready).files;
	assert.deepEqual(left('TEXT'), ['notes/Plain Text.md', 'notes/text.png']);
	assert.deepEqual(left(' text  plain '), ['notes/Plain Text.md']);
	assert.deepEqual(left('.png'), ['notes/text.png']);
	assert.deepEqual(left('cafe\u0301'), ['text/Caf\u00e9.md']);
	assert.deepEqual(narrowed(c, named('png'), ready).changes.map((ch) => ch.path), ['notes/text.png']);
	assert.equal(narrowed(c, named('  '), ready), c);
});

test('a name doesn\'t wait for tags, narrows with them, and typing more is a new answer', () => {
	const reading: TagsState = { state: 'reading', done: 0, total: 1 };
	const ui = named('a');
	assert.ok(answered(ui, reading));
	assert.ok(!answered(named('a', 'dev'), reading));
	assert.deepEqual(narrowed(check, ui, reading).files, ['w/a.md']);
	ui.name = 'b';
	assert.deepEqual(narrowed(check, ui, reading).files, ['w/b.md']);
	assert.deepEqual(narrowed(check, named('c', 'dev'), ready).files, ['n/c.md']);
});

test('each part is hidden until asked for; hidden again, it is kept but leaves nothing out', () => {
	const ui = newFilterUi();
	filterAction(ui, 'filter', undefined);
	assert.ok(!ui.nameOpen && !needsTags(ui));
	const both = named('a', 'dev');
	assert.ok(needsTags(both));
	filterAction(both, 'filter-tags', undefined);
	assert.ok(!needsTags(both));
	filterAction(both, 'filter-name', undefined);
	assert.equal(narrowed(check, both, ready), check);
	filterAction(both, 'filter-name', undefined);
	assert.deepEqual(narrowed(check, both, ready).files, ['w/a.md']);
});

test('expand and collapse reach nested folders in both change lists and leave hidden all files alone', () => {
	const ui = newSourceUi();
	const shown: SourceCheck = {
		...check,
		changes: [...check.changes, { path: 'w/sub/deep/a.md', status: 'added', from: null }, { path: 'n/c.md', status: 'modified', from: null }],
		followed: new Set(['w/b.md', 'w/sub/deep/a.md']),
	};
	ui.folders.new.set('w', false);
	ui.selected.add('w/b.md');
	setListsOpen(shown, ui, true);
	assert.deepEqual([...ui.folders.new], [['w', true], ['w/sub/deep', true]]);
	assert.equal(ui.folders.other.get('n'), true);
	assert.equal(ui.sections.other, true);
	assert.equal(ui.browse, false);
	assert.equal(ui.folders.all.size, 0);
	setListsOpen(shown, ui, false);
	assert.deepEqual([...ui.folders.new], [['w', false], ['w/sub/deep', false]]);
	assert.equal(ui.folders.other.get('n'), false);
	assert.deepEqual(ui.sections, { new: false, other: false, mirrors: false, forks: false, all: true });
	assert.deepEqual([...ui.selected], ['w/b.md']);
});

test('bulk expansion in all files respects the filter and subsequent manual toggles', () => {
	const ui = newSourceUi();
	ui.browse = true;
	ui.filter = on('books');
	const shown = narrowed({ ...check, files: ['w/b.md', 'n/d.md'] }, ui.filter, ready);
	setListsOpen(shown, ui, false);
	assert.equal(ui.sections.all, false);
	setListsOpen(shown, ui, true);
	assert.equal(ui.sections.all, true);
	assert.deepEqual([...ui.folders.all], [['w', true]]);
	ui.folders.all.set('w', false);
	assert.equal(folderOpen(shown, ui, 'w', 'all'), false);
});
