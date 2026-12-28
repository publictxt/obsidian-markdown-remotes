// Checking pages before they are written into the vault, and asking once (docs/features/copy-safety.md):
// the Obsidian side of risk.ts.

import type MarkdownRemotesPlugin from '../../main.ts';
import { copiedFromVault } from './copy.ts';
import { returningPagesToSkip } from '../../core/copy/origin.ts';
import type { Choice, CopyVerb, Dialogs } from '../dialogs.ts';
import { checkPages, type PageText } from '../../core/copy/risk.ts';

/** What to write of a batch, once checked: pages left out, pages to wrap for review, and those that load from the web. */
export interface CopyPlan {
	skip: Set<string>;
	skippedText: string | null;
	review: Set<string>;
	web: string[];
}

export interface CheckOptions {
	/** Includes local mirrors being moved to forks, which aren't in the upstream batch. */
	total?: number;
	/** Preview or Upstream already showed the content alert. Origin confirmation still applies. */
	checked?: boolean;
	/** **Fork for review** is offered. */
	review?: boolean;
	/** Previews a page; when given, the question offers it, and it cancels the batch. */
	preview?: (path: string) => void;
}

function askToReturn(dialogs: Dialogs, paths: string[], total: number, update: boolean) {
	const others = total - paths.length;
	const subject = paths.length === 1 ? 'This page was' : `${paths.length} pages were`;
	const action = update ? 'Update' : 'Copy';
	const title = update ? 'Update from a copy of your own work?' : 'Copy back to the original repository?';
	const risk = update ? 'Updating can overwrite your notes and create circular updates.' : 'Copying back can create duplicates or circular updates.';
	const message = `${subject} forked or mirrored from this vault’s repository. ${risk} Affected files: ${paths.join(', ')}.`;
	const choices: Choice<'cancel' | 'skip' | 'include'>[] = [];
	if (others) choices.push({ id: 'skip', text: `${action} ${others} other ${others === 1 ? 'page' : 'pages'}`, focus: true });
	choices.push({ id: 'cancel', text: 'Cancel', focus: !others });
	choices.push({ id: 'include', text: others ? 'Include anyway' : `${action} anyway`, destructive: true });
	return dialogs.choose(title, message, choices);
}

/**
 * Checks `pages` and, when any holds content that runs, asks once what to write. `null`: write
 * nothing, cancelled or previewing instead.
 */
export async function checkBeforeCopy(plugin: MarkdownRemotesPlugin, verb: CopyVerb, pages: readonly PageText[], o: CheckOptions = {}): Promise<CopyPlan | null> {
	const origin = pages.length ? await plugin.currentRepo() : null;
	const skip = await returningPagesToSkip(pages, (text) => copiedFromVault(origin, text),
		(paths) => askToReturn(plugin.dialogs, paths, o.total ?? pages.length, verb === 'Update'));
	if (!skip) return null;
	// Including a returning page never bypasses the separate content check.
	const { risky, web } = checkPages(pages.filter((p) => !skip.has(p.path)));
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
