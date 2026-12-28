import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromVault, vaultOrigin } from '../src/core/copy/origin.ts';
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
	assert.equal(fromVault(null, { fork_repo: repo }), false);
});

test('either repository field identifies a returning copy, regardless of folder or remote name', () => {
	assert.ok(fromVault(repo, { fork_repo: repo + '.git' }));
	assert.ok(fromVault(repo, { fork_repo: 'other', mirror_repo: 'git@github.com:team/wiki.git' }));
	assert.equal(fromVault(repo, { mirror_remote: 'wiki', fork_repo: 'https://github.com/other/wiki' }), false);
	assert.equal(fromVault(repo, { fork_repo: [repo] }), false);
	assert.equal(fromVault(repo, null), false);
});

test('mixed selections skip returning pages before the risk prompt', () => {
	const result = checkPages([
		{ path: 'Moved.md', text: '<% x %>' },
		{ path: 'Community/wiki/Other.md', text: '<% y %>' },
	], (text) => text === '<% x %>');
	assert.deepEqual([...result.blocked], ['Moved.md']);
	assert.deepEqual(result.risky.map((p) => p.path), ['Community/wiki/Other.md']);
});
