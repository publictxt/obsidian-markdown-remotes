// The plugin's own folders in this vault, and the check before a copy is written there: the
// Obsidian side of place.ts.

import type { App } from 'obsidian';
import { mirrorFolderOf } from '../../core/mirror/mirror.ts';
import { FOLLOWS_FOLDER } from '../../core/sources/follow-note.ts';
import { scanFollows } from '../sources/follows.ts';
import type { MarkdownRemotesData } from '../../settings.ts';
import { needVaultPath } from '../folder.ts';
import { placeProblem, type CopyKind, type PluginFolders } from '../../core/copy/place.ts';

/** The plugin's folders as they are now: each followed source's mirror folder among them. */
export function pluginFolders(app: App, data: MarkdownRemotesData): PluginFolders {
	const mirrors = scanFollows(app).follows.map((f) => mirrorFolderOf(data.communityFolder, f.folder, f.name));
	return { follows: FOLLOWS_FOLDER, clones: data.clonesFolder, mirrors };
}

/** Where a copy is written: what kind, and the folders it keeps out of. */
export interface CopyPlace {
	kind: CopyKind;
	folders: PluginFolders;
}

/** Throws unless a copy may be written at the vault path `path`: in the vault's shown files (`needVaultPath`), and not in the plugin's folders (`placeProblem`). */
export function needCopyPath(app: App, place: CopyPlace, path: string): void {
	needVaultPath(app, path);
	const problem = placeProblem(path, place.kind, place.folders);
	if (problem) throw new Error(problem);
}
