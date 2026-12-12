// Fixing the links of every fork, mirror or note (docs/features/links.md#every-fork-mirror-or-note): a preview
// first, nothing written, in a tab; its Fix links then fixes the notes it listed, and the tab says what was done.

import { Notice, type App } from 'obsidian';
import { errorText } from '../remote/vault-host.ts';
import { scanForks, scanMirrors } from '../sources/forks.ts';
import type { Dialogs, FixAction } from '../vault/dialogs.ts';
import { linkReport, type LinkScope, type NoteLinks, type ReportState } from '../core/links/report.ts';
import { workOn } from './run.ts';

/** What fixing a mirror's links comes to: written back at its next update. */
const MIRROR_NOTE = 'A mirror is upstream’s copy: its next update writes its links back as upstream wrote them.';

const TITLES: Record<LinkScope, string> = { fork: 'Fork links', mirror: 'Mirror links', note: 'Vault links' };

/** The "Fix links in all forks", "… all mirrors" and "… all notes" commands: a preview of it first. */
export async function fixAllLinks(app: App, dialogs: Dialogs, scope: LinkScope): Promise<void> {
	const paths = pathsOf(app, scope);
	if (paths.length === 0) {
		new Notice(`No ${scope}s in the vault.`);
		return;
	}
	const results = await pass(app, paths, scope, true);
	const state: ReportState = { title: TITLES[scope], scope, report: linkReport(results, scope, 'preview') };
	const fixable = results.filter((r) => r.error === null && r.changed > 0).map((r) => r.path);
	const action: FixAction | null = fixable.length
		? {
				warning: hasMirror(app, scope, fixable) ? MIRROR_NOTE : null,
				run: async (chosen) => {
					// Only the notes chosen of those the preview said would change; the rest as the preview found them.
					const fixed = new Map((await pass(app, chosen, scope, false)).map((r) => [r.path, r]));
					const done = results.map((r) => fixed.get(r.path) ?? r);
					return { ...state, report: linkReport(done, scope, 'done') };
				},
			}
		: null;
	await dialogs.showLinkReport(state, action);
}

function pathsOf(app: App, scope: LinkScope): string[] {
	if (scope === 'fork') return scanForks(app).map((f) => f.path);
	if (scope === 'mirror') return scanMirrors(app).map((f) => f.path);
	return app.vault.getMarkdownFiles().map((f) => f.path);
}

/** Whether any of `paths` is a mirror. */
function hasMirror(app: App, scope: LinkScope, paths: readonly string[]): boolean {
	if (scope !== 'note') return scope === 'mirror';
	const mirrors = new Set(scanMirrors(app).map((f) => f.path));
	return paths.some((p) => mirrors.has(p));
}

/** Each note of `paths` in turn, behind a progress notice: fixed, or with `dryRun` only looked at. */
async function pass(app: App, paths: readonly string[], scope: LinkScope, dryRun: boolean): Promise<NoteLinks[]> {
	const doing = dryRun ? 'Checking' : 'Fixing';
	const progress = new Notice(`${doing} links…`, 0);
	const results: NoteLinks[] = [];
	try {
		for (const [i, path] of paths.entries()) {
			progress.setMessage(`${doing} links in ${scope} ${i + 1} of ${paths.length}…`);
			results.push(await fixOne(app, path, dryRun, scope === 'note' ? 0 : undefined));
		}
	} finally {
		progress.hide();
	}
	return results;
}

/**
 * Fixes the links of the note at `path`, or with `dryRun` says what it would. `waitMs`: how long to
 * wait for Obsidian to read it. Never throws: what went wrong is in the result.
 */
async function fixOne(app: App, path: string, dryRun: boolean, waitMs: number | undefined): Promise<NoteLinks> {
	const file = app.vault.getFileByPath(path);
	if (!file) return { path, changed: 0, matched: 0, left: [], error: 'It is gone.' };
	try {
		const t = await workOn(app, file, { convert: true, match: true }, { dryRun, waitMs });
		return { path, changed: t.changed, matched: t.matched, left: t.left, error: null };
	} catch (e) {
		return { path, changed: 0, matched: 0, left: [], error: errorText(e) };
	}
}
