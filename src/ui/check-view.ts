// The check view: the followed sources, with what the last check of each found (docs/features/check.md). It owns the
// clicks; check-source.ts draws each source.

import { debounce, ItemView, Notice, type WorkspaceLeaf } from 'obsidian';
import type MarkdownRemotesPlugin from '../main.ts';
import type { SourceCheck } from '../core/check/check.ts';
import type { SourceResult } from '../vault/check/check.ts';
import { FOLLOWS_FOLDER, type Follow } from '../core/sources/follow-note.ts';
import { forkableUnder, selectedForks, selectedMirrors, selectedPaths, toggleAll, updatablePaths, type FileList } from '../core/check/selection.ts';
import type { CopySource } from '../core/copy/copy.ts';
import { startFork } from '../vault/fork/fork.ts';
import { updateForks } from '../vault/fork/update.ts';
import { mirrorFiles, stopMirroring } from '../vault/mirror/mirror.ts';
import { openPreview } from '../vault/preview/preview.ts';
import { compareChange } from '../vault/compare/compare.ts';
import { updateMirror, updateMirrors } from '../vault/mirror/update.ts';
import { UNREAD } from '../vault/tags/tags.ts';
import { checkFromOf } from '../core/remote/fetch-from.ts';
import { actionAttrs, checkAction, type CheckAction } from './check-actions.ts';
import { renderSource } from './check-source.ts';
import { folderList } from './file-rows.ts';
import { actOnForkChange } from './fork-change.ts';
import { keepFocus } from './keep-focus.ts';
import { newGroupsOpen, renderGroup } from './source-list.ts';
import { GROUPS, inbox, toggleOpen, type InboxRow, type SourceGroup } from '../core/check/inbox.ts';
import { folderOpen, newSourceUi, type SourceUi } from './source-ui.ts';
import { filterAction, narrowed, needsTags, redrawChips } from './filter-panel.ts';
import { errorText } from '../vault/remote/vault-host.ts';
import { filterCombos } from '../core/tags/follow.ts';

/** From how many sources on they can be found by name: fewer are seen at once. */
const FIND_FROM = 6;

export const VIEW_TYPE_CHECK = 'markdown-remotes-check';

export class CheckView extends ItemView {
	private readonly plugin: MarkdownRemotesPlugin;
	/** What the user opened, closed and ticked, per source key. Kept across checks, gone with the view. */
	private readonly ui = new Map<string, SourceUi>();
	/** The keys of the sources showing what their check found. */
	private open: ReadonlySet<string> = new Set();
	/** Which groups of sources are open. */
	private readonly groups = newGroupsOpen();

	/** Typed to find a source by name. */
	private find = '';
	/** Draws what a typed name leaves: soon, since a source can have thousands of files. */
	private readonly nameTyped = debounce(() => this.render(), 150, true);

	constructor(leaf: WorkspaceLeaf, plugin: MarkdownRemotesPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_CHECK;
	}

	getDisplayText(): string {
		return 'Check sources';
	}

	getIcon(): string {
		return 'git-compare';
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass('markdown-remotes-check');
		this.registerDomEvent(this.contentEl, 'click', (e) => this.onClick(e));
		this.registerDomEvent(this.contentEl, 'input', (e) => this.onInput(e));
		this.registerDomEvent(this.contentEl, 'compositionend', (e) => this.onInput(e));
		this.render();
	}

	async onClose(): Promise<void> {
		this.nameTyped.cancel();
	}

	/** Draws every followed source, with what its last check found. */
	render(): void {
		const el = this.contentEl;
		// Drawing again (a row opened, a check's progress) must not jump back to the top.
		const scrolled = el.scrollTop;
		const refocus = keepFocus(el);
		el.empty();
		const { results, checking } = this.plugin;
		const { follows, duplicates, invalid } = this.plugin.follows();

		const bar = el.createDiv({ cls: 'markdown-remotes-check-bar' });
		bar.createEl('button', { text: checking ? 'Checking…' : 'Check all', cls: 'mod-cta', attr: { ...actionAttrs('check'), ...(checking ? { disabled: 'true' } : {}) } });
		bar.createSpan({ cls: 'markdown-remotes-status', text: checking?.text ?? '' });

		if (!follows.length) {
			el.createEl('p', { text: `No sources. Add one in settings, or a note in ${FOLLOWS_FOLDER}/.` });
		}
		const ignored = duplicates.length + invalid.length;
		if (ignored) {
			el.createEl('p', { cls: 'markdown-remotes-warning', text: `${ignored} follow ${ignored === 1 ? 'note' : 'notes'} ignored: see settings.` });
		}
		if (follows.length >= FIND_FROM || this.find) {
			el.createDiv({ cls: 'markdown-remotes-find-source' }).createEl('input', { type: 'search', placeholder: 'Find a source', value: this.find, attr: { 'data-find': 'source', 'aria-label': 'Find a source by name' } });
		}
		const groups = inbox(follows, results, this.find);
		if (follows.length && !groups.length) el.createEl('p', { cls: 'markdown-remotes-quiet', text: 'No source matches.' });
		for (const g of groups) {
			const list = renderGroup(el, g, this.groupOpen(g.group), checking !== null);
			if (list) for (const row of g.rows) this.renderRow(list, row);
		}
		el.scrollTop = scrolled;
		refocus();
	}

