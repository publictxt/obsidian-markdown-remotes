// Peeking at sources, from the vault (docs/features/check.md#peek): the Obsidian side of peek.ts.

import type { App } from 'obsidian';
import { eachOf, type Peek } from '../../core/check/peek.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import type { MarkdownRemotesData } from '../../settings.ts';
import { errorText, vaultHost } from '../remote/vault-host.ts';

/** How many sources are asked at once: each is a short wait on the network. */
const AT_ONCE = 4;

/** Peeks at `follows`, giving each answer to `found` as it comes. A source that can't be asked is an answer too. */
export async function peekAt(app: App, data: MarkdownRemotesData, follows: readonly Follow[], found: (url: string, peek: Peek) => void): Promise<void> {
	const host = vaultHost(app, data);
	await eachOf(follows, AT_ONCE, async ({ url, branch }) => {
		let peek: Peek;
		try {
			peek = { commit: await host.peek(url, branch), error: null };
		} catch (e) {
			peek = { commit: null, error: errorText(e) };
		}
		found(url, peek);
	});
}
