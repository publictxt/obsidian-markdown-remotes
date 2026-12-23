// The check view's list of sources: groups, finding one, and which are open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SourceCheck } from '../src/core/check/check.ts';
import { groupOf, inbox, toggleOpen, type FoundGroup } from '../src/core/check/inbox.ts';

const check = (over: Partial<SourceCheck> = {}): SourceCheck => ({
	url: 'https://example.com/a/b',
	head: { branch: 'main', commit: 'c'.repeat(40), tree: 't'.repeat(40) },
	changes: [],
	reason: null,
	followed: null,
	mirrors: [],
	mirrored: new Map(),
	forks: [],
	forked: new Map(),
	files: [],
	...over,
});
const changes: SourceCheck['changes'] = [{ path: 'a.md', status: 'modified', from: null }];
const mirrors: SourceCheck['mirrors'] = [{ path: 'm.md', status: 'modified', blob: 'b'.repeat(40), notes: [] }];

test('groupOf: an error or copies changed upstream need you, before pages to read', () => {
	assert.equal(groupOf(null), 'needs');
	assert.equal(groupOf(check({ mirrors, changes })), 'needs');
	assert.equal(groupOf(check({ changes })), 'new');
	assert.equal(groupOf(check()), 'quiet');
});

test('groupOf: up to date changes, and those without a followed tag, are quiet', () => {
	assert.equal(groupOf(check({ changes, mirrored: new Map([['a.md', 'community/a.md']]) })), 'quiet');
	assert.equal(groupOf(check({ changes, followed: new Set() })), 'quiet');
	assert.equal(groupOf(check({ changes, followed: new Set(['a.md']) })), 'new');
});

const follows = ['garden', 'My Notes', 'recipes', 'wiki'].map((name) => ({ name, url: `local:${name}` }));
const results = new Map<string, { group: FoundGroup }>([['local:garden', { group: 'quiet' }], ['local:recipes', { group: 'needs' }], ['local:unfollowed', { group: 'new' }]]);
const names = (find?: string) => inbox(follows, results, () => false, find).map((g) => [g.group, g.rows.map((r) => r.follow.name)]);

test('inbox: every followed source in its group, in order; empty groups and unfollowed results left out', () => {
	assert.deepEqual(names(), [['needs', ['recipes']], ['quiet', ['garden']], ['unchecked', ['My Notes', 'wiki']]]);
	assert.deepEqual(inbox(follows, new Map(), () => false).map((g) => [g.group, g.rows.length]), [['unchecked', 4]]);
});

test('inbox: new commits lift a source out of the groups with nothing to do, not out of the others', () => {
	const moved = new Set(['garden', 'recipes', 'wiki']);
	assert.deepEqual(inbox(follows, results, (f) => moved.has(f.name)).map((g) => [g.group, g.rows.map((r) => r.follow.name)]), [['needs', ['recipes']], ['moved', ['garden', 'wiki']], ['unchecked', ['My Notes']]]);
});

test('inbox: finds sources by the words in their name', () => {
	assert.deepEqual(names('  notes MY '), [['unchecked', ['My Notes']]]);
	assert.deepEqual(names('nothing'), []);
	assert.equal(names('  ').length, 3);
});

test('toggleOpen: one source at a time, unless the others are kept', () => {
	assert.deepEqual([...toggleOpen(new Set(['a']), 'b', false)], ['b']);
	assert.deepEqual([...toggleOpen(new Set(['a']), 'b', true)], ['a', 'b']);
	assert.deepEqual([...toggleOpen(new Set(['a', 'b']), 'b', false)], ['a']);
});
