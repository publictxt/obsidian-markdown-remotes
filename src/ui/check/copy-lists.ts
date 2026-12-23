// An open source's lists of copies in the check view: mirrors and forks changed upstream. Draws only.

import type { SourceCheck } from '../../core/check/check.ts';
import { updatablePaths } from '../../core/check/selection.ts';
import { mirrorActions, previewLink, rowAction, tickBox } from './file-rows.ts';
import { section } from './section.ts';
import type { SourceUi } from './source-ui.ts';
import { treeItem } from './tree.ts';

/** One row per upstream file whose mirror isn't what is at head, then a row per mirror note. */
export function mirrors(parent: HTMLElement, c: SourceCheck, ui: SourceUi): void {
	if (!c.mirrors.length) return;
	const el = section(parent, ui, 'mirrors', `Mirrors changed upstream (${c.mirrors.length})`, updatablePaths(c.mirrors));
	if (!el) return;
	for (const m of c.mirrors) {
		const inner = changedRow(el, m.path, m.status, ui);
		if (m.status === 'modified') mirrorActions(inner, m.path);
		else {
			rowAction(inner, 'unmirror', m.path, 'Remove', 'Stop mirroring: the mirror goes to the trash');
			rowAction(inner, 'fork', m.path, 'Fork', 'Keep it: the mirror moves into your notes, as your fork');
		}
		for (const note of m.notes) copyRow(el, note.path);
	}
}

/** One row per upstream file, then a row for its fork. */
export function forks(parent: HTMLElement, c: SourceCheck, ui: SourceUi): void {
	if (!c.forks.length) return;
	const el = section(parent, ui, 'forks', `Forks changed upstream (${c.forks.length})`, updatablePaths(c.forks));
	if (!el) return;
	for (const f of c.forks) {
		const inner = changedRow(el, f.path, f.status, ui);
		if (f.status === 'modified') rowAction(inner, 'compare', f.path, 'Compare', 'Compare your fork with upstream');
		else {
			rowAction(inner, 'detach', f.path, 'Detach', 'Make the note no longer a fork');
			rowAction(inner, 'keep-gone', f.path, 'Keep', 'Keep it as a fork, and stop listing this');
		}
		copyRow(el, f.fork.path);
	}
}

/**
 * A changed file's row, for its actions: what happened, then its name, which previews it at head
 * while it is upstream. Changed, it can be ticked, to update with the others ticked.
 */
function changedRow(el: HTMLElement, path: string, status: 'modified' | 'removed', ui: SourceUi): HTMLElement {
	const item = treeItem(el);
	const { inner } = item;
	if (status === 'modified') tickBox(item, 'select', path, ui.selected.has(path) ? 'all' : 'none');
	inner.createSpan({ cls: `markdown-remotes-status-${status}`, text: status === 'removed' ? 'gone upstream' : 'changed upstream' });
	inner.appendText(' ');
	if (status === 'modified') previewLink(inner, path, path);
	else inner.appendText(path);
	return inner;
}

/** A row under a changed file for one of its copies, which opens it. */
function copyRow(el: HTMLElement, path: string): HTMLElement {
	const { self, inner } = treeItem(el);
	self.addClass('markdown-remotes-copy');
	inner.createEl('a', { text: path, attr: { 'data-open': path } });
	return inner;
}
