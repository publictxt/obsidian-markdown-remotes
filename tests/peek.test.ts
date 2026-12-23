import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { eachOf, peekNews } from '../src/core/check/peek.ts';

test('peekNews: against the commit known; none known, any is new; no peek, nothing to say', () => {
	assert.equal(peekNews({ commit: 'a', error: null }, 'a'), 'same');
	assert.equal(peekNews({ commit: 'b', error: null }, 'a'), 'moved');
	assert.equal(peekNews({ commit: 'a', error: null }, null), 'moved');
	assert.equal(peekNews({ commit: null, error: 'offline' }, 'a'), 'failed');
	assert.equal(peekNews(undefined, 'a'), null);
});

test('eachOf: every item once, in order, never more than the limit at a time', async () => {
	const started: number[] = [];
	let running = 0;
	let most = 0;
	await eachOf([1, 2, 3, 4, 5], 2, async (n) => {
		started.push(n);
		most = Math.max(most, ++running);
		await wait(2);
		running--;
	});
	assert.deepEqual(started, [1, 2, 3, 4, 5]);
	assert.equal(most, 2);
	await eachOf([], 2, () => Promise.reject(new Error('no items')));
});
