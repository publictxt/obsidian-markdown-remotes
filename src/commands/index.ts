// Every palette command (ids in docs/naming.md): each calls an action, or opens a view or a modal.

import type MarkdownRemotesPlugin from '../main.ts';
import { forkActiveMirror, forkFromSource, mirrorFromSource, previewFromSource } from '../ui/pick-source.ts';
import { PreviewView, type WithLinks } from '../ui/preview-view.ts';
import { stopMirroringActive } from '../vault/mirror/mirror.ts';
import { compareActiveFork } from '../vault/fork/compare.ts';
import { unwrapActive } from '../vault/fork/review.ts';
import { convertActive, fixActive, matchActive, type LinkWork } from '../vault/links/links.ts';
import { workAtCursor } from '../vault/links/cursor.ts';
import { fixAllLinks } from '../vault/links/all.ts';

export function registerCommands(plugin: MarkdownRemotesPlugin): void {
	const { app } = plugin;
	plugin.addCommand({ id: 'open-check-view', name: 'Open check view', callback: () => void plugin.showCheckView() });
	plugin.addCommand({ id: 'mirror-file', name: 'Mirror a file from a source', callback: () => mirrorFromSource(plugin) });
	plugin.addCommand({ id: 'stop-mirroring', name: 'Stop mirroring this note', callback: () => stopMirroringActive(plugin) });
	plugin.addCommand({ id: 'fork-mirror', name: 'Fork this mirror', callback: () => forkActiveMirror(plugin) });
	plugin.addCommand({ id: 'fork-file', name: 'Fork a file from a source', callback: () => forkFromSource(plugin) });
	plugin.addCommand({ id: 'preview-file', name: 'Preview a file from a source', callback: () => previewFromSource(plugin) });
	// Only while a preview is the active tab, with linked pages left to copy.
	const withLinks = (id: string, name: string, as: WithLinks) =>
		plugin.addCommand({
			id,
			name,
			checkCallback: (checking) => {
				const view = app.workspace.getActiveViewOfType(PreviewView);
				if (!view?.canCopyWithLinks(as)) return false;
				if (!checking) view.copyWithLinks(as);
				return true;
			},
		});
	withLinks('mirror-with-links', 'Mirror previewed page and the pages it links to', 'mirror');
	withLinks('fork-with-links', 'Fork previewed page and the pages it links to', 'fork');
	plugin.addCommand({ id: 'compare-fork', name: 'Compare this fork with upstream', callback: () => void compareActiveFork(app, plugin.data) });
	plugin.addCommand({ id: 'unwrap-fork', name: 'Make this fork for review a note', callback: () => void unwrapActive(app, plugin.dialogs) });
	plugin.addCommand({ id: 'convert-links', name: "Convert links in this note to the vault's link format", callback: () => void convertActive(app) });
	plugin.addCommand({ id: 'match-links', name: 'Match links in this note', callback: () => void matchActive(app) });
	plugin.addCommand({ id: 'fix-links', name: 'Fix links in this note (convert and match)', callback: () => void fixActive(app) });
	plugin.addCommand({ id: 'fix-fork-links', name: 'Fix links in all forks (convert and match)', callback: () => void fixAllLinks(app, plugin.dialogs, 'fork') });
	plugin.addCommand({ id: 'fix-mirror-links', name: 'Fix links in all mirrors (convert and match)', callback: () => void fixAllLinks(app, plugin.dialogs, 'mirror') });
	plugin.addCommand({ id: 'fix-vault-links', name: 'Fix links in all notes (convert and match)', callback: () => void fixAllLinks(app, plugin.dialogs, 'note') });
	const atCursor = (id: string, name: string, work: LinkWork) =>
		plugin.addCommand({ id, name, editorCallback: (editor, ctx) => workAtCursor(app, editor, ctx.file, work) });
	atCursor('convert-link-at-cursor', "Convert link under cursor to the vault's link format", { convert: true, match: false });
	atCursor('match-link-at-cursor', 'Match link under cursor', { convert: false, match: true });
	atCursor('fix-link-at-cursor', 'Fix link under cursor (convert and match)', { convert: true, match: true });
	plugin.addCommand({ id: 'update-page-lists', name: 'Update mirror and fork lists in follow notes', callback: () => void plugin.forkLists.update(true) });
}
