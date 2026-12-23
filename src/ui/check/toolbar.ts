// The buttons over an open source's lists in the check view: its folder's, then what can be done
// with the whole source or the files ticked. Draws only.

import { staleMirrors, type SourceCheck } from '../../core/check/check.ts';
import { selectedForks, selectedMirrors, selectedPaths } from '../../core/check/selection.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import { isLocalRepo } from '../../core/sources/repo-url.ts';
import type { CheckFrom } from '../../settings.ts';
import { actionAttrs } from './actions.ts';
import { filterButton } from './filter-panel.ts';
import { filtering } from './filter-ui.ts';
import type { SourceOffers } from './source-row.ts';
import type { SourceUi } from './source-ui.ts';

/** Where an open source is checked from, and committing its folder: kept off its row, so a long list stays one line each. */
export function folderActions(el: HTMLElement, follow: Follow, offers: SourceOffers): void {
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

/** What can be done with the whole source: before the lists, which can be long. */
export function sourceActions(el: HTMLElement, c: SourceCheck, ui: SourceUi, shown: SourceCheck): void {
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
