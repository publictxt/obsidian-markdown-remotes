// What the user opened, closed and ticked inside a source of the check view.

import type { SourceCheck } from '../../core/check/check.ts';
import type { FileList } from '../../core/check/selection.ts';
import { newFilterUi, type FilterUi } from './filter-panel.ts';

/** What the user did to a source in the view. The view keeps it, so it outlasts a check. */
export interface SourceUi {
	/** Folders the user opened (`true`) or closed, by list, then path. */
	folders: Record<FileList, Map<string, boolean>>;
	/** Expanded lists, independent of their folders. */
	sections: Record<FileList | 'mirrors' | 'forks', boolean>;
	/** Repo paths of the files ticked, to mirror or fork. */
	selected: Set<string>;
	/** Whether all files are shown. */
	browse: boolean;
	/** The filter on what's new and all files. */
	filter: FilterUi;
}

export function newSourceUi(): SourceUi {
	return { folders: { new: new Map(), other: new Map(), all: new Map() }, sections: { new: true, other: false, mirrors: true, forks: true, all: true }, selected: new Set(), browse: false, filter: newFilterUi() };
}

/**
 * Whether a folder shows what's in it: as the user left it, else open in the changes. When every
 * file is listed (`reason`), nothing there is news, so folders start closed. In all files they
 * start closed too: their counts show where the files are.
 */
export function folderOpen(c: SourceCheck, ui: SourceUi, path: string, list: FileList = 'new'): boolean {
	return ui.folders[list].get(path) ?? (list !== 'all' && c.reason === null);
}
