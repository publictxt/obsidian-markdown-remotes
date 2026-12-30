// The rows of a check's files in the check view: a folder tree, with what can be done with each
// file (docs/features/check.md). Draws only.

import type { ChangeStatus } from '../../core/remote/host.ts';
import { isUpToDate, type SourceCheck } from '../../core/check/check.ts';
import { fileTree, showsWikiFolder, type TreeFolder } from '../../core/check/file-tree.ts';
import { canFork, changesIn, forkableByFolder, ticked, type FileList, type Ticked } from '../../core/check/selection.ts';
import { actionAttrs, setAction, type CheckAction } from './actions.ts';
import { folderOpen, type SourceUi } from './source-ui.ts';
import { treeFlair, treeItem, type TreeItem } from './tree.ts';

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

/** What a mirrored file's row says, where one not mirrored offers "Mirror". Lower case, as "forked" is. */
const MIRRORED: string = 'mirrored';
/** What a forked file's row says, linking to the fork. */
const FORKED: string = 'forked';

type ToggleFolder = Extract<CheckAction, 'toggle-folder' | 'toggle-other-folder' | 'toggle-all-folder'>;
type SelectFolder = Extract<CheckAction, 'select-folder' | 'select-other-folder' | 'select-all-folder'>;

/** What a click on a folder row, or its tick box, does, in each list. */
const FOLDER_ACTIONS: Record<FileList, { toggle: ToggleFolder; select: SelectFolder }> = {
	new: { toggle: 'toggle-folder', select: 'select-folder' },
	other: { toggle: 'toggle-other-folder', select: 'select-other-folder' },
	all: { toggle: 'toggle-all-folder', select: 'select-all-folder' },
};

/** The list a folder's action is in. */
export function folderList(action: ToggleFolder | SelectFolder): FileList {
	const list = (Object.keys(FOLDER_ACTIONS) as FileList[]).find((l) => FOLDER_ACTIONS[l].toggle === action || FOLDER_ACTIONS[l].select === action);
	return list ?? 'new';
}

/** A check being drawn. */
export interface Drawing {
	c: SourceCheck;
	ui: SourceUi;
	wikiFolders: readonly string[];
	/** Mirrored files changed upstream: `c.mirrors` modified, by path. */
	staleMirrors: ReadonlySet<string>;
	/** Upstream files with forks that aren't settled: `c.forks`, by path. */
	unsettled: ReadonlySet<string>;
	/** Why every file is listed, if it is (`reasonText()`). */
	reason: string | null;
}

/** What's in `folder` of `list`: a row per folder, with its own rows under it when open, then a row per file. */
export function folderRows(parent: HTMLElement, folder: TreeFolder<RemoteFile>, d: Drawing, list: FileList): void {
	const { c, ui } = d;
	const { forkable: byFolder } = listed(c, list);
	const act = FOLDER_ACTIONS[list];
	for (const f of folder.folders) {
		const item = treeItem(parent, folderOpen(c, ui, f.path, list));
		setAction(item.self, act.toggle, f.path);
		item.inner.setText(f.name);
		if (showsWikiFolder(folder.path, f.path, d.wikiFolders)) {
			item.inner.addClass('markdown-remotes-wiki-folder');
			item.inner.createSpan({
				cls: 'markdown-remotes-wiki-hint',
				text: '↩ Your wiki',
				attr: { 'aria-label': 'This folder may contain copies of your pages. Preview a page to compare it with your local version.' },
			});
		}
		treeFlair(item, String(f.count));
		const forkable = byFolder.get(f.path);
		if (forkable) tickBox(item, act.select, f.path, ticked(forkable, ui.selected));
		if (item.children) folderRows(item.children, f, d, list);
	}
	for (const file of folder.files) fileRow(parent, file.name, file.item, d);
}

/** A link at the end of a row that does `action` for the upstream file `path`. */
export function rowAction(inner: HTMLElement, action: CheckAction, path: string, text: string, label: string): void {
	inner.appendText(' ');
	inner.createEl('a', { text, cls: 'markdown-remotes-fork', attr: { ...actionAttrs(action, path), 'aria-label': label } });
}

/** A remote file, as a change or a file at head (no status). */
export interface RemoteFile {
	path: string;
	status: ChangeStatus | null;
	/** A renamed file's old path. */
	from?: string | null;
}

