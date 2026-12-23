// What the user set in a source's filter in the check view (docs/features/check.md#filter): what it
// leaves of a check, and what a click in it does. filter-panel.ts draws it.

import type { SourceCheck } from '../../core/check/check.ts';
import { byCopy, byName, byTag, COPIES, kept, type Copies, type Keep } from '../../core/check/filter.ts';
import { parseCombo } from '../../core/tags/combo.ts';
import { isSet, NO_FILTER, press, sameFilter, type PageTags, type TagFilter } from '../../core/tags/filter.ts';
import { comboFilter } from '../../core/tags/follow.ts';
import type { TagsState } from '../../vault/tags/tags.ts';
import type { CheckAction } from './actions.ts';

/** What the user set in a source's filter. */
export interface FilterUi {
	/** Shown. Hidden, it is kept but leaves nothing out. */
	open: boolean;
	/** Files by the copies the user has of them. */
	copies: Copies;
	/** The name field is shown. Hidden, what is typed is kept but leaves nothing out; so for the tags. */
	nameOpen: boolean;
	/** Typed to find files by name. */
	name: string;
	/** The tags are shown. Until then they aren't read. */
	tagsOpen: boolean;
	tags: TagFilter;
	/** Typed to find a chip. */
	typed: string;
	/** Every chip is shown, not just the first. */
	all: boolean;
}

export function newFilterUi(): FilterUi {
	return { open: false, copies: 'all', nameOpen: false, name: '', tagsOpen: false, tags: NO_FILTER, typed: '', all: false };
}

/** What is typed to find files by name, while that part is shown. */
function nameOf(ui: FilterUi): string {
	return ui.nameOpen ? ui.name.trim() : '';
}

/** The tags set, while that part is shown. */
function tagsOf(ui: FilterUi): TagFilter {
	return ui.tagsOpen ? ui.tags : NO_FILTER;
}

/** Whether the filter needs the source's tags: its tag part is shown. */
export function needsTags(ui: FilterUi): boolean {
	return ui.open && ui.tagsOpen;
}

/** Whether the filter leaves files out. */
export function filtering(ui: FilterUi): boolean {
	return ui.open && (ui.copies !== 'all' || nameOf(ui) !== '' || isSet(tagsOf(ui)));
}

/** Whether the lists show what the filter leaves: it is set, and doesn't wait for tags. Counts are then "3 of 12". */
export function answered(ui: FilterUi, tags: TagsState): boolean {
	return filtering(ui) && (!isSet(tagsOf(ui)) || tags.state === 'ready');
}

/** The last answer of `narrowed`, per filter: the view draws again at every click. */
const last = new WeakMap<FilterUi, { c: SourceCheck; pages: PageTags | null; copies: Copies; name: string; tagFilter: TagFilter; out: SourceCheck }>();

/** `c` with only the changes and files the filter lets through: what the lists show, and their tick boxes are of. */
export function narrowed(c: SourceCheck, ui: FilterUi, tags: TagsState): SourceCheck {
	if (!filtering(ui)) return c;
	const { copies } = ui;
	const name = nameOf(ui);
	const tagFilter = tagsOf(ui);
	const pages = tags.state === 'ready' ? tags.pages : null;
	const was = last.get(ui);
	if (was && was.c === c && was.pages === pages && was.copies === copies && was.name === name && was.tagFilter === tagFilter) return was.out;
	const keeps = [byCopy(c, copies), byName(name), isSet(tagFilter) ? byTag(pages, tagFilter) : null].filter((k): k is Keep => k !== null);
	const out = kept(c, keeps);
	last.set(ui, { c, pages, copies, name, tagFilter, out });
	return out;
}

export type FilterAction = Extract<CheckAction, 'filter' | `filter-${string}` | `tag-${string}`>;

/** Does what a click in the filter does to what is set; `tag` is the chip's, a followed combo's line, or which copies. */
export function filterAction(ui: FilterUi, action: Exclude<FilterAction, 'tag-retry' | 'tag-follow'>, tag: string | undefined): void {
	switch (action) {
		case 'filter':
			ui.open = !ui.open;
			break;
		case 'filter-copies':
			ui.copies = COPIES.find((c) => c === tag) ?? 'all';
			break;
		case 'filter-name':
			ui.nameOpen = !ui.nameOpen;
			break;
		case 'filter-tags':
			ui.tagsOpen = !ui.tagsOpen;
			break;
		case 'tag-include':
		case 'tag-exclude':
			if (tag !== undefined) ui.tags = press(ui.tags, tag, action === 'tag-include' ? 'chip' : 'x');
			break;
		case 'tag-mode':
			ui.tags = { ...ui.tags, mode: ui.tags.mode === 'all' ? 'any' : 'all' };
			break;
		case 'tag-more':
			ui.all = !ui.all;
			break;
		case 'tag-clear':
			ui.tags = NO_FILTER;
			ui.typed = '';
			break;
		case 'tag-combo': {
			// A followed combo sets the filter to it; selected again, it clears it.
			const c = tag === undefined ? null : parseCombo(tag);
			if (c) ui.tags = sameFilter(ui.tags, comboFilter(c)) ? NO_FILTER : comboFilter(c);
			break;
		}
		default:
			action satisfies never;
	}
}
