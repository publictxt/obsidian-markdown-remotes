// An open source's lists of upstream files in the check view: what's new, other changes and all
// files. Draws only.

import { isUpToDate, type SourceCheck } from '../../core/check/check.ts';
import { changesIn } from '../../core/check/selection.ts';
import type { Change } from '../../core/remote/host.ts';
import { folderRows, type Drawing } from './file-rows.ts';
import { listed } from './listed-files.ts';
import { section } from './section.ts';

/**
 * What changed, those the filter lets through (`all`: the check without it). With followed
 * tags, those that match, then the others, folded.
 */
export function changes(parent: HTMLElement, d: Drawing, all: SourceCheck, found: boolean): void {
	const { c } = d;
	if (!all.changes.length) return;
	const [n, total] = [changesIn(c, 'new').length, changesIn(all, 'new').length];
	const el = section(parent, d.ui, 'new', `What's new (${counted(n, total, found)}${upToDateText(c, changesIn(c, 'new'))})`);
	if (!el) return;
	if (d.reason) el.createEl('p', { cls: 'markdown-remotes-quiet', text: d.reason });
	if (!total) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'Nothing new with your followed tags.' });
	else if (found && !n) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'No pages match.' });
	folderRows(el, listed(c, 'new').tree, d, 'new');
}

/** The changes that don't match the followed tags, folded: **Mark as seen** covers them too. */
export function otherChanges(el: HTMLElement, d: Drawing, all: SourceCheck, found: boolean): void {
	const total = changesIn(all, 'other').length;
	if (!total) return;
	const shown = changesIn(d.c, 'other');
	const body = section(el, d.ui, 'other', `Other changes (${counted(shown.length, total, found)}${upToDateText(d.c, shown)})`);
	if (body) folderRows(body, listed(d.c, 'other').tree, d, 'other');
}

/**
 * Every file at head, as a tree, when the user asked for it: to fork what was seen long ago. Those
 * the filter lets through, when one is set; `total` is how many there are without it.
 */
export function allFiles(parent: HTMLElement, d: Drawing, total: number, found: boolean): void {
	const { c, ui } = d;
	if (!ui.browse) return;
	const el = section(parent, ui, 'all', `All files (${counted(c.files.length, total, found)})`);
	if (!el) return;
	if (!total) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'No files at head.' });
	else if (found && !c.files.length) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'No pages match.' });
	folderRows(el, listed(c, 'all').tree, d, 'all');
}

/** ", 2 up to date" when some of `changes` are dealt with (`isUpToDate`), else nothing. */
function upToDateText(c: SourceCheck, changes: readonly Change[]): string {
	const n = changes.filter((ch) => isUpToDate(c, ch)).length;
	return n ? `, ${n} up to date` : '';
}

/** `n`, or "n of total" once the filter has an answer (`found`). */
function counted(n: number, total: number, found: boolean): string {
	return found ? `${n} of ${total}` : String(total);
}