/** The same actions for a stale mirror in the file trees and the mirror list. */
export function mirrorActions(inner: HTMLElement, path: string, both = false): void {
	rowAction(inner, 'compare-mirror', path, both ? 'Compare mirror' : 'Compare', 'Compare the mirror with upstream');
	rowAction(inner, 'update-mirror', path, 'Update', 'Overwrite the mirror with what is upstream now');
}

const STATUS: Record<ChangeStatus, string> = { added: 'A', modified: 'M', removed: 'D', renamed: 'R' };

/** Lays out a file's row: its name first, then, at the end, its status and what can be done with it. */
export function fileParts({ inner }: TreeItem): { name: HTMLElement; actions: HTMLElement } {
	inner.addClass('markdown-remotes-file');
	return { name: inner.createSpan({ cls: 'markdown-remotes-filename' }), actions: inner.createSpan({ cls: 'markdown-remotes-file-actions' }) };
}

/** A file's status as a letter; `label` says it in words. */
export function statusMark(actions: HTMLElement, status: ChangeStatus, label: string = status): void {
	actions.createSpan({ cls: `markdown-remotes-status-${status}`, text: STATUS[status], attr: { 'aria-label': label } });
}

/** A file at head can be previewed and, for Markdown, selected and copied. */
function fileRow(parent: HTMLElement, label: string, file: RemoteFile, d: Drawing): void {
	const { c, ui } = d;
	const item = treeItem(parent);
	const { name, actions: inner } = fileParts(item);
	const copyable = canFork({ path: file.path, status: file.status ?? '' });
	// A file that can be copied is previewed first: its name opens it read-only.
	if (copyable) previewLink(name, label, file.path);
	else name.appendText(label);
	if (file.from) name.appendText(` (from ${file.from})`);
	if (file.status !== null) statusMark(inner, file.status);
	// A change you hold a copy of at head: dealt with, though not marked as seen.
	if (file.status !== null && isUpToDate(c, file)) {
		item.self.addClass('markdown-remotes-up-to-date');
		inner.createSpan({ cls: 'markdown-remotes-quiet', text: ' up to date' });
	}
	if (!copyable) return;
	tickBox(item, 'select', file.path, ui.selected.has(file.path) ? 'all' : 'none');
	const mirror = c.mirrored.get(file.path);
	const compareFork = d.unsettled.has(file.path);
	// Both compares on offer: each says which copy it is.
	const both = compareFork && d.staleMirrors.has(file.path);
	if (mirror === undefined) rowAction(inner, 'mirror', file.path, 'Mirror', `Copy ${file.path} into the community folder, as upstream's`);
	else {
		inner.appendText(' ');
		inner.createEl('a', { cls: 'markdown-remotes-quiet', text: MIRRORED, attr: { 'data-open': mirror, 'aria-label': `Open ${mirror}` } });
		if (d.staleMirrors.has(file.path)) mirrorActions(inner, file.path, both);
		rowAction(inner, 'unmirror', file.path, 'Stop', 'Stop mirroring: the mirror goes to the trash');
	}
	// Already forked: say so, as a link to the fork, and offer the compare when it hasn't seen this version.
	const fork = c.forked.get(file.path);
	if (fork) {
		inner.appendText(' ');
		inner.createEl('a', { cls: 'markdown-remotes-quiet', text: FORKED, attr: { 'data-open': fork, 'aria-label': `Open ${fork}` } });
	}
	if (compareFork) rowAction(inner, 'compare', file.path, both ? 'Compare fork' : 'Compare', 'Compare your fork with upstream');
	rowAction(inner, 'fork', file.path, 'Fork', mirror === undefined ? `Fork ${file.path} into your notes` : 'Move the mirror into your notes, as your fork');
}

/** `label`, as a link that previews the upstream file `path` at the check's head. */
export function previewLink(inner: HTMLElement, label: string, path: string): void {
	inner.createEl('a', { text: label, attr: { ...actionAttrs('preview', path), 'aria-label': `Preview ${path}` } });
}

/** A tick box at the start of a row, for the file, folder or list `path`: ticked, half ticked or clear. */
export function tickBox(item: TreeItem, action: SelectFolder | Extract<CheckAction, 'select' | 'select-section'>, path: string, state: Ticked, label = `Select ${path}`): void {
	const box = item.self.createEl('input', { type: 'checkbox', prepend: true, attr: { ...actionAttrs(action, path), 'aria-label': label } });
	box.checked = state === 'all';
	box.indeterminate = state === 'some';
}
