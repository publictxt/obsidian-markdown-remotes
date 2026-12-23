// One source in the check view: a header that opens and closes it, then an error, "nothing
// new", the filter, what's new, mirrors and forks; then all files, when asked for
// (docs/features/check.md). Draws only: clicks are
// the view's. An element says what a click on it does with `data-open` (a note to open) or
// `data-action`; the source it belongs to is the nearest `data-source` (the source's key).

import { setIcon } from 'obsidian';
import { hasNews, isUpToDate, staleMirrors, type NewReason, type SourceCheck } from '../../core/check/check.ts';
import type { Change } from '../../core/remote/host.ts';
import type { SourceResult } from '../../vault/check/check.ts';
import type { InboxRow } from '../../core/check/inbox.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import { ago } from '../../core/time.ts';
import { changesIn, selectedForks, selectedMirrors, selectedPaths, ticked, updatablePaths } from '../../core/check/selection.ts';
import { isLocalRepo } from '../../core/sources/repo-url.ts';
import type { CheckFrom } from '../../settings.ts';
import type { TagsState } from '../../vault/tags/tags.ts';
import { actionAttrs, setAction } from './actions.ts';
import { folderRows, listed, mirrorActions, previewLink, rowAction, tickBox, type Drawing } from './file-rows.ts';
import type { SourceUi } from './source-ui.ts';
import { filterButton, filtering, answered, narrowed, renderFilter } from './filter-panel.ts';
import { treeFlair, treeItem } from './tree.ts';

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

/** What a source offers besides what its check found. */
export interface SourceOffers {
	/** Where it is checked from, for a hosted source with a local copy; `null`: no choice. */
	from: CheckFrom | null;
	/** A check is running: the choice, and another check, wait. */
	busy: boolean;
	/** This source is the one being checked. */
	now: boolean;
	/** ISO datetime of its last check, in this session or before; `null`: never. */
	checkedAt: string | null;
}

export function renderSource(parent: HTMLElement, row: InboxRow<Follow, SourceResult>, open: boolean, ui: SourceUi, offers: SourceOffers, tags: TagsState): void {
	const source = parent.createDiv({ cls: 'markdown-remotes-source', attr: { 'data-source': row.follow.url } });
	const r = row.result;
	const el = header(source, row, open, offers);
	if (!r || !el) return;
	folderActions(el, row.follow, offers);

	if (r.error !== null) {
		el.createEl('p', { cls: 'markdown-remotes-error', text: r.error });
		return;
	}
	const c = r.check;
	const d: Drawing = {
		c, ui,
		staleMirrors: new Set(staleMirrors(c)),
		unsettled: new Set(c.forks.map((f) => f.path)),
		reason: reasonText(c.reason, offers.from !== null),
	};
	if (!hasNews(c)) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'Nothing new since you last looked.' });
	const shown = narrowed(c, ui.filter, tags);
	const found = answered(ui.filter, tags);
	actions(el, c, ui, shown);
	if (c.files.length) renderFilter(el, ui.filter, c, tags, r.follow.followTags);
	changes(el, { ...d, c: shown }, c, found);
	otherChanges(el, { ...d, c: shown }, c, found);
	mirrors(el, c, ui);
	forks(el, c, ui);
	allFiles(el, { ...d, c: shown }, c.files.length, found);
}