	/** Whether a group shows its sources: as the user left it, and always while finding one. */
	private groupOpen(group: SourceGroup): boolean {
		return this.groups[group] || this.find.trim() !== '';
	}

	/** Draws one source of the list. */
	private renderRow(el: HTMLElement, row: InboxRow<Follow, SourceResult>): void {
		const { data, checking } = this.plugin;
		const { url, name } = row.follow;
		const ui = this.uiOf(url);
		const open = row.result !== null && this.open.has(url);
		const check = row.result?.check;
		// The tag filter is in use: the first time, and after a check that found another head.
		if (check && needsTags(ui.filter) && open) this.plugin.tags.read(check);
		const tags = check ? this.plugin.tags.state(check) : UNREAD;
		renderSource(el, row, open, ui, { from: checkFromOf(data, name, url), busy: checking !== null, now: checking?.url === url, checkedAt: data.state[url]?.checkedAt ?? null }, tags);
	}

	/** The one click handler: `data-open` opens a note, `data-action` runs one. */
	private onClick(e: MouseEvent): void {
		// An icon is an SVG element, not an HTML one.
		const node = e.targetNode;
		const target = node?.instanceOf(Element) ? node : null;
		const open = target?.closest<HTMLElement>('[data-open]')?.dataset.open;
		if (open) {
			void this.app.workspace.openLinkText(open, '', e.ctrlKey || e.metaKey);
			return;
		}
		const el = target?.closest<HTMLElement>('[data-action]');
		if (!el) return;
		const action = checkAction(el.dataset.action);
		const { path } = el.dataset;
		if (!action) return;
		if (action === 'check') {
			void this.plugin.check();
			return;
		}
		if (action === 'toggle-group' || action === 'check-group') {
			const group = GROUPS.find((g) => g === path);
			if (group) this.actOnGroup(action, group);
			return;
		}
		const url = el.closest<HTMLElement>('[data-source]')?.dataset.source;
		if (action === 'toggle-source') {
			if (url) this.toggleSource(url, e.ctrlKey || e.metaKey);
			return;
		}
		if (url) this.act(action, url, path);
	}

	/**
	 * Typing in a filter, or to find a source. A name: the lists are drawn again, but not while an input method is
	 * composing, which drawing would cut off. A tag: only the chips, so the field stays as it is.
	 */
	private onInput(e: Event): void {
		// An input event's target is always a node.
		const node = e.target as Node | null;
		const input = node?.instanceOf(HTMLInputElement) && node.dataset.find ? node : null;
		if (!input) return;
		const redraw = () => {
			if ((e as InputEvent).isComposing) this.nameTyped.cancel();
			else this.nameTyped();
		};
		if (input.dataset.find === 'source') {
			this.find = input.value;
			redraw();
			return;
		}
		const url = input.closest<HTMLElement>('[data-source]')?.dataset.source;
		if (url === undefined) return;
		const ui = this.uiOf(url).filter;
		if (input.dataset.find === 'name') {
			ui.name = input.value;
			redraw();
			return;
		}
		const c = this.result(url)?.check;
		const el = input.closest('.markdown-remotes-tag-filter')?.querySelector<HTMLElement>('.markdown-remotes-chips');
		if (!c || !el) return;
		ui.typed = input.value;
		redrawChips(el, ui, this.plugin.tags.state(c));
	}

