// Previewing an upstream file (docs/features/preview.md): the Obsidian side of preview.ts. Opens
// the Preview view on a file at a head, and reads what it shows: one blob, nothing written.

import { App, Notice, normalizePath } from 'obsidian';
import type MarkdownRemotesPlugin from '../../main.ts';
import { localOriginal } from '../../core/copy/origin.ts';
import { withoutProvenance } from '../../core/compare/compare.ts';
import { noteParts } from '../copy/copy.ts';
import type { CopySource } from '../../core/copy/copy.ts';
import { linkedPages } from '../../core/copy/linked.ts';
import { SCAN_LIMIT } from '../../core/copy/safe.ts';
import { mirrorFolderOf, mirrorPath } from '../../core/mirror/mirror.ts';
import { errorText, vaultHost } from '../remote/vault-host.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import { scanFollows } from '../sources/follows.ts';
import type { MarkdownRemotesData } from '../../settings.ts';
import { headOf, type Preview } from '../../core/preview/preview.ts';

export const VIEW_TYPE_PREVIEW = 'markdown-remotes-preview';

/** What the Preview view shows. */
export interface PreviewInfo {
	follow: Follow;
	/** The upstream file's text. */
	text: string;
	/** Where its mirror is or would be: links are resolved from there. */
	mirror: string;
	/** Where it is read from, for mirroring or forking it. */
	from: CopySource;
	/** The upstream pages it links to, for copying them with it. */
	linked: string[];
	/** Returning page, with the recorded local path when safe to use. */
	original: { path: string | null } | null;
}

/**
 * Shows the file `path` of `from` as it is at `from.head`, in a tab. One Preview tab is reused.
 * Looking up its blob is local: the check already fetched the head.
 */
export async function openPreview(app: App, data: MarkdownRemotesData, from: CopySource, path: string): Promise<void> {
	const { head } = from;
	if (!head) return;
	try {
		const blob = (await vaultHost(app, data).tree(from.url, head.tree)).files.get(path);
		if (!blob) {
			new Notice(`${path} is not in ${head.branch} any more.`);
			return;
		}
		const state: Preview = { source: from.url, path, blob, ...head };
		const { workspace } = app;
		const leaf = workspace.getLeavesOfType(VIEW_TYPE_PREVIEW)[0] ?? workspace.getLeaf('tab');
		await leaf.setViewState({ type: VIEW_TYPE_PREVIEW, active: true, state: { ...state } });
		await workspace.revealLeaf(leaf);
	} catch (e) {
		new Notice(errorText(e));
	}
}

/** Reads what a preview shows: fetches its one blob, if the clone lacks it. Throws, in words for the user. */
export async function loadPreview(plugin: MarkdownRemotesPlugin, p: Preview): Promise<PreviewInfo> {
	const { app, data } = plugin;
	const follow = scanFollows(app).follows.find((f) => f.url === p.source);
	if (!follow) throw new Error(`The source of ${p.path} is not followed.`);
	const host = vaultHost(app, data);
	const text = await host.blob(p.source, p.blob);
	const origin = await plugin.currentRepo();
	const original = origin ? localOriginal(origin, noteParts(text).front, app.vault.configDir) : null;
	let linked: string[] = [];
	try {
		linked = linkedPages(p.path, text.slice(0, SCAN_LIMIT), (await host.tree(p.source, p.tree)).files);
	} catch {
		// The page can be read without its tree: only copying it with its links isn't offered.
	}
	const mirror = normalizePath(mirrorPath(mirrorFolderOf(data.communityFolder, follow.folder, follow.name), p.path));
	return { follow, text, mirror, from: { url: follow.url, name: follow.name, head: headOf(p), folder: follow.folder, forkFolder: follow.forkFolder }, linked, original };
}

/** Read the original only when a comparison is requested. Never resolve by basename. */
export async function compareLocal(app: App, path: string, remote: string): Promise<{ old: string; new: string }> {
	const file = app.vault.getFileByPath(path);
	if (!file) throw new Error(`Local note not found at ${path}. It may have moved or been renamed.`);
	return { old: withoutProvenance(await app.vault.read(file)), new: withoutProvenance(remote) };
}
