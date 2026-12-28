// Updating forks from upstream (docs/features/fork-update.md): the Obsidian side of update.ts.
// What a compare's fork actions and the check view's write. Each action ends with
// the file's fork settled, and the file off the last check's list.

import { pluginFolders } from '../copy/place.ts';
import { App, Notice, type TFile } from 'obsidian';
import { sourceLink } from '../../core/copy/source-link.ts';
import type MarkdownRemotesPlugin from '../../main.ts';
import { isSettled, theFork, type ForkChange } from '../../core/check/check.ts';
import { copiesOf, isFrom } from '../../core/copy/copy.ts';
import { isEdited } from '../../core/copy/edited.ts';
import { isWrapped, wrap } from '../../core/copy/review.ts';
import { checkBeforeCopy } from '../copy/risk.ts';
import { FROM_VAULT } from '../../core/copy/origin.ts';
import { copiedFromVault, noteParts as parts, overwriteWithProvenance } from '../copy/copy.ts';
import { markReplaced, scanForks } from '../sources/forks.ts';
import type { Head } from '../../core/remote/host.ts';
import { errorText, vaultHost } from '../remote/vault-host.ts';
import { clearForkMeta, readForkMeta, SEEN_GONE, setForkSeen, setReview, writeForkMeta, type ForkMeta } from '../../core/sources/fork-meta.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import { copyOf, leafShowing, type CompareInfo } from '../compare/compare.ts';
import type { Compare } from '../../core/compare/compare.ts';
import { newForkMeta } from '../../core/fork/fork.ts';
import { linkNew } from '../links/links.ts';
import { writeFork } from './fork.ts';
import { alongsidePath, forksSettled, forksUpdatedText, noForksUpdated, updatedMeta, type ForksUpdated } from '../../core/fork/update.ts';

/** The fork of `c` and its text. Throws if it is gone or no longer a fork of that file. */
async function forkOf(app: App, c: Compare): Promise<{ file: TFile; text: string; meta: ForkMeta }> {
	const copy = await copyOf(app, c);
	if (copy.mirror || !('seen' in copy.meta)) throw new Error(`${c.note} is no longer a fork of ${c.path}.`);
	return { ...copy, meta: copy.meta };
}

/** Replaces the copy's text with upstream's and rewrites its provenance. The caller asks first. */
export async function overwrite(plugin: MarkdownRemotesPlugin, c: Compare, info: CompareInfo): Promise<void> {
	if (copiedFromVault(await plugin.currentRepo(), info.text)) throw new Error(FROM_VAULT);
	const { app } = plugin;
	const { file, text: before, meta } = await forkOf(app, c);
	// Wrapped for review, it stays wrapped.
	const wrapped = isWrapped(before);
	await overwriteWithProvenance(app, file, before, wrapped ? wrap(info.text) : info.text, (front) => {
		writeForkMeta(front, updatedMeta(meta, c, c.blob, new Date()), sourceLink(plugin.data, info.follow, c.path));
		setReview(front, wrapped);
	});
	plugin.forkSettled(c.source, c.path);
	new Notice(`Updated ${c.note} from ${info.follow.name}.`);
	void linkNew(app, [file], { convert: true, match: false });
}

/** Writes upstream beside the copy as a new fork, `name (up-nn).md`, which replaces it, and shows it where the copy was. */
export async function writeAlongside(plugin: MarkdownRemotesPlugin, c: Compare, info: CompareInfo): Promise<void> {
	if (copiedFromVault(await plugin.currentRepo(), info.text)) throw new Error(FROM_VAULT);
	const { app, data } = plugin;
	const path = alongsidePath(c.note, (p) => app.vault.getAbstractFileByPath(p) !== null);
	// Beside a copy wrapped for review, wrapped too.
	const wrapped = isWrapped((await forkOf(app, c)).text);
	const file = await writeFork(app, { kind: 'fork', folders: pluginFolders(app, data) }, path, info.text, newForkMeta(info.follow, c.path, c, c.blob, new Date()), sourceLink(plugin.data, info.follow, c.path), wrapped);
	await markReplaced(app, [c.note], file);
	plugin.forkSettled(c.source, c.path);
	new Notice(`Wrote upstream to ${file.path}.`);
	void linkNew(app, [file], { convert: true, match: false });
	await (leafShowing(app, c.note) ?? app.workspace.getLeaf('tab')).openFile(file);
}

/** Changes no text: the fork has seen this version. */
export async function keepMine(plugin: MarkdownRemotesPlugin, c: Compare): Promise<void> {
	const { meta } = await forkOf(plugin.app, c);
	if (!isSettled(meta, c.blob)) await setSeen(plugin.app, c.note, c.blob);
	plugin.forkSettled(c.source, c.path);
}

async function setSeen(app: App, path: string, seen: string): Promise<void> {
	const file = app.vault.getFileByPath(path);
	if (file) await app.fileManager.processFrontMatter(file, (front: Record<string, unknown>) => setForkSeen(front, seen));
}

