// A source's row in the check view: its name, what its last check found, and its check button. Draws only.

import { setIcon } from 'obsidian';
import { isUpToDate, type SourceCheck } from '../../core/check/check.ts';
import type { Peek, PeekNews } from '../../core/check/peek.ts';
import type { InboxRow } from '../../core/check/inbox.ts';
import { changesIn } from '../../core/check/selection.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import { isLocalRepo } from '../../core/sources/repo-url.ts';
import { ago } from '../../core/time.ts';
import type { CheckFrom } from '../../settings.ts';
import type { SourceResult } from '../../vault/check/check.ts';
import { actionAttrs, setAction } from './actions.ts';
import { treeFlair, treeItem } from './tree.ts';

/** What a source offers besides what its check found. */
export interface SourceOffers {
	/** Where it is checked from, for a hosted source with a local copy; `null`: no choice. */
	from: CheckFrom | null;
	/** A check is running: the choice, and another check, wait. */
	busy: boolean;
	/** This source is the one being checked. */
	now: boolean;
	/** ISO datetime of its last check, in this session or before; `null`: never. */
	checkedAt: string | null;
	/** What the peek since then says; `null`: none. */
	peek: { news: PeekNews; error: Peek['error'] } | null;
}

/** The source's row, which opens and closes it once checked. Returns where its details go, or `null` when closed. */
export function sourceRow(source: HTMLElement, { follow, result }: InboxRow<Follow, SourceResult>, open: boolean, offers: SourceOffers): HTMLElement | null {
	const local = isLocalRepo(follow.url);
	const item = treeItem(source, result ? open : undefined);
	item.self.addClass('markdown-remotes-source-head');
	if (result) setAction(item.self, 'toggle-source');
	item.inner.createEl('a', { text: follow.name, attr: { 'data-open': follow.path, 'aria-label': local ? 'Local source' : follow.url } });
	if (result?.check) {
		const branch = item.inner.createSpan({ cls: 'markdown-remotes-branch' });
		setIcon(branch, 'git-branch');
		branch.appendText(result.check.head.branch);
	}
	const when = offers.checkedAt === null ? 'Never checked' : `Checked ${ago(offers.checkedAt, new Date())}`;
	const status = offers.now ? 'Checking…' : flair(result, offers.peek, when);
	if (status === NOTHING_NEW) {
		const done = item.self.createSpan({ cls: 'markdown-remotes-settled', attr: { 'aria-label': status } });
		setIcon(done, 'check');
	} else treeFlair(item, status, offers.peek?.error ?? undefined);
	checkButton(item.self, follow.name, when, offers.busy);
	return item.children;
}

const NOTHING_NEW = 'Nothing new';
const PEEK_TEXT: Record<PeekNews, string> = { moved: 'New commits', same: 'No new commits', failed: 'Can\'t be reached' };

/** What a row says: what the check found and the peek adds to it; not checked, the peek, or when it last was (`when`). */
function flair(result: SourceResult | null, peek: SourceOffers['peek'], when: string): string {
	if (!result) return peek ? PEEK_TEXT[peek.news] : when;
	if (!peek || peek.news === 'same') return summary(result);
	// Nothing found, then new commits: only the last still holds.
	if (peek.news === 'moved' && result.group === 'quiet') return PEEK_TEXT.moved;
	return `${summary(result)} · ${PEEK_TEXT[peek.news]}`;
}

/** Checks this source alone. */
function checkButton(row: HTMLElement, name: string, when: string, busy: boolean): void {
	const button = row.createEl('button', { cls: 'clickable-icon', attr: { ...actionAttrs('check-source'), 'aria-label': `Check ${name}. ${when}.`, ...(busy ? { disabled: 'true' } : {}) } });
	setIcon(button, 'refresh-cw');
}

/** What a closed source still says: `New 4 · Other 3 · Mirrors 2 · Forks 1`; other changes only with followed tags, and only those not up to date. */
function summary(r: SourceResult): string {
	if (r.check === null) return 'Error';
	const counts: [string, number][] = [
		['New', news(r.check, 'new')],
		['Other', news(r.check, 'other')],
		['Mirrors', r.check.mirrors.length],
		['Forks', r.check.forks.length],
	];
	const parts = counts.filter(([, n]) => n > 0).map(([label, n]) => `${label} ${n}`);
	return parts.join(' · ') || NOTHING_NEW;
}

/** How many changes in `list` aren't dealt with yet: a closed source counts only those. */
function news(c: SourceCheck, list: 'new' | 'other'): number {
	return changesIn(c, list).filter((ch) => !isUpToDate(c, ch)).length;
}
