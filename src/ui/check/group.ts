// The check view's list of sources, in groups (docs/features/check.md#sources). Draws only, as
// source.ts does.

import type { InboxGroup, SourceGroup } from '../../core/check/inbox.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import type { SourceResult } from '../../vault/check/check.ts';
import { actionAttrs, setAction } from './actions.ts';
import { treeItem } from './tree.ts';

const TITLES: Record<SourceGroup, string> = {
	needs: 'Needs you',
	new: 'New to read',
	moved: 'New commits',
	quiet: 'Nothing new',
	unchecked: 'Not checked this session',
};

/** Which groups show their sources, until the user says otherwise: all but those with nothing new. */
export function newGroupsOpen(): Record<SourceGroup, boolean> {
	return { needs: true, new: true, moved: true, quiet: false, unchecked: true };
}

/** A group's heading, which opens and closes it. Returns where its sources go, or `null` when closed. */
export function renderGroup(parent: HTMLElement, { group, rows }: InboxGroup<Follow, SourceResult>, open: boolean, busy: boolean): HTMLElement | null {
	const item = treeItem(parent, open);
	item.self.addClass('markdown-remotes-group');
	setAction(item.self, 'toggle-group', group);
	item.inner.setText(TITLES[group]);
	item.self.createSpan({ cls: 'markdown-remotes-count', text: String(rows.length) });
	if (group === 'moved') {
		item.self.createEl('button', { text: 'Check these', attr: { ...actionAttrs('check-group', group), 'aria-label': 'Check the sources with new commits', ...(busy ? { disabled: 'true' } : {}) } });
	}
	item.children?.addClass('markdown-remotes-group-sources');
	return item.children;
}
