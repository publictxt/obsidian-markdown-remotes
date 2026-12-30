import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wikiFolders } from '../src/core/check/wiki-folders.ts';
import { DEFAULT_DATA } from '../src/settings.ts';

const origin = 'https://github.com/team/wiki';
const files = new Map([['follows/garden.md', 'a'], ['follows/other.md', 'b'], ['community/garden/Page.md', 'c']]);
const unexpected = async (): Promise<Map<string, string>> => assert.fail('unexpected blob read');

test('the default community folder uses a matching follow filename before any guesses', async () => {
	const reads: string[][] = [];
	const folders = await wikiFolders(origin, 'vault', DEFAULT_DATA.communityFolder, files, async (blobs) => {
		reads.push(blobs);
		return new Map([['a', 'git@github.com:team/wiki.git'], ['b', 'https://github.com/team/other']]);
	}, (url) => ({ url }));
	assert.deepEqual(reads, [['a', 'b']]);
	assert.deepEqual(folders, ['community/garden']);
});

test('a follow folder override is relative to the configured community folder, including the root', async () => {
	for (const community of ['Shared/Repos', '']) {
		const path = community ? 'Shared/Repos/Custom/Wiki' : 'Custom/Wiki';
		const tree = new Map(files).set(path + '/Page.md', 'd');
		const result = await wikiFolders(origin, 'vault', community, tree, async () => new Map([['a', origin]]), (url) => ({ url, folder: 'Custom/Wiki' }));
		assert.deepEqual(result, [path]);
	}
});

test('skip follow reads without a hosted origin or a folder under the configured location', async () => {
	assert.deepEqual(await wikiFolders(null, 'vault', 'community', files, unexpected, JSON.parse), []);
	assert.deepEqual(await wikiFolders(origin, 'vault', 'Shared', files, unexpected, JSON.parse), []);
});

test('renamed repos and failed reads retain the name hints under the configured folder', async () => {
	const tree = new Map(files).set('Shared/old/Page.md', 'd');
	const previous = async () => new Map([['a', 'https://github.com/team/old']]);
	const failed = async (): Promise<Map<string, string>> => { throw new Error('unavailable'); };
	for (const read of [previous, failed]) {
		assert.deepEqual(await wikiFolders(origin, 'old', 'Shared', tree, read, (url) => ({ url })), ['Shared/team-wiki', 'Shared/wiki', 'Shared/old']);
	}
});
