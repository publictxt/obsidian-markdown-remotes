// The Preview view: an upstream file as it is at a head, read-only, before it is mirrored or
// forked (docs/features/preview.md). src/vault/preview/preview.ts reads it; mirror/ and fork/ copy it.

import { Notice } from 'obsidian';
import { isSettled, theFork } from '../core/check/check.ts';
import { copiesByPath, copiesOf } from '../core/copy/copy.ts';
import { FROM_VAULT } from '../core/copy/origin.ts';
import { pagesWithLinks } from '../core/copy/linked.ts';
import { openCompare } from '../vault/compare/compare.ts';
import { startFork } from '../vault/fork/fork.ts';
import { mirrorFiles } from '../vault/mirror/mirror.ts';
import { updateMirror } from '../vault/mirror/update.ts';
import { headOf, readPreview, type Preview } from '../core/preview/preview.ts';
import type { Fork, Mirror } from '../core/sources/fork-meta.ts';
import { compareLocal, loadPreview, VIEW_TYPE_PREVIEW, type PreviewInfo } from '../vault/preview/preview.ts';
import { scanForks, scanMirrors } from '../vault/sources/forks.ts';
import { FileView, type Comparison } from './file-view.ts';

/** How a page is copied with the pages it links to. */
export type WithLinks = 'mirror' | 'fork';

export class PreviewView extends FileView<Preview, PreviewInfo> {
	protected readonly nothing = 'Nothing to preview. Select a file\'s name in the check view to preview it.';

	getViewType(): string {
		return VIEW_TYPE_PREVIEW;
	}

	getDisplayText(): string {
		return this.shown ? `Preview: ${this.shown.path}` : 'Preview';
	}

	getIcon(): string {
		return 'eye';
	}

	protected parse(state: unknown): Preview | null {
		return readPreview(state);
	}

	protected readInfo(p: Preview): Promise<PreviewInfo> {
		return loadPreview(this.plugin, p);
	}

	protected textOf(info: PreviewInfo): string {
		return info.text;
	}

	/** As if it were mirrored: links to pages already mirrored work. */
	protected linksFrom(_p: Preview, info: PreviewInfo): string {
		return info.mirror;
	}

	protected comparisons(_p: Preview, info: PreviewInfo): Comparison[] {
		const path = info.original?.path;
		if (!path) return [];
		return [{ id: 'local', label: 'Compare with local', optional: true, texts: () => compareLocal(this.app, path, info.text) }];
	}

	protected describe(what: HTMLElement, row: HTMLElement, p: Preview, info: PreviewInfo): void {
		const { mirror, fork } = this.copies(p, info);
		const review = fork && !isSettled(fork.meta, p.blob) ? fork : undefined;
		what.setText([`${info.follow.name} · ${p.branch} · ${p.path}.`, copiesText(p, mirror, fork)].filter(Boolean).join(' '));
		if (info.original) {
			what.createEl('strong', { cls: 'markdown-remotes-warning', text: ` ${FROM_VAULT}` });
			const path = info.original.path;
			what.createSpan({ text: path ? ` Local original: ${path}.` : ' No valid local path was recorded for comparison.' });
		}
		const stale = mirror !== undefined && mirror.meta.blob !== p.blob;
		// Both compares on offer: each says which copy it is.
		const both = stale && review !== undefined;
		if (!mirror) row.createEl('button', { text: 'Mirror', attr: { 'data-action': 'mirror', 'aria-label': `Copy ${p.path} into the community folder, as upstream's` } });
		else if (stale) row.createEl('button', { text: 'Update', attr: { 'data-action': 'update', 'aria-label': `Overwrite the mirror, ${mirror.path}, with this version` } });
		row.createEl('button', { text: 'Fork', attr: { 'data-action': 'fork', 'aria-label': `Fork ${p.path} into your notes` } });
		if (stale) row.createEl('button', { text: both ? 'Compare mirror' : 'Compare', attr: { 'data-action': 'compare-mirror', 'aria-label': `Show this version beside the mirror, ${mirror.path}` } });
		if (review) row.createEl('button', { text: both ? 'Compare fork' : 'Compare', attr: { 'data-action': 'compare', 'aria-label': `Show this version beside your fork, ${review.path}` } });
		const mirrors = this.withLinks('mirror', p, info).length;
		if (mirrors) row.createEl('button', { text: `Mirror with links (${mirrors})`, attr: { 'data-action': 'mirror-links', 'aria-label': 'Mirror this page and the pages it links to, but those you have already' } });
		const forks = this.withLinks('fork', p, info).length;
		if (forks) row.createEl('button', { text: `Fork with links (${forks})`, attr: { 'data-action': 'fork-links', 'aria-label': 'Fork this page and the pages it links to, but those you have forked already' } });
	}

