// What a click in the check view does to how an open source is shown: its lists and folders,
// ticks and filter (docs/features/check.md). Nothing outside the view changes, but for followed tags.

import { Notice } from 'obsidian';
import { forkableUnder, toggleAll, updatablePaths } from '../../core/check/selection.ts';
import { filterCombos } from '../../core/tags/follow.ts';
import { errorText } from '../../vault/remote/vault-host.ts';
import type { CheckAction } from './actions.ts';
import type { Clicked, FileAction, FilesAction } from './copy-actions.ts';
import type { AllAction } from './top-bar.ts';
import { folderList } from './file-rows.ts';
import { filterAction, narrowed } from './filter-ui.ts';
import { folderOpen, type SourceUi } from './source-ui.ts';

export type ListAction = Exclude<CheckAction, FileAction | FilesAction | AllAction | 'toggle-source' | 'toggle-group' | 'check-group' | 'check-source' | 'from-local' | 'from-remote' | 'snapshot' | 'ack'>;

/** Runs `action`, then draws the view again; `path` is the file, folder, list or tag it is about, if any. */
export function actOnLists(on: Clicked, action: ListAction, path: string | undefined): void {
	const { plugin, check, ui } = on;
	/** What the lists show: what the filter leaves. */
	const shown = () => narrowed(check, ui.filter, plugin.tags.state(check));
	switch (action) {
		case 'toggle-folder':
		case 'toggle-other-folder':
		case 'toggle-all-folder':
			if (path) {
				const list = folderList(action);
				ui.folders[list].set(path, !folderOpen(shown(), ui, path, list));
			}
			break;
		case 'select':
			if (path) toggleAll(ui.selected, [path]);
			break;
		case 'select-folder':
		case 'select-other-folder':
		case 'select-all-folder':
			if (path) toggleAll(ui.selected, forkableUnder(shown(), path, folderList(action)));
			break;
		case 'select-section':
			if (path === 'mirrors' || path === 'forks') toggleAll(ui.selected, updatablePaths(check[path]));
			break;
		case 'toggle-section':
			if (isSection(ui, path)) ui.sections[path] = !ui.sections[path];
			break;
		case 'browse':
			ui.browse = !ui.browse;
			break;
		case 'filter':
		case 'filter-copies':
		case 'filter-name':
		case 'filter-tags':
		case 'tag-include':
		case 'tag-exclude':
		case 'tag-mode':
		case 'tag-more':
		case 'tag-clear':
		case 'tag-combo':
			filterAction(ui.filter, action, path);
			break;
		case 'tag-retry':
			// Reads what the filter couldn't.
			plugin.tags.read(check, true);
			break;
		case 'tag-follow':
			// Draws again itself, once the follow note is written.
			plugin.followTags(check.url, filterCombos(ui.filter.tags)).catch((e: unknown) => void new Notice(errorText(e)));
			return;
		default:
			// A new action without a case here, or in the view, doesn't compile.
			action satisfies never;
	}
	on.render();
}

function isSection(ui: SourceUi, path: string | undefined): path is keyof SourceUi['sections'] {
	return path !== undefined && path in ui.sections;
}
