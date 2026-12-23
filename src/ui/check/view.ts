// The check view: the followed sources, with what the last check of each found
// (docs/features/check.md). It draws the list and routes clicks and typing: group.ts and source.ts
// draw its parts, copy-actions.ts and list-actions.ts do what a click asks.

import { debounce, ItemView, Notice, type WorkspaceLeaf } from 'obsidian';
import type MarkdownRemotesPlugin from '../../main.ts';
import { GROUPS, inbox, toggleOpen, type InboxRow, type SourceGroup } from '../../core/check/inbox.ts';
import { checkFromOf } from '../../core/remote/fetch-from.ts';
import { FOLLOWS_FOLDER, type Follow } from '../../core/sources/follow-note.ts';
import type { SourceResult } from '../../vault/check/check.ts';
import { UNREAD } from '../../vault/tags/tags.ts';
import { checkAction, type CheckAction } from './actions.ts';
import { actOnFile, actOnFiles, type Clicked } from './copy-actions.ts';
import { redrawChips } from './filter-panel.ts';
import { needsTags } from './filter-ui.ts';
import { newGroupsOpen, renderGroup } from './group.ts';
import { keepFocus } from './keep-focus.ts';
import { actOnLists } from './list-actions.ts';
import { renderSource } from './source.ts';
import { newSourceUi, type SourceUi } from './source-ui.ts';

/** From how many sources on they can be found by name: fewer are seen at once. */
const FIND_FROM = 6;

export const VIEW_TYPE_CHECK = 'markdown-remotes-check';

export class CheckView extends ItemView {
	private readonly plugin: MarkdownRemotesPlugin;
	/** What the user opened, closed and ticked, per source key. Kept across checks, gone with the view. */
	private readonly ui = new Map<string, SourceUi>();
	/** The keys of the sources showing what their check found. Not `open`: Obsidian's View has a method of that name, untyped. */
	private openSources: ReadonlySet<string> = new Set();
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
		const { results } = this.plugin;
		const { follows, duplicates, invalid } = this.plugin.follows();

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
			const list = renderGroup(el, g, this.groupOpen(g.group));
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
		const open = row.result !== null && this.openSources.has(url);
		const check = row.result?.check;
		// The tag filter is in use: the first time, and after a check that found another head.
		if (check && needsTags(ui.filter) && open) this.plugin.tags.read(check);
		const tags = check ? this.plugin.tags.state(check) : UNREAD;
		renderSource(el, row, open, ui, { from: checkFromOf(data, name, url), busy: checking !== null, now: checking === url, checkedAt: data.state[url]?.checkedAt ?? null }, tags);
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
		if (action === 'toggle-group') {
			const group = GROUPS.find((g) => g === path);
			if (group) this.toggleGroup(group);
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

	/** Runs `action` on the source `url`; `path` is the file, folder, list or tag it is about, if any. */
	private act(action: Exclude<CheckAction, 'toggle-source' | 'toggle-group'>, url: string, path: string | undefined): void {
		const { plugin } = this;
		switch (action) {
			case 'check-source':
				void plugin.check(url).then(() => this.tellQuiet(url));
				return;
			case 'from-local':
			case 'from-remote':
				void plugin.checkFrom(url, action === 'from-local' ? 'local' : 'remote').then(() => this.tellQuiet(url));
				return;
			case 'snapshot':
				void plugin.snapshot(url);
				return;
			case 'ack':
				void plugin.acknowledge(url);
				return;
		}
		// The rest are about what its last check found.
		const r = this.result(url);
		if (!r?.check) return;
		const on: Clicked = { plugin, follow: r.follow, check: r.check, ui: this.uiOf(url), render: () => this.render() };
		switch (action) {
			case 'preview':
			case 'mirror':
			case 'unmirror':
			case 'update-mirror':
			case 'compare-mirror':
			case 'fork':
			case 'compare':
			case 'detach':
			case 'keep-gone':
				if (path) actOnFile(on, action, path);
				break;
			case 'mirror-selected':
			case 'fork-selected':
			case 'update-mirrors':
			case 'update-selected-mirrors':
			case 'update-forks':
				actOnFiles(on, action);
				break;
			default:
				actOnLists(on, action, path);
				// The name field, shown: ready to type in.
				if (action === 'filter-name') this.contentEl.querySelector<HTMLElement>(`[data-source="${CSS.escape(url)}"] [data-find="name"]`)?.focus();
		}
	}

	private uiOf(url: string): SourceUi {
		let ui = this.ui.get(url);
		if (!ui) this.ui.set(url, (ui = newSourceUi()));
		return ui;
	}

	/** Opens a source and closes the others, unless `keep`; or closes it. */
	private toggleSource(url: string, keep: boolean): void {
		this.openSources = toggleOpen(this.openSources, url, keep);
		this.render();
		// The one closed may have been above, and long: keep the row selected in sight.
		if (this.openSources.has(url)) this.contentEl.querySelector(`[data-source="${CSS.escape(url)}"]`)?.scrollIntoView({ block: 'nearest' });
	}

	/** After a check of `url` that found nothing: its row went into a closed group, so say so, or open the group if the source is open. */
	private tellQuiet(url: string): void {
		const r = this.result(url);
		if (r?.group !== 'quiet' || this.groupOpen('quiet')) return;
		if (this.openSources.has(url)) {
			this.groups.quiet = true;
			this.render();
		} else new Notice(`${r.follow.name}: nothing new.`);
	}

	/** Opens or closes a group of sources; finding a source keeps every group open. */
	private toggleGroup(group: SourceGroup): void {
		if (this.find.trim()) return;
		this.groups[group] = !this.groups[group];
		this.render();
	}

	/** The last check's result for the source `url`. */
	private result(url: string): SourceResult | undefined {
		return this.plugin.results.get(url);
	}
}
