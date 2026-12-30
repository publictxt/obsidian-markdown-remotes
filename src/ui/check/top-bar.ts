// The buttons over the check view's list of sources, for all of them. Draws only.

import { setIcon } from 'obsidian';
import { actionAttrs, type CheckAction } from './actions.ts';

/** The actions on every source at once. */
export type AllAction = Extract<CheckAction, `${string}-all`>;

/** `progress`: what is running, when a check or a peek is; both then wait. */
export function topBar(parent: HTMLElement, progress: string | null): void {
	const bar = parent.createDiv({ cls: 'markdown-remotes-top-bar' });
	const busy: Record<string, string> = progress === null ? {} : { disabled: 'true' };
	bar.createEl('button', { text: 'Peek all', cls: 'mod-cta', attr: { ...actionAttrs('peek-all'), 'aria-label': 'See which sources have new commits, fetching nothing', ...busy } });
	bar.createEl('button', { text: 'Check all', attr: { ...actionAttrs('check-all'), 'aria-label': 'Fetch and check every source, one after the other', ...busy } });
	bar.createSpan({ cls: 'markdown-remotes-quiet markdown-remotes-progress', text: progress ?? '', attr: { role: 'status' } });
	iconButton(bar, 'expand-all', 'chevrons-up-down', 'Expand all groups and the open source’s sections and folders');
	iconButton(bar, 'collapse-all', 'chevrons-down-up', 'Collapse all sections and folders, close the source and reset groups');
}

function iconButton(bar: HTMLElement, action: AllAction, icon: string, label: string): void {
	setIcon(bar.createEl('button', { cls: 'clickable-icon', attr: { ...actionAttrs(action), 'aria-label': label } }), icon);
}
