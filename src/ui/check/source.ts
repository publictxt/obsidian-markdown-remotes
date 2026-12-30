// One source in the check view: its row, then, when open, its folder's buttons, an error or
// "nothing new", the toolbar, the filter and the lists (docs/features/check.md). Draws only: clicks
// are the view's. An element says what a click on it does with `data-open` (a note to open) or
// `data-action`; the source it belongs to is the nearest `data-source` (the source's key).

import { hasNews, staleMirrors, type NewReason } from '../../core/check/check.ts';
import type { InboxRow } from '../../core/check/inbox.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import type { SourceResult } from '../../vault/check/check.ts';
import type { TagsState } from '../../vault/tags/tags.ts';
import { forks, mirrors } from './copy-lists.ts';
import { allFiles, changes, otherChanges } from './file-lists.ts';
import type { Drawing } from './file-rows.ts';
import { renderFilter } from './filter-panel.ts';
import { answered, narrowed } from './filter-ui.ts';
import { sourceRow, type SourceOffers } from './source-row.ts';
import type { SourceUi } from './source-ui.ts';
import { folderActions, sourceActions } from './toolbar.ts';

const REASON: Record<NewReason, string> = {
	'first-check': 'First check: every file is listed. Mark as seen to start from here.',
	'history-rewritten': 'History was rewritten since you last looked: every file is listed.',
};

/**
 * For a hosted source with a local copy, the same finding has a likelier cause: what was last
 * seen came from the other one (an unpushed commit, or a remote ahead of the copy).
 */
const COPY_REWRITTEN = 'This head doesn\'t follow the commit you last saw: the local copy and the remote are likely at different commits, or history was rewritten. Every file is listed.';

/** Why every file is listed, if it is. `copy`: the source has a local copy. */
function reasonText(reason: NewReason | null, copy: boolean): string | null {
	if (reason === 'history-rewritten' && copy) return COPY_REWRITTEN;
	return reason ? REASON[reason] : null;
}

/** Draws one source: its row, and what its check found when `open`. */
export function renderSource(parent: HTMLElement, row: InboxRow<Follow, SourceResult>, open: boolean, ui: SourceUi, offers: SourceOffers, tags: TagsState): void {
	const source = parent.createDiv({ cls: 'markdown-remotes-source', attr: { 'data-source': row.follow.url } });
	source.toggleClass('is-expanded', open);
	const r = row.result;
	const el = sourceRow(source, row, open, offers);
	if (!r || !el) return;
	const toolbar = el.createDiv({ cls: 'markdown-remotes-actions markdown-remotes-source-tools' });
	folderActions(toolbar, row.follow, offers);

	if (r.error !== null) {
		el.createEl('p', { cls: 'markdown-remotes-error', text: r.error });
		return;
	}
	const c = r.check;
	const d: Drawing = {
		c, ui, wikiFolders: r.wikiFolders,
		staleMirrors: new Set(staleMirrors(c)),
		unsettled: new Set(c.forks.map((f) => f.path)),
		reason: reasonText(c.reason, offers.from !== null),
	};
	if (!hasNews(c)) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'Nothing new since you last looked.' });
	const shown = narrowed(c, ui.filter, tags);
	const found = answered(ui.filter, tags);
	sourceActions(toolbar, c, ui, shown);
	if (c.files.length) renderFilter(el, ui.filter, c, tags, r.follow.followTags);
	changes(el, { ...d, c: shown }, c, found);
	otherChanges(el, { ...d, c: shown }, c, found);
	mirrors(el, c, ui);
	forks(el, c, ui);
	allFiles(el, { ...d, c: shown }, c.files.length, found);
}
