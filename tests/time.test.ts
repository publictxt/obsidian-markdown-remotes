import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago } from '../src/core/time.ts';

test('ago: the largest whole unit; just now under a minute, or ahead of the clock', () => {
	const now = new Date('2026-12-23T12:00:00Z');
	assert.equal(ago('2026-12-23T11:59:30Z', now), 'just now');
	assert.equal(ago('2026-12-23T12:05:00Z', now), 'just now');
	assert.equal(ago('2026-12-23T11:59:00Z', now), '1 minute ago');
	assert.equal(ago('2026-12-23T09:30:00Z', now), '2 hours ago');
	assert.equal(ago('2026-12-20T11:00:00Z', now), '3 days ago');
	assert.equal(ago('2026-12-01T12:00:00Z', now), '3 weeks ago');
});