	/** Runs `action` on the source `url`; `path` is the file, folder or tag it is about, if any. */
	private act(action: Exclude<CheckAction, 'check' | 'toggle-source' | 'toggle-group' | 'check-group'>, url: string, path: string | undefined): void {
		switch (action) {
			case 'check-source':
				void this.plugin.check([url]).then(() => this.tellQuiet(url));
				break;
			case 'from-local':
			case 'from-remote':
				void this.plugin.checkFrom(url, action === 'from-local' ? 'local' : 'remote').then(() => this.tellQuiet(url));
				break;
			case 'snapshot':
				void this.plugin.snapshot(url);
				break;
			case 'ack':
				void this.plugin.acknowledge(url);
				break;
			case 'preview':
				if (path) this.preview(url, path);
				break;
			case 'mirror':
				if (path) this.mirror(url, [path]);
				break;
			case 'mirror-selected':
				this.mirrorSelected(url);
				break;
			case 'unmirror':
				if (path) this.unmirror(url, path);
				break;
			case 'update-mirror':
				if (path) this.updateMirror(url, path);
				break;
			case 'compare-mirror':
				if (path) this.compareMirror(url, path);
				break;
			case 'update-mirrors':
			case 'update-selected-mirrors':
				this.updateMirrors(url, action === 'update-selected-mirrors');
				break;
			case 'update-forks':
				this.updateForks(url);
				break;
			case 'fork':
				if (path) this.fork(url, path);
				break;
			case 'toggle-folder':
			case 'toggle-other-folder':
			case 'toggle-all-folder':
				if (path) this.toggleFolder(url, path, folderList(action));
				break;
			case 'select':
				if (path) this.select(url, [path]);
				break;
			case 'select-folder':
			case 'select-other-folder':
			case 'select-all-folder':
				if (path) this.selectFolder(url, path, folderList(action));
				break;
			case 'select-section': {
				const c = this.result(url)?.check;
				if (c && (path === 'mirrors' || path === 'forks')) this.select(url, updatablePaths(c[path]));
				break;
			}
			case 'toggle-section': {
				if (path !== 'new' && path !== 'other' && path !== 'mirrors' && path !== 'forks' && path !== 'all') break;
				const { sections } = this.uiOf(url);
				sections[path] = !sections[path];
				this.render();
				break;
			}
			case 'browse':
				this.toggleBrowse(url);
				break;
			case 'fork-selected':
				this.forkSelected(url);
				break;
			case 'compare':
			case 'detach':
			case 'keep-gone':
				if (path) this.forkChanged(action, url, path);
				break;
			case 'filter':
			case 'filter-copies':
			case 'filter-tags':
			case 'tag-include':
			case 'tag-exclude':
			case 'tag-mode':
			case 'tag-more':
			case 'tag-clear':
			case 'tag-combo':
				filterAction(this.uiOf(url).filter, action, path);
				this.render();
				break;
			case 'filter-name':
				filterAction(this.uiOf(url).filter, action, path);
				this.render();
				// Shown: ready to type in.
				this.contentEl.querySelector<HTMLElement>(`[data-source="${CSS.escape(url)}"] [data-find="name"]`)?.focus();
				break;
			case 'tag-retry':
				this.retryTags(url);
				break;
			case 'tag-follow':
				this.plugin.followTags(url, filterCombos(this.uiOf(url).filter.tags)).catch((e: unknown) => void new Notice(errorText(e)));
				break;
			default:
				// A new action without a case here doesn't compile.
				action satisfies never;
		}
	}

	private uiOf(url: string): SourceUi {
		let ui = this.ui.get(url);
		if (!ui) this.ui.set(url, (ui = newSourceUi()));
		return ui;
	}

	/** Opens a source and closes the others, unless `keep`; or closes it. */
	private toggleSource(url: string, keep: boolean): void {
		this.open = toggleOpen(this.open, url, keep);
		this.render();
		// The one closed may have been above, and long: keep the row selected in sight.
		if (this.open.has(url)) this.contentEl.querySelector(`[data-source="${CSS.escape(url)}"]`)?.scrollIntoView({ block: 'nearest' });
	}

	/** After a check of `url` alone that found nothing: its row went into a closed group, so say so, or open the group if the source is open. */
	private tellQuiet(url: string): void {
		const r = this.result(url);
		if (r?.group !== 'quiet' || this.groupOpen('quiet')) return;
		if (this.open.has(url)) {
			this.groups.quiet = true;
			this.render();
		} else new Notice(`${r.follow.name}: nothing new.`);
	}

	/** Opens or closes a group of sources, or checks those it lists. */
	private actOnGroup(action: 'toggle-group' | 'check-group', group: SourceGroup): void {
		if (action === 'toggle-group') {
			// Finding a source keeps every group open.
			if (this.find.trim()) return;
			this.groups[group] = !this.groups[group];
			this.render();
			return;
		}
		const rows = inbox(this.plugin.follows().follows, this.plugin.results, this.find).find((g) => g.group === group)?.rows ?? [];
		if (rows.length) void this.plugin.check(rows.map((r) => r.follow.url));
	}

	private toggleFolder(url: string, path: string, list: FileList = 'new'): void {
		const c = this.listedCheck(url);
		if (!c) return;
		const ui = this.uiOf(url);
		ui.folders[list].set(path, !folderOpen(c, ui, path, list));
		this.render();
	}

	/** Shows or hides all files. */
	private toggleBrowse(url: string): void {
		const ui = this.uiOf(url);
		ui.browse = !ui.browse;
		this.render();
	}

