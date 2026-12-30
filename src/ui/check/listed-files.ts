// Cached folder trees and selection data for the check view.

import type { SourceCheck } from '../../core/check/check.ts';
import { fileTree, type TreeFolder } from '../../core/check/file-tree.ts';
import { changesIn, forkableByFolder, type FileList } from '../../core/check/selection.ts';
import type { ChangeStatus } from '../../core/remote/host.ts';

/** A remote file, as a change or a file at head (no status). */
export interface RemoteFile {
	path: string;
	status: ChangeStatus | null;
	/** A renamed file's old path. */
	from?: string | null;
}

/** What drawing one of a check's folder trees needs, worked out once per check: the view draws again at every click. */
export interface ListedFiles {
	tree: TreeFolder<RemoteFile>;
	/** Folder → the files under it its tick box stands for (`forkableUnder`). */
	forkable: Map<string, string[]>;
}

/**
 * By check, then list: `changes`, `files` and `forked` are never changed in place (acknowledging
 * makes a new check, which keeps `files` and `forked`).
 */
const listedOf = new WeakMap<SourceCheck, Partial<Record<FileList, ListedFiles>>>();

export function listed(c: SourceCheck, list: FileList): ListedFiles {
	let byList = listedOf.get(c);
	if (!byList) listedOf.set(c, (byList = {}));
	let n = byList[list];
	if (!n) {
		const files: readonly RemoteFile[] = list === 'all' ? c.files.map((path) => ({ path, status: null })) : changesIn(c, list);
		byList[list] = n = { tree: fileTree(files, (f) => f.path), forkable: forkableByFolder(c, list) };
	}
	return n;
}
