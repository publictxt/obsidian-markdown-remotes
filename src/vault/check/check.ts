// A check of a source, from the vault (docs/features/check.md): the Obsidian side of check.ts.

import type MarkdownRemotesPlugin from '../../main.ts';
import { wikiFolders } from '../../core/check/wiki-folders.ts';
import { noteParts } from '../copy/copy.ts';
import { scanForks, scanMirrors } from '../sources/forks.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import { errorText, vaultHost } from '../remote/vault-host.ts';
import { checkSource, type SourceCheck } from '../../core/check/check.ts';
import { groupOf, type FoundGroup } from '../../core/check/inbox.ts';

/**
 * What the last check of a source found, and the group that put it in, which it keeps until the
 * next. Never changed in place: the plugin puts a new one in its place.
 */
export type SourceResult = Readonly<{ follow: Follow; group: FoundGroup } & ({ check: SourceCheck; error: null; wikiFolders: readonly string[]; communityFolder: string } | { check: null; error: string })>;

/** Checks the source `follow`, an error as its result. With followed tags, it reads the changed pages' tags. */
export async function checkFollow(plugin: MarkdownRemotesPlugin, follow: Follow): Promise<SourceResult> {
	const { app, data, tags } = plugin;
	try {
		const state = data.state[follow.url];
		const host = vaultHost(app, data);
		const { treeFiles, ...found } = await checkSource(host, follow, state, scanForks(app), scanMirrors(app));
		const check = follow.followTags.length ? { ...found, followed: await tags.followed(found, follow.followTags, state?.seenCommit ?? null) } : found;
		const { communityFolder } = data;
		const previous = plugin.results.get(follow.url);
		const folders = previous?.check && previous.check.head.tree === check.head.tree && previous.communityFolder === communityFolder
			? previous.wikiFolders
			: await wikiFolders(await plugin.currentRepo(), app.vault.getName(), communityFolder, treeFiles,
				(blobs) => host.blobs(follow.url, blobs), (text) => noteParts(text).front);
		return { follow, group: groupOf(check), check, error: null, wikiFolders: folders, communityFolder };
	} catch (e) {
		return { follow, group: groupOf(null), check: null, error: errorText(e) };
	}
}
