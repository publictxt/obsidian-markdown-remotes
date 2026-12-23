// A list's heading in an open source of the check view. Draws only.

import { ticked } from '../../core/check/selection.ts';
import { setAction } from './actions.ts';
import { tickBox } from './file-rows.ts';
import type { SourceUi } from './source-ui.ts';
import { treeItem } from './tree.ts';

/** A list's heading, which opens and closes it; with `tickable`, a tick box for those of its files. */
export function section(parent: HTMLElement, ui: SourceUi, key: keyof SourceUi['sections'], title: string, tickable: readonly string[] = []): HTMLElement | null {
	const item = treeItem(parent, ui.sections[key]);
	setAction(item.self, 'toggle-section', key);
	item.self.addClass('markdown-remotes-section');
	item.inner.setText(title);
	if (tickable.length) tickBox(item, 'select-section', key, ticked(tickable, ui.selected), `Select all ${tickable.length}`);
	return item.children;
}
