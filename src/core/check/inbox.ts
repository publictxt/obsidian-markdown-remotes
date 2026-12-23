// The check view's list of sources (docs/features/check.md#sources): every followed source,
// checked or not, in groups by what it needs. Pure.

import { isUpToDate, type SourceCheck } from './check.ts';
import { hasWords } from './filter.ts';
import { changesIn } from './selection.ts';

/**
 * What a check of a source left to do: `needs`: an error, or copies changed upstream; `new`:
 * only pages to read; `quiet`: neither.
 */
export type FoundGroup = 'needs' | 'new' | 'quiet';

/** The groups, in the order they are listed; `moved`: a peek found new commits; `unchecked`: no check since the plugin loaded. */
export const GROUPS = ['needs', 'new', 'moved', 'quiet', 'unchecked'] as const satisfies readonly (FoundGroup | 'moved' | 'unchecked')[];

export type SourceGroup = (typeof GROUPS)[number];

/**
 * The group of a source just checked; `null`: the check failed. What's new counts as a closed
 * source's summary does: without what is up to date. With followed tags, other changes alone
 * don't ask to be read.
 */
export function groupOf(c: SourceCheck | null): FoundGroup {
	if (c === null || c.mirrors.length || c.forks.length) return 'needs';
	return changesIn(c, 'new').some((ch) => !isUpToDate(c, ch)) ? 'new' : 'quiet';
}

/** A followed source, and what its last check found; `null`: not checked. */
export interface InboxRow<F, R> {
	follow: F;
	result: R | null;
}

export interface InboxGroup<F, R> {
	group: SourceGroup;
	rows: InboxRow<F, R>[];
}

/**
 * The sources by group, each group in the order of `follows`, those with no source left out. A
 * result keeps the group its check gave it, so a source stays put while it is dealt with.
 * `moved`: whether a peek found new commits: that lifts a source out of the groups with nothing
 * to do. `find`: only sources whose name has every word of it.
 */
export function inbox<F extends { url: string; name: string }, R extends { group: FoundGroup }>(follows: readonly F[], results: ReadonlyMap<string, R>, moved: (follow: F) => boolean, find = ''): InboxGroup<F, R>[] {
	const rows = follows.filter((f) => hasWords(f.name, find)).map((follow) => ({ follow, result: results.get(follow.url) ?? null }));
	const groupIn = ({ follow, result }: InboxRow<F, R>): SourceGroup => {
		const found = result?.group ?? 'unchecked';
		return (found === 'quiet' || found === 'unchecked') && moved(follow) ? 'moved' : found;
	};
	return GROUPS.map((group) => ({ group, rows: rows.filter((r) => groupIn(r) === group) })).filter((g) => g.rows.length > 0);
}

/** The open sources after a click on `url`'s row: it closes, or opens and closes the others, unless `keep`. */
export function toggleOpen(open: ReadonlySet<string>, url: string, keep: boolean): Set<string> {
	const next = new Set(keep || open.has(url) ? open : []);
	if (open.has(url)) next.delete(url);
	else next.add(url);
	return next;
}