	/** The last check's result for the source `url`. */
	private result(url: string): SourceResult | undefined {
		return this.plugin.results.get(url);
	}

	/** The check the lists show: what the filter leaves of it. */
	private listedCheck(url: string): SourceCheck | null {
		const c = this.result(url)?.check ?? null;
		return c && narrowed(c, this.uiOf(url).filter, this.plugin.tags.state(c));
	}

	/** Reads what a source's tag filter couldn't. */
	private retryTags(url: string): void {
		const c = this.result(url)?.check;
		if (!c) return;
		this.plugin.tags.read(c, true);
		this.render();
	}

	/** Ticks `paths`, or clears them when all were ticked. */
	private select(url: string, paths: readonly string[]): void {
		toggleAll(this.uiOf(url).selected, paths);
		this.render();
	}

	private selectFolder(url: string, folder: string, list: FileList = 'new'): void {
		const c = this.listedCheck(url);
		if (c) this.select(url, forkableUnder(c, folder, list));
	}

	/** The source `url` as the last check saw it: mirrors and forks come from the head the user is looking at. */
	private forkSource(url: string): { from: CopySource; check: SourceCheck } | null {
		const r = this.result(url);
		if (!r?.check) return null;
		return { from: { url, name: r.follow.name, head: r.check.head, folder: r.follow.folder }, check: r.check };
	}

	private fork(url: string, path: string): void {
		const source = this.forkSource(url);
		if (source) void startFork(this.plugin, source.from, [path]);
	}

	/** Shows a file as it is at the head the user is looking at, before copying it. */
	private preview(url: string, path: string): void {
		const source = this.forkSource(url);
		if (source) void openPreview(this.app, this.plugin.data, source.from, path);
	}

	private mirror(url: string, paths: readonly string[], done?: () => void): void {
		const source = this.forkSource(url);
		if (source) void mirrorFiles(this.plugin, source.from, paths, { done });
	}

	/** Mirrors the ticked files, then clears the ticks. */
	private mirrorSelected(url: string): void {
		const c = this.result(url)?.check;
		if (!c) return;
		const { selected } = this.uiOf(url);
		this.mirror(url, selectedPaths(c, selected), () => {
			selected.clear();
			this.render();
		});
	}

	private unmirror(url: string, path: string): void {
		const r = this.result(url);
		if (r) stopMirroring(this.plugin, r.follow, path);
	}

	/** Overwrites one upstream file's mirrors with what the last check found at head. */
	private updateMirror(url: string, path: string): void {
		const r = this.result(url);
		const change = r?.check?.mirrors.find((m) => m.path === path);
		if (r?.check && change) void updateMirror(this.plugin, r.follow, r.check.head, change);
	}

	/** Shows what the last check found at head beside one upstream file's mirror. */
	private compareMirror(url: string, path: string): void {
		const c = this.result(url)?.check;
		const change = c?.mirrors.find((m) => m.path === path);
		if (c && change) void compareChange(this.app, c.url, c.head, change, change.notes[0]?.path);
	}

	/** Updates every mirror changed upstream, or only the ticked ones; clears the ticks of the files no longer listed. */
	private updateMirrors(url: string, ticked: boolean): void {
		const r = this.result(url);
		if (!r?.check) return;
		const { selected } = this.uiOf(url);
		const changes = ticked ? selectedMirrors(r.check, selected) : r.check.mirrors;
		void updateMirrors(this.plugin, r.follow, r.check.head, changes).then((done) => {
			for (const path of done) selected.delete(path);
			this.render();
		});
	}

	/** Updates the ticked files' forks that aren't edited; clears the ticks of the files that are settled. */
	private updateForks(url: string): void {
		const r = this.result(url);
		if (!r?.check) return;
		const { selected } = this.uiOf(url);
		void updateForks(this.plugin, r.follow, r.check.head, selectedForks(r.check, selected)).then((settled) => {
			for (const path of settled) selected.delete(path);
			this.render();
		});
	}

	/** Forks the ticked files, then clears the ticks. */
	private forkSelected(url: string): void {
		const source = this.forkSource(url);
		if (!source) return;
		const { selected } = this.uiOf(url);
		void startFork(this.plugin, source.from, selectedPaths(source.check, selected), {
			done: () => {
				selected.clear();
				this.render();
			},
		});
	}

	/** Acts on an upstream file that changed under its forks: compare it, or, gone, detach or keep them. */
	private forkChanged(action: 'compare' | 'detach' | 'keep-gone', url: string, path: string): void {
		const c = this.result(url)?.check;
		const change = c?.forks.find((f) => f.path === path);
		if (c && change) actOnForkChange(this.plugin, action, c, change);
	}
}
