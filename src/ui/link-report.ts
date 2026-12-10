// The report of fixing the links of every fork, mirror or note (docs/features/links.md#every-fork-mirror-or-note):
// the Link report view, a tab. First a preview, with a button to fix; then, in the same tab, what was done.

import { ButtonComponent, ItemView, type App, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import { canFix, hasFixes, noteLine, readReportState, type LinkScope, type ReportState } from '../links/report.ts';

export const VIEW_TYPE_LINK_REPORT = 'publictxt-link-report';

/** What a preview's **Fix links** does. Kept in memory only: a tab restored from the workspace has none. */
export interface FixAction {
	/** Said beside the button; `null`: nothing. */
	warning: string | null;
	/** Fixes the links of the notes at `paths`, and gives the report of what was done. */
	run: (paths: string[]) => Promise<ReportState>;
}

/**
 * Shows `state` in the report tab of its scope, opened if there is none, with `action` if it is a
 * preview with links to fix.
 */
export async function showReport(app: App, state: ReportState, action: FixAction | null): Promise<void> {
	const { workspace } = app;
	const open = workspace.getLeavesOfType(VIEW_TYPE_LINK_REPORT).find((l) => scopeOf(l) === state.scope);
	const leaf = open ?? workspace.getLeaf('tab');
	await leaf.setViewState({ type: VIEW_TYPE_LINK_REPORT, active: true, state: { ...state } });
	await leaf.loadIfDeferred();
	if (leaf.view instanceof LinkReportView) leaf.view.setAction(action);
	await workspace.revealLeaf(leaf);
}

/** The scope of the report in `leaf`, as saved; `null` when none or unknown. */
function scopeOf(leaf: WorkspaceLeaf): LinkScope | null {
	return readReportState(leaf.getViewState().state)?.scope ?? null;
}

/** A report in a tab. Kept with the workspace, so it is there after a restart, until the tab is closed. */
export class LinkReportView extends ItemView {
	private state: ReportState | null = null;
	private action: FixAction | null = null;
	/** The paths of the notes a preview's **Fix links** fixes. */
	private chosen = new Set<string>();

	getViewType(): string {
		return VIEW_TYPE_LINK_REPORT;
	}

	getDisplayText(): string {
		return this.state?.title ?? 'Link report';
	}

	getIcon(): string {
		return 'link';
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		this.state = readReportState(state);
		// A new report: any earlier preview's button and choice are gone with it.
		this.action = null;
		this.chosen.clear();
		this.render();
		await super.setState(state, result);
	}

	getState(): Record<string, unknown> {
		return this.state ? { ...this.state } : {};
	}

	/** Gives the preview shown its **Fix links**, every note it would fix chosen; `null`: none. */
	setAction(action: FixAction | null): void {
		this.action = action;
		this.chosen = new Set(action ? (this.state?.report.notes ?? []).filter(canFix).map((r) => r.path) : []);
		this.render();
	}

	async onOpen(): Promise<void> {
		this.render();
	}

	private render(): void {
		const el = this.contentEl;
		el.empty();
		const state = this.state;
		if (!state) {
			el.createEl('p', { text: 'No report.', cls: 'publictxt-quiet' });
			return;
		}
		el.addClass('publictxt-link-report');
		el.createEl('h4', { text: state.title });
		const { mode, summary, notes } = state.report;
		el.createEl('p', { text: summary });
		// Above the list, filled once the list's boxes are made.
		const bar = mode === 'preview' && hasFixes(state.report) ? el.createDiv({ cls: 'publictxt-toolbar' }) : null;
		const boxes = new Map<string, HTMLInputElement>();
		let update = () => {};
		const list = el.createEl('ul');
		for (const r of notes) {
			const item = list.createEl('li');
			const head = item.createDiv();
			if (bar && this.action && canFix(r)) {
				const box = head.createEl('input', { type: 'checkbox' });
				box.checked = this.chosen.has(r.path);
				box.addEventListener('change', () => {
					if (box.checked) this.chosen.add(r.path);
					else this.chosen.delete(r.path);
					update();
				});
				boxes.set(r.path, box);
			}
			const name = head.createEl('a', { text: r.path, href: '#' });
			// Beside the report, which stays open.
			name.addEventListener('click', (e) => {
				e.preventDefault();
				void this.app.workspace.openLinkText(r.path, '', 'tab');
			});
			item.createDiv({ text: noteLine(r, mode), cls: r.error !== null ? 'publictxt-error' : 'publictxt-quiet' });
		}
		if (bar) update = this.renderFix(bar, state, boxes);
	}

	/** A preview's **Fix links** and **Select all**, or why there are none. Gives what redraws them as the choice changes. */
	private renderFix(bar: HTMLElement, state: ReportState, boxes: ReadonlyMap<string, HTMLInputElement>): () => void {
		const action = this.action;
		if (!action) {
			bar.createSpan({ text: 'Run the command again to fix these links.', cls: 'publictxt-quiet' });
			return () => {};
		}
		const button = new ButtonComponent(bar).setCta();
		const all = new ButtonComponent(bar);
		if (action.warning) bar.createSpan({ text: action.warning, cls: 'publictxt-quiet' });
		const update = () => {
			const n = this.chosen.size;
			button.setButtonText(n === 0 ? 'Fix links' : `Fix links in ${n} ${n === 1 ? 'note' : 'notes'}`).setDisabled(n === 0);
			all.setButtonText(n === boxes.size ? 'Select none' : 'Select all');
		};
		all.onClick(() => {
			const on = this.chosen.size !== boxes.size;
			for (const [path, box] of boxes) {
				box.checked = on;
				if (on) this.chosen.add(path);
				else this.chosen.delete(path);
			}
			update();
		});
		button.onClick(async () => {
			const paths = [...this.chosen];
			if (paths.length === 0) return;
			button.setDisabled(true).setButtonText('Fixing links…');
			all.setDisabled(true);
			for (const box of boxes.values()) box.disabled = true;
			const done = await action.run(paths);
			// The tab may show another report by now.
			if (this.state !== state) return;
			this.state = done;
			this.action = null;
			this.chosen.clear();
			this.render();
			this.app.workspace.requestSaveLayout();
		});
		update();
		return update;
	}
}
