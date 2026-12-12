// Fixing the links of every fork, mirror or note (docs/features/links.md#every-fork-mirror-or-note): what came of
// each, and the report of it all, before (a preview) and after. Pure: the vault side is vault/links/all.ts.

import { isRecord } from '../validate.ts';

/** What came of fixing one note's links, or would. */
export interface NoteLinks {
	path: string;
	/** Links rewritten, matched ones included. */
	changed: number;
	/** Of those, the broken ones pointed at a note of their name. */
	matched: number;
	/** The broken links no note has the name of, as written. */
	left: string[];
	/** Why it couldn't be done; `null` when it was. */
	error: string | null;
}

/** What the notes are: every fork, every mirror, or every note. */
export type LinkScope = 'fork' | 'mirror' | 'note';

const SCOPES: readonly LinkScope[] = ['fork', 'mirror', 'note'];

/** `preview`: what fixing would do, nothing written; `done`: what it did. */
export type ReportMode = 'preview' | 'done';

/** The report of fixing many notes' links. */
export interface LinkReport {
	mode: ReportMode;
	/** One line saying what came of it all. */
	summary: string;
	/** The notes with something to say, by path: an error, links changed, or broken links left. */
	notes: NoteLinks[];
}

function plural(n: number, word: string): string {
	return n === 1 ? word : `${word}s`;
}

/** The report of `results`, one per note of `scope`. */
export function linkReport(results: readonly NoteLinks[], scope: LinkScope, mode: ReportMode): LinkReport {
	const total = results.length;
	const done = results.filter((r) => r.error === null);
	const sum = (f: (r: NoteLinks) => number) => done.reduce((n, r) => n + f(r), 0);
	const changed = sum((r) => r.changed);
	const matched = sum((r) => r.matched);
	const left = sum((r) => r.left.length);
	const touched = done.filter((r) => r.changed > 0).length;
	const failed = results.length - done.length;
	const fix = mode === 'preview' ? 'Would fix' : 'Fixed';

	const parts: string[] = [];
	if (changed === 0) parts.push(`No links to fix in ${total} ${plural(total, scope)}.`);
	else parts.push(`${fix} ${changed} ${plural(changed, 'link')} in ${touched} of ${total} ${plural(total, scope)}${matched ? `, ${matched} by matching` : ''}.`);
	if (left) parts.push(`${left} broken ${plural(left, 'link')} ${left === 1 ? 'has no note of its name' : 'have no note of their name'}.`);
	if (failed) {
		const as = mode === 'preview' ? (failed === 1 ? 'it is' : 'they are') : failed === 1 ? 'it was' : 'they were';
		parts.push(`${failed} ${plural(failed, scope)} ${mode === 'preview' ? 'would be ' : ''}left as ${as}.`);
	}

	const notes = results.filter((r) => r.error !== null || r.changed > 0 || r.left.length > 0);
	notes.sort((a, b) => a.path.localeCompare(b.path));
	return { mode, summary: parts.join(' '), notes };
}

/** Whether fixing would change `r`'s links. */
export function canFix(r: NoteLinks): boolean {
	return r.error === null && r.changed > 0;
}

/** Whether a preview has links to fix. */
export function hasFixes(report: LinkReport): boolean {
	return report.notes.some(canFix);
}

/** What came of one note, or would, as a line under its path. */
export function noteLine(r: NoteLinks, mode: ReportMode): string {
	if (r.error !== null) return `Left: ${r.error}`;
	const parts: string[] = [];
	const fix = mode === 'preview' ? 'Would fix' : 'Fixed';
	if (r.changed) parts.push(`${fix} ${r.changed} ${plural(r.changed, 'link')}${r.matched ? `, ${r.matched} by matching` : ''}.`);
	if (r.left.length) parts.push(`No note of its name: ${r.left.join(', ')}`);
	return parts.join(' ');
}

/** A report as a tab keeps it: its title, what it is of (`null` in a tab saved before that was kept), and the report. */
export interface ReportState {
	title: string;
	scope: LinkScope | null;
	report: LinkReport;
}

/** A tab's saved state, if it is a report; `null` otherwise. A tab saved before previews is a report of a fix done. */
export function readReportState(v: unknown): ReportState | null {
	if (!isRecord(v) || typeof v.title !== 'string' || !isRecord(v.report)) return null;
	const { summary, notes, mode } = v.report;
	if (typeof summary !== 'string' || !Array.isArray(notes)) return null;
	if (mode !== undefined && mode !== 'preview' && mode !== 'done') return null;
	const read: NoteLinks[] = [];
	for (const n of notes as unknown[]) {
		if (!isRecord(n) || typeof n.path !== 'string') return null;
		const { changed, matched, left, error } = n;
		if (typeof changed !== 'number' || typeof matched !== 'number') return null;
		if (!Array.isArray(left) || !left.every((l) => typeof l === 'string')) return null;
		if (error !== null && typeof error !== 'string') return null;
		read.push({ path: n.path, changed, matched, left, error });
	}
	const scope = SCOPES.find((s) => s === v.scope) ?? null;
	return { title: v.title, scope, report: { mode: mode ?? 'done', summary, notes: read } };
}
