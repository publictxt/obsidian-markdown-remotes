// Checking pages before they are written into the vault, and asking once (docs/features/copy-safety.md):
// the Obsidian side of risk.ts.

import type MarkdownRemotesPlugin from '../../main.ts';
import { copiedFromVault } from './copy.ts';
import type { CopyVerb } from '../dialogs.ts';
import { checkPages, type PageText } from '../../core/copy/risk.ts';

/** What to write of a batch, once checked: pages left out, pages to wrap for review, and those that load from the web. */
export interface CopyPlan {
	skip: Set<string>;
	skippedText: string | null;
	review: Set<string>;
	web: string[];
}

export interface CheckOptions {
	/** Already checked, where its alert was on screen (the Preview and Upstream views): nothing is asked. */
	checked?: boolean;
	/** **Fork for review** is offered. */
	review?: boolean;
	/** Previews a page; when given, the question offers it, and it cancels the batch. */
	preview?: (path: string) => void;
}

/**
 * Checks `pages` and, when any holds content that runs, asks once what to write. `null`: write
 * nothing, cancelled or previewing instead.
 */
export async function checkBeforeCopy(plugin: MarkdownRemotesPlugin, verb: CopyVerb, pages: readonly PageText[], o: CheckOptions = {}): Promise<CopyPlan | null> {
	const origin = pages.length ? await plugin.currentRepo() : null;
	const { blocked: skip, risky, web } = checkPages(pages, (text) => copiedFromVault(origin, text));
	const messages: string[] = [];
	if (skip.size) messages.push(`Skipped pages forked or mirrored from this vault’s repository: ${[...skip].join(', ')}.`);
	const review = new Set<string>();
	if (!o.checked && risky.length) {
		const answer = await plugin.dialogs.askToCopy({ verb, total: pages.length - skip.size, risky, review: o.review === true, preview: o.preview !== undefined });
		if (!answer) return null;
		if (answer.to === 'preview') {
			o.preview?.(answer.path);
			return null;
		}
		if (answer.to === 'others') {
			for (const p of risky) skip.add(p.path);
			messages.push(`Skipped as you chose: ${risky.map((p) => p.path).join(', ')}.`);
		} else if (answer.to === 'review') {
			for (const p of risky) review.add(p.path);
		}
	}
	return { skip, skippedText: messages.join('\n') || null, review, web };
}
