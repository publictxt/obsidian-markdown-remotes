// Picking a source, then one of its files at head: the "Fork a file from a source", "Mirror a file
// from a source" and "Preview a file from a source" commands; and "Fork this mirror".

import { Notice } from 'obsidian';
import { isCopyable, type CopySource } from '../core/copy/copy.ts';
import type MarkdownRemotesPlugin from '../main.ts';
import { activeMirror, mirrorFiles } from '../vault/mirror/mirror.ts';
import { errorText, vaultHost } from '../vault/remote/vault-host.ts';
import { scanFollows } from '../vault/sources/follows.ts';
import type { Follow } from '../core/sources/follow-note.ts';
import { openPreview } from '../vault/preview/preview.ts';
import { PickModal } from './pick-modal.ts';
import { startFork } from '../vault/fork/fork.ts';

type Verb = 'Fork' | 'Mirror' | 'Preview';

/** Picks a source, then one of its files at head, then forks it. */
export function forkFromSource(plugin: MarkdownRemotesPlugin): void {
	pickSource(plugin, 'Fork', (from, path) => void startFork(plugin, from, [path]));
}

/** Picks a source, then one of its files at head, then mirrors it. */
export function mirrorFromSource(plugin: MarkdownRemotesPlugin): void {
	pickSource(plugin, 'Mirror', (from, path) => void mirrorFiles(plugin, from, [path]));
}

/** Picks a source, then one of its files at head, then previews it. */
export function previewFromSource(plugin: MarkdownRemotesPlugin): void {
	pickSource(plugin, 'Preview', (from, path) => void openPreview(plugin.app, plugin.data, from, path));
}

/** The "Fork this mirror" command: the active note moves into the user's notes and becomes their fork. */
export function forkActiveMirror(plugin: MarkdownRemotesPlugin): void {
	const active = activeMirror(plugin.app);
	if (!active) return;
	const { file, follow, meta } = active;
	// Nothing is read from the source: the mirror is in the vault.
	void startFork(plugin, { url: follow.url, name: follow.name, head: null, folder: follow.folder, forkFolder: follow.forkFolder }, [meta.path], { chosen: { path: file.path, meta } });
}

function pickSource(plugin: MarkdownRemotesPlugin, verb: Verb, then: (from: CopySource, path: string) => void): void {
	const { follows } = scanFollows(plugin.app);
	if (follows.length === 0) {
		new Notice('No sources. Add one in settings first.');
		return;
	}
	if (follows.length === 1 && follows[0]) void pickFile(plugin, verb, follows[0], then);
	else new PickModal(plugin.app, `${verb} from which source?`, follows, (f) => f.name, (f) => void pickFile(plugin, verb, f, then)).open();
}

/** Fetches the source's head, then offers its Markdown files. */
async function pickFile(plugin: MarkdownRemotesPlugin, verb: Verb, follow: Follow, then: (from: CopySource, path: string) => void): Promise<void> {
	const { app, data } = plugin;
	const fetching = new Notice(`Fetching ${follow.name}…`, 0);
	try {
		const host = vaultHost(app, data);
		const head = await host.head(follow.url, follow.branch);
		const paths = [...(await host.tree(follow.url, head.tree)).files.keys()].filter(isCopyable).sort();
		fetching.hide();
		if (paths.length === 0) {
			new Notice(`No Markdown files in ${follow.name} at ${head.branch}.`);
			return;
		}
		const from: CopySource = { url: follow.url, name: follow.name, head, folder: follow.folder, forkFolder: follow.forkFolder };
		new PickModal(app, `${verb} which file from ${head.branch}?`, paths, (p) => p, (path) => then(from, path)).open();
	} catch (e) {
		fetching.hide();
		new Notice(errorText(e));
	}
}
