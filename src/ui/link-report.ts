// The report of fixing the links of every fork, mirror or note (docs/features/links.md#every-fork-mirror-or-note):
// the Link report view, a tab. First a preview, with a button to fix; then, in the same tab, what was done.

import { ButtonComponent, ItemView, type App, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import { hasFixes, noteLine, readReportState, type LinkScope, type ReportState } from '../links/report.ts';

export const VIEW_TYPE_LINK_REPORT = 'publictxt-link-report';

/** What a preview's **Fix links** does. Kept in memory only: a tab restored from the workspace has none. */
export interface FixAction {
	/** Said beside the button; `null`: nothing. */
	warning: string | null;
	/** Fixes the links, and gives the report of what was done. */
	run: () => Promise<ReportState>;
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
		// A new report: any earlier preview's button is gone with it.
		this.action = null;
		this.render();
		await super.setState(state, result);
	}

	getState(): Record<string, unknown> {
		return this.state ? { ...this.state } : {};
	}

	/** Gives the preview shown its **Fix links**; `null`: none. */
	setAction(action: FixAction | null): void {
		this.action = action;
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
		if (mode === 'preview') this.renderFix(el, state);
		const list = el.createEl('ul');
		for (const r of notes) {
			const item = list.createEl('li');
			const name = item.createEl('a', { text: r.path, href: '#' });
			// Beside the report, which stays open.
			name.addEventListener('click', (e) => {
				e.preventDefault();
				void this.app.workspace.openLinkText(r.path, '', 'tab');
			});
			item.createDiv({ text: noteLine(r, mode), cls: r.error !== null ? 'publictxt-error' : 'publictxt-quiet' });
		}
	}

	/** A preview's **Fix links**, or why there is none. */
	private renderFix(el: HTMLElement, state: ReportState): void {
		if (!hasFixes(state.report)) return;
		const action = this.action;
		if (!action) {
			el.createEl('p', { text: 'Run the command again to fix these links.', cls: 'publictxt-quiet' });
			return;
		}
		const bar = el.createDiv({ cls: 'publictxt-toolbar' });
		const button = new ButtonComponent(bar).setButtonText('Fix links').setCta();
		if (action.warning) bar.createSpan({ text: action.warning, cls: 'publictxt-quiet' });
		button.onClick(async () => {
			button.setDisabled(true).setButtonText('Fixing links…');
			const done = await action.run();
			// The tab may show another report by now.
			if (this.state !== state) return;
			this.state = done;
			this.action = null;
			this.render();
			this.app.workspace.requestSaveLayout();
		});
	}
}
