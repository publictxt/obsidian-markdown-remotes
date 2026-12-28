import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localOriginal, vaultSource, returningPagesToSkip, vaultOrigin } from '../src/core/copy/origin.ts';
import { checkPages } from '../src/core/copy/risk.ts';

const repo = 'https://github.com/team/wiki';

test('vault origin is lazy and shared by concurrent and later requests', async () => {
	const calls: unknown[] = [];
	const origin = vaultOrigin(async (args, dir) => {
		calls.push([args, dir]);
		return { code: 0, stdout: 'git@github.com:team/wiki.git\n', stderr: '' };
	}, '/vault');
	assert.equal(calls.length, 0);
	assert.deepEqual(await Promise.all([origin(), origin()]), [repo, repo]);
	assert.equal(await origin(), repo);
	assert.deepEqual(calls, [[['remote', 'get-url', 'origin'], '/vault']]);
});

test('missing git, no origin or a local URL leaves copying available', async () => {
	let calls = 0;
	const missing = vaultOrigin(async () => { calls++; throw new Error('no git'); }, '/vault');
	assert.equal(await missing(), null);
	assert.equal(await missing(), null);
	assert.equal(calls, 1);
	for (const result of [{ code: 2, stdout: '' }, { code: 0, stdout: '/local/wiki' }]) {
		assert.equal(await vaultOrigin(async () => ({ ...result, stderr: '' }), '/vault')(), null);
	}
	assert.equal(vaultSource(null, { fork_repo: repo }), null);
});

test('either repository field identifies a returning copy, regardless of folder or remote name', () => {
	assert.ok(vaultSource(repo, { fork_repo: repo + '.git' }));
	assert.ok(vaultSource(repo, { fork_repo: 'other', mirror_repo: 'git@github.com:team/wiki.git' }));
	assert.equal(vaultSource(repo, { mirror_remote: 'wiki', fork_repo: 'https://github.com/other/wiki' }), null);
	assert.equal(vaultSource(repo, { fork_repo: [repo] }), null);
	assert.equal(vaultSource(repo, null), null);
});

const pages = [
	{ path: 'Moved.md', text: '<% x %>' },
	{ path: 'Community/wiki/Other.md', text: '<% y %>' },
];
const returning = (text: string) => text === '<% x %>';

test('no returning pages means no confirmation', async () => {
	const skip = await returningPagesToSkip(pages, () => false, async () => assert.fail('unexpected question'));
	assert.equal(skip?.size, 0);
});

test('cancel or close stops the entire operation, including mixed selections', async () => {
	for (const answer of ['cancel', null] as const) {
		assert.equal(await returningPagesToSkip(pages, returning, async () => answer), null);
	}
});

test('only the returning pages are offered for inclusion, on every attempt', async () => {
	const questions: string[][] = [];
	for (const answer of ['include', 'skip'] as const) {
		const skip = await returningPagesToSkip(pages, returning, async (paths) => {
			questions.push(paths);
			return answer;
		});
		assert.ok(skip);
		const result = checkPages(pages.filter((page) => !skip.has(page.path)));
		assert.deepEqual(result.risky.map((p) => p.path), answer === 'include' ? ['Moved.md', 'Community/wiki/Other.md'] : ['Community/wiki/Other.md']);
	}
	assert.deepEqual(questions, [['Moved.md'], ['Moved.md']]);
});

test('compare uses the path paired with the matching repository', () => {
	const front = { fork_repo: 'https://github.com/other/wiki', fork_path: 'Other.md', mirror_repo: repo, mirror_path: 'Notes/Original.md' };
	assert.deepEqual(localOriginal(repo, front, '.obsidian'), { path: 'Notes/Original.md' });
	assert.deepEqual(localOriginal(repo, { fork_repo: repo, fork_path: 'A.md' }, '.obsidian'), { path: 'A.md' });
	assert.equal(localOriginal(null, front, '.obsidian'), null);
	assert.equal(localOriginal(repo, { fork_repo: front.fork_repo, fork_path: 'A.md' }, '.obsidian'), null);
});

test('unsafe or absent paths preserve the warning without offering a local file', () => {
	for (const path of [undefined, 42, '../Private.md', '.hidden/A.md', 'Settings/A.md', '/A.md', 'A.png', 'a\\b.md']) {
		assert.deepEqual(localOriginal(repo, { mirror_repo: repo, mirror_path: path }, 'Settings'), { path: null });
	}
});
