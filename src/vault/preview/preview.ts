// Previewing an upstream file (docs/features/preview.md): the Obsidian side of preview.ts. Opens
// the Preview view on a file at a head, and reads what it shows: one blob, nothing written.

import { App, Notice, normalizePath } from 'obsidian';
import type { CopySource } from '../../core/copy/copy.ts';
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
export async function loadPreview(app: App, data: MarkdownRemotesData, p: Preview): Promise<PreviewInfo> {
	const follow = scanFollows(app).follows.find((f) => f.url === p.source);
	if (!follow) throw new Error(`The source of ${p.path} is not followed.`);
	const text = await vaultHost(app, data).blob(p.source, p.blob);
	const mirror = normalizePath(mirrorPath(mirrorFolderOf(data.communityFolder, follow.folder, follow.name), p.path));
	return { follow, text, mirror, from: { url: follow.url, name: follow.name, head: headOf(p), folder: follow.folder } };
}