/** What can be done with the whole source: before the lists, which can be long. */
function actions(el: HTMLElement, c: SourceCheck, ui: SourceUi, shown: SourceCheck): void {
	const seeable = c.changes.length > 0 || c.reason !== null;
	const selected = selectedPaths(c, ui.selected).length;
	// Ticked, and left out by the filter.
	const hidden = selected - selectedPaths(shown, ui.selected).length;
	const count = hidden ? `${selected}, ${hidden} hidden` : String(selected);
	const forks = selectedForks(c, ui.selected).length;
	const stale = staleMirrors(c).length;
	const mirrorsTicked = selectedMirrors(c, ui.selected).length;
	const row = el.createDiv({ cls: 'markdown-remotes-actions' });
	// Seeing acknowledges every change, the hidden ones too: the button says so.
	const ack = filtering(ui.filter) && c.changes.length ? `Mark all ${c.changes.length} as seen` : 'Mark as seen';
	if (seeable) row.createEl('button', { text: ack, attr: actionAttrs('ack') });
	row.createEl('button', { text: ui.browse ? 'Hide all files' : 'Browse all files', attr: { ...actionAttrs('browse'), 'aria-label': 'Every file at head, whatever you have seen' } });
	if (c.files.length) filterButton(row, ui.filter);
	// Ticked mirrors narrow the update to them.
	if (mirrorsTicked) row.createEl('button', { text: `Update selected mirrors (${mirrorsTicked})`, attr: { ...actionAttrs('update-selected-mirrors'), 'aria-label': 'Overwrite each ticked mirror that changed upstream with what is upstream now. Edited ones are left.' } });
	else if (stale) row.createEl('button', { text: `Update mirrors (${stale})`, attr: { ...actionAttrs('update-mirrors'), 'aria-label': 'Overwrite each mirror with what is upstream now. Edited ones are left.' } });
	if (selected) row.createEl('button', { text: `Mirror selected (${count})`, cls: 'mod-cta', attr: { ...actionAttrs('mirror-selected'), 'aria-label': 'Copy them into the community folder, as upstream\'s' } });
	if (selected) row.createEl('button', { text: `Fork selected (${count})`, attr: { ...actionAttrs('fork-selected'), 'aria-label': 'Take them into your notes, as yours' } });
	if (forks) row.createEl('button', { text: `Update selected forks (${forks})`, attr: { ...actionAttrs('update-forks'), 'aria-label': 'Overwrite each ticked fork that changed upstream with what is upstream now. Edited ones are left.' } });
}

/** The source's row, which opens and closes it once checked. Returns where its details go, or `null` when closed. */
function header(source: HTMLElement, { follow, result }: InboxRow<Follow, SourceResult>, open: boolean, offers: SourceOffers): HTMLElement | null {
	const local = isLocalRepo(follow.url);
	const item = treeItem(source, result ? open : undefined);
	item.self.addClass('markdown-remotes-source-head');
	if (result) setAction(item.self, 'toggle-source');
	item.inner.createEl('a', { text: follow.name, attr: { 'data-open': follow.path, 'aria-label': local ? 'Local source' : follow.url } });
	if (result?.check) item.inner.createSpan({ cls: 'markdown-remotes-branch', text: ` · ${result.check.head.branch}` });
	const when = offers.checkedAt === null ? 'Never checked' : `Checked ${ago(offers.checkedAt, new Date())}`;
	treeFlair(item, offers.now ? 'Checking…' : result ? summary(result) : when);
	checkButton(item.self, follow.name, when, offers.busy);
	return item.children;
}

/** Where an open source is checked from, and committing its folder: kept off its row, so a long list stays one line each. */
function folderActions(el: HTMLElement, follow: Follow, offers: SourceOffers): void {
	const local = isLocalRepo(follow.url);
	if (!local && offers.from === null) return;
	const row = el.createDiv({ cls: 'markdown-remotes-actions' });
	if (offers.from !== null) {
		// Local or remote: chosen here, never for the user. Selecting one checks this source from there.
		const pick = row.createSpan({ cls: 'markdown-remotes-from' });
		const choice = (from: CheckFrom, text: string, label: string) =>
			pick.createEl('button', {
				text,
				cls: offers.from === from ? 'mod-cta' : '',
				attr: { ...actionAttrs(from === 'local' ? 'from-local' : 'from-remote'), 'aria-label': label, 'aria-pressed': String(offers.from === from), ...(offers.busy ? { disabled: 'true' } : {}) },
			});
		choice('local', 'Local', 'Check from the local copy on this computer');
		choice('remote', 'Remote', `Check from ${follow.url}`);
	}
	// For the folder being checked: a local source's, or a local copy while it is what is checked.
	// A copy checked from the remote would commit, and the check after show nothing of it.
	if (local || offers.from === 'local') {
		row.createEl('button', { text: 'Snapshot', attr: { ...actionAttrs('snapshot'), 'aria-label': local ? 'Commit what changed in this folder, then check again' : 'Commit what changed in the local copy, then check again' } });
	}
}

