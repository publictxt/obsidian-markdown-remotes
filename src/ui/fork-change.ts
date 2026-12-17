// What the check view offers for an upstream file that changed under its forks
// (docs/features/fork-update.md).

import { Notice } from 'obsidian';
import type MarkdownRemotesPlugin from '../main.ts';
import type { ForkChange, SourceCheck } from '../core/check/check.ts';
import { compareChange } from '../vault/compare/compare.ts';
import { detach, keepGone } from '../vault/fork/update.ts';
import { errorText } from '../vault/remote/vault-host.ts';
import { ConfirmModal } from './confirm-modal.ts';

/** Compares it with the latest copy; or, gone, detaches or keeps its forks. */
export function actOnForkChange(plugin: MarkdownRemotesPlugin, action: 'compare' | 'detach' | 'keep-gone', c: SourceCheck, change: ForkChange): void {
	const { app } = plugin;
	const told = (job: Promise<void>) => job.catch((e: unknown) => void new Notice(errorText(e)));
	if (action === 'compare') void told(compareChange(app, c.url, c.head, change, change.copies[0]?.path));
	else if (action === 'keep-gone') void told(keepGone(plugin, c.url, change));
	else new ConfirmModal(app, 'Detach from upstream?', detachQuestion(change), 'Detach', () => told(detach(plugin, c.url, change))).open();
}

/** What detaching does, before it is done. */
function detachQuestion(change: ForkChange): string {
	const notes = change.copies.map((f) => f.path).join(', ');
	const stay = change.copies.length === 1 ? 'The note stays, as an ordinary note.' : 'The notes stay, as ordinary notes.';
	return `${change.path} is gone upstream. Detaching removes the fork_* keys from ${notes}. ${stay}`;
}