/** Gone upstream: the note stays a fork and stops being listed, until the file is back. */
export async function keepGone(plugin: MarkdownRemotesPlugin, url: string, change: ForkChange): Promise<void> {
	await setSeen(plugin.app, change.fork.path, SEEN_GONE);
	plugin.forkSettled(url, change.path);
}

/** Gone upstream: removes the `fork_*` keys from its fork. The caller asks first. */
export async function detach(plugin: MarkdownRemotesPlugin, url: string, change: ForkChange): Promise<void> {
	const file = plugin.app.vault.getFileByPath(change.fork.path);
	if (file) await plugin.app.fileManager.processFrontMatter(file, (front: Record<string, unknown>) => clearForkMeta(front));
	plugin.forkSettled(url, change.path);
	new Notice(`${change.fork.path} is no longer a fork.`);
}

/**
 * Overwrites the fork of each of the files `changes` that isn't edited with upstream's version at
 * `head`; those edited, or that may be, are left, and named. Head's versions are checked first,
 * and asked about once: a file left out stays listed. A settled fork isn't written. A file
 * leaves the last check once its fork is settled. Gives the files that did.
 */
export async function updateForks(plugin: MarkdownRemotesPlugin, source: Follow, head: Head, changes: readonly ForkChange[]): Promise<string[]> {
	const { app, data } = plugin;
	const total = noForksUpdated();
	const settled: string[] = [];
	const written: TFile[] = [];
	let notUpdated: string | null = null;
	try {
		const todo = changes.filter((c): c is ForkChange & { blob: string } => c.blob !== null);
		// Once for all: the fork now, else the check's, as the metadata cache may lag a write.
		const scan = scanForks(app);
		const forkNow = (c: ForkChange) => theFork(copiesOf(scan, source, c.path)) ?? c.fork;
		// Head's versions and those forked from, in one go; one that can't be read is left out.
		const wanted = todo.flatMap((c) => [c.blob, c.fork.meta.blob, forkNow(c).meta.blob]);
		const texts = await vaultHost(app, data).blobs(source.url, [...new Set(wanted)]);
		const pages = todo.flatMap((c) => {
			const text = texts.get(c.blob);
			return text === undefined ? [] : [{ path: c.path, text }];
		});
		const asked = await checkBeforeCopy(plugin, 'Update', pages);
		if (!asked) return settled;
		notUpdated = asked.skippedText;
		for (const change of todo.filter((c) => !asked.skip.has(c.path))) {
			const r = await updateFork(app, source, head, change, forkNow(change).path, texts, written, sourceLink(plugin.data, source, change.path));
			if (forksSettled(r)) {
				plugin.forkSettled(source.url, change.path);
				settled.push(change.path);
			}
			total.updated.push(...r.updated);
			total.edited.push(...r.edited);
			total.unknown.push(...r.unknown);
			total.failed.push(...r.failed);
		}
	} catch (e) {
		total.failed.push(errorText(e));
	}
	const { text, left } = forksUpdatedText(source.name, total);
	// With anything left over it stays until dismissed: it is the only record of it.
	new Notice([text, notUpdated].filter((l) => l !== null).join('\n'), left || notUpdated ? 0 : undefined);
	if (written.length) void linkNew(app, written, { convert: true, match: false });
	return settled;
}

/** Updates the fork of one file, the note `note`, judged against the version it was forked from. Adds it to `written` if overwritten. */
async function updateFork(app: App, source: Follow, head: Head, change: ForkChange & { blob: string }, note: string, texts: ReadonlyMap<string, string>, written: TFile[], link: string | null): Promise<ForksUpdated> {
	const out = noForksUpdated();
	try {
		const file = app.vault.getFileByPath(note);
		if (!file) return out;
		// From the file, not the metadata cache, which may lag a write.
		const before = await app.vault.read(file);
		const meta = readForkMeta(parts(before).front);
		// Replaced, or no longer a fork of this file: not one to update.
		if (!meta || meta.path !== change.path || !isFrom(meta, source) || isSettled(meta, change.blob)) return out;
		const upstream = texts.get(change.blob);
		if (upstream === undefined) throw new Error('upstream\'s version can\'t be read.');
		const forked = texts.get(meta.blob) ?? null;
		if (forked === null) out.unknown.push(note);
		else if (isEdited(parts(before), parts(forked))) out.edited.push(note);
		else {
			const wrapped = isWrapped(before);
			await overwriteWithProvenance(app, file, before, wrapped ? wrap(upstream) : upstream, (front) => {
				writeForkMeta(front, updatedMeta(meta, head, change.blob, new Date()), link);
				setReview(front, wrapped);
			});
			out.updated.push(note);
			written.push(file);
		}
	} catch (e) {
		out.failed.push(`${note}: ${errorText(e)}`);
	}
	return out;
}