/** Checks this source alone. */
function checkButton(row: HTMLElement, name: string, when: string, busy: boolean): void {
	const button = row.createEl('button', { cls: 'clickable-icon', attr: { ...actionAttrs('check-source'), 'aria-label': `Check ${name}. ${when}.`, ...(busy ? { disabled: 'true' } : {}) } });
	setIcon(button, 'refresh-cw');
}

/** What a closed source still says: `New 4 · Other 3 · Mirrors 2 · Forks 1`; other changes only with followed tags, and only those not up to date. */
function summary(r: SourceResult): string {
	if (r.check === null) return 'Error';
	const counts: [string, number][] = [
		['New', news(r.check, 'new')],
		['Other', news(r.check, 'other')],
		['Mirrors', r.check.mirrors.length],
		['Forks', r.check.forks.length],
	];
	const parts = counts.filter(([, n]) => n > 0).map(([label, n]) => `${label} ${n}`);
	return parts.join(' · ') || 'Nothing new';
}

/** ", 2 up to date" when some of `changes` are dealt with (`isUpToDate`), else nothing. */
function upToDateText(c: SourceCheck, changes: readonly Change[]): string {
	const n = changes.filter((ch) => isUpToDate(c, ch)).length;
	return n ? `, ${n} up to date` : '';
}

/** How many changes in `list` aren't dealt with yet: a closed source counts only those. */
function news(c: SourceCheck, list: 'new' | 'other'): number {
	return changesIn(c, list).filter((ch) => !isUpToDate(c, ch)).length;
}

/** `n`, or "n of total" once the filter has an answer (`found`). */
function counted(n: number, total: number, found: boolean): string {
	return found ? `${n} of ${total}` : String(total);
}

/** A list's heading, which opens and closes it; with `tickable`, a tick box for those of its files. */
function section(parent: HTMLElement, ui: SourceUi, key: keyof SourceUi['sections'], title: string, tickable: readonly string[] = []): HTMLElement | null {
	const item = treeItem(parent, ui.sections[key]);
	setAction(item.self, 'toggle-section', key);
	item.self.addClass('markdown-remotes-section');
	item.inner.setText(title);
	if (tickable.length) tickBox(item, 'select-section', key, ticked(tickable, ui.selected), `Select all ${tickable.length}`);
	return item.children;
}

/**
 * What changed, those the filter lets through (`all`: the check without it). With followed
 * tags, those that match, then the others, folded.
 */
function changes(parent: HTMLElement, d: Drawing, all: SourceCheck, found: boolean): void {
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
function otherChanges(el: HTMLElement, d: Drawing, all: SourceCheck, found: boolean): void {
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
function allFiles(parent: HTMLElement, d: Drawing, total: number, found: boolean): void {
	const { c, ui } = d;
	if (!ui.browse) return;
	const el = section(parent, ui, 'all', `All files (${counted(c.files.length, total, found)})`);
	if (!el) return;
	if (!total) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'No files at head.' });
	else if (found && !c.files.length) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'No pages match.' });
	folderRows(el, listed(c, 'all').tree, d, 'all');
}

/** One row per upstream file whose mirror isn't what is at head, then a row per mirror note. */
function mirrors(parent: HTMLElement, c: SourceCheck, ui: SourceUi): void {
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

/** One row per upstream file, then a row for its fork. */
function forks(parent: HTMLElement, c: SourceCheck, ui: SourceUi): void {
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