	/** Whether there are pages to copy with this one's links: for the commands. */
	canCopyWithLinks(as: WithLinks): boolean {
		return this.shown !== null && this.info !== null && this.withLinks(as, this.shown, this.info).length > 0;
	}

	/** Copies the page and the pages it links to. */
	copyWithLinks(as: WithLinks): void {
		const { shown: p, info } = this;
		if (!p || !info) return;
		// Looked up again: the vault may have changed since the header was drawn.
		const paths = this.withLinks(as, p, info);
		if (paths.length === 0) {
			new Notice('No linked pages left to copy.');
			return;
		}
		// Unlike this page alone, not `checked`: the linked pages weren't on screen.
		if (as === 'fork') void startFork(this.plugin, info.from, paths, { done: () => this.leaf.detach() });
		else void this.run(() => this.mirrorAll(p, info, paths));
	}

	/** Mirrors `paths` once the user agrees. `false`: nothing was written, so the pane stays, perhaps previewing another page. */
	private async mirrorAll(p: Preview, info: PreviewInfo, paths: string[]): Promise<void | false> {
		const pages = `${paths.length} ${paths.length === 1 ? 'page' : 'pages'}`;
		const which = paths.includes(p.path) ? `${p.path} and the pages it links to` : `the pages ${p.path} links to`;
		const answer = await this.plugin.dialogs.choose(`Mirror ${pages}?`, `Copies ${which} from ${info.follow.name} into the community folder. Pages you have mirrored or forked already are left out.`, [
			{ id: 'cancel', text: 'Cancel' },
			{ id: 'mirror', text: `Mirror ${pages}`, cta: true },
		]);
		if (answer !== 'mirror') return false;
		let wrote = false;
		await mirrorFiles(this.plugin, info.from, paths, { done: () => (wrote = true) });
		if (!wrote) return false;
	}

	/** What copying the page with its links copies: a page is a mirror or a fork, so neither is mirrored; a mirror can be forked. */
	private withLinks(as: WithLinks, p: Preview, info: PreviewInfo): string[] {
		if (info.linked.length === 0) return [];
		const have = new Set(copiesByPath(scanForks(this.app), info.follow).keys());
		if (as === 'mirror') for (const path of copiesByPath(scanMirrors(this.app), info.follow).keys()) have.add(path);
		return pagesWithLinks(p.path, info.linked, have);
	}

	/** The copies of the file already in the vault, from the metadata cache: no git. */
	private copies(p: Preview, info: PreviewInfo): { mirror: Mirror | undefined; fork: Fork | undefined } {
		const [mirror] = copiesOf(scanMirrors(this.app), info.follow, p.path);
		return { mirror, fork: theFork(copiesOf(scanForks(this.app), info.follow, p.path)) };
	}

	protected act(action: string, p: Preview, info: PreviewInfo): void {
		const { mirror, fork } = this.copies(p, info);
		// Its alert was on screen: copied from here, the page counts as checked.
		if (action === 'mirror') void this.run(() => mirrorFiles(this.plugin, info.from, [p.path], { checked: true }));
		else if (action === 'update' && mirror) void this.run(() => updateMirror(this.plugin, info.follow, headOf(p), { path: p.path, status: 'modified', blob: p.blob, notes: [mirror] }, true));
		// The fork modal decides: the pane closes once a fork is written, not when it is cancelled.
		else if (action === 'fork') void startFork(this.plugin, info.from, [p.path], { done: () => this.leaf.detach(), checked: true });
		else if (action === 'mirror-links') this.copyWithLinks('mirror');
		else if (action === 'fork-links') this.copyWithLinks('fork');
		// The compare shows this same version, beside the copy: the copy may open in this pane.
		const note = action === 'compare' ? fork?.path : action === 'compare-mirror' ? mirror?.path : undefined;
		if (note) void openCompare(this.app, { source: p.source, path: p.path, blob: p.blob, branch: p.branch, commit: p.commit, note });
	}
}

/** Whether there is a copy of the file already, and whether it is this version. */
function copiesText(p: Preview, mirror: Mirror | undefined, fork: Fork | undefined): string {
	const mirrored = mirror ? `Mirrored at ${mirror.path}${mirror.meta.blob === p.blob ? ', this version' : ''}.` : '';
	const forked = fork ? `Forked as ${fork.path}${fork.meta.blob === p.blob ? ', from this version' : ''}.` : '';
	return [mirrored, forked].filter(Boolean).join(' ');
}
