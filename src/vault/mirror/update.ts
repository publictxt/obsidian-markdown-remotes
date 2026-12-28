// Updating mirrors from upstream (docs/features/mirror.md): the Obsidian side of update.ts. An
// update overwrites a mirror, and asks first only when it was edited, or may have been.

import { pluginFolders, type CopyPlace } from '../copy/place.ts';
import { App, Notice, type TFile } from 'obsidian';
import { sourceLink } from '../../core/copy/source-link.ts';
import type MarkdownRemotesPlugin from '../../main.ts';
import type { MirrorChange } from '../../core/check/check.ts';
import { attachmentsText, noAttachments, troubled, type AttachmentsCopied } from '../../core/copy/attachments.ts';
import { copyPaths, isFrom, versionsToRead } from '../../core/copy/copy.ts';
import type { NoteParts } from '../../core/copy/edited.ts';
import { checkBeforeCopy } from '../copy/risk.ts';
import { noteParts, overwriteWithProvenance } from '../copy/copy.ts';
import type { Head, RemoteHost } from '../../core/remote/host.ts';
import { errorText, vaultHost } from '../remote/vault-host.ts';
import { readMirrorMeta, writeMirrorMeta, type Mirror, type MirrorMeta } from '../../core/sources/fork-meta.ts';
import { scanMirrors } from '../sources/forks.ts';
import { copyAttachments } from './attachments.ts';
import { mirrorFolderOf, updatedMirrorMeta } from '../../core/mirror/mirror.ts';
import type { MirrorSource } from './mirror.ts';
import { addUpdated, allUpdatedText, leftOf, mirrorState, noneUpdated, oneUpdatedText, overwriteQuestion, updateOutcome, type MirrorsUpdated } from '../../core/mirror/update.ts';

/** What mirrors are updated from: a source at the head its last check saw. */
interface Upstream {
	app: App;
	host: RemoteHost;
	source: MirrorSource;
	link: (path: string) => string | null;
	head: Head;
	/** The source's mirror folder, where attachments go. */
	folder: string;
	/** Where attachments may go. */
	place: CopyPlace;
}

/** The upstream files `notes` (by upstream path, with the text written) use, copied to the mirror folder. */
async function attachmentsOfUpdated(up: Upstream, notes: readonly { path: string; text: string }[]): Promise<AttachmentsCopied> {
	if (!notes.length) return noAttachments();
	try {
		const { files } = await up.host.tree(up.source.url, up.head.tree);
		return await copyAttachments(up.app, up.host, up.source.url, files, up.folder, notes, up.place);
	} catch (e) {
		return { ...noAttachments(), failed: [errorText(e)] };
	}
}

/** A change there is a new version for: not one gone upstream. */
type NewVersion = MirrorChange & { blob: string };

function isNewVersion(change: MirrorChange): change is NewVersion {
	return change.blob !== null;
}

/** A mirror note as it is on disk now. */
interface OnDisk {
	path: string;
	file: TFile;
	text: string;
	parts: NoteParts;
	meta: MirrorMeta;
}

/** A mirror note as it is on disk now, or `null` if it is gone or no longer mirrors `path` from this source. */
async function readMirror(up: Upstream, note: string, path: string): Promise<OnDisk | null> {
	const file = up.app.vault.getFileByPath(note);
	if (!file) return null;
	// From the file, not the metadata cache, which may lag a write.
	const text = await up.app.vault.read(file);
	const parts = noteParts(text);
	const meta = readMirrorMeta(parts.front);
	return meta && meta.path === path && isFrom(meta, up.source) ? { path: note, file, text, parts, meta } : null;
}

/** The mirrors of one upstream file, read from disk; those that couldn't be, one line each. */
interface MirrorsRead {
	change: NewVersion;
	mirrors: OnDisk[];
	failed: string[];
}

/** Reads the mirrors of `change`: those its check found, and those `scan` finds, since a mirror moved by hand is still one. */
async function readMirrors(up: Upstream, change: NewVersion, scan: readonly Mirror[]): Promise<MirrorsRead> {
	const out: MirrorsRead = { change, mirrors: [], failed: [] };
	for (const path of copyPaths(change.notes, scan, up.source, change.path)) {
		try {
			const mirror = await readMirror(up, path, change.path);
			if (mirror) out.mirrors.push(mirror);
		} catch (e) {
			out.failed.push(`${path}: ${errorText(e)}`);
		}
	}
	return out;
}

/**
 * Overwrites the mirrors `read` with upstream's version, from `texts`. One that was edited, or may
 * have been, is left unless `agreed` has it: the notes the user said to overwrite. Once any is
 * overwritten, `written` gets the upstream file and its text, for its attachments.
 */
async function updateNotes(up: Upstream, read: MirrorsRead, texts: ReadonlyMap<string, string>, agreed: ReadonlySet<string>, written: { path: string; text: string }[]): Promise<MirrorsUpdated> {
	const { change } = read;
	const out = noneUpdated();
	out.failed.push(...read.failed);
	const text = texts.get(change.blob);
	for (const mirror of read.mirrors) {
		const { path } = mirror;
		try {
			if (mirror.meta.blob === change.blob) {
				out.current.push(path);
				continue;
			}
			// Before the state: with upstream out of reach that is what's wrong, not that it can't be told.
			if (text === undefined) throw new Error('upstream\'s version can\'t be read.');
			const held = texts.get(mirror.meta.blob);
			const state = agreed.has(path) ? 'clean' : mirrorState(mirror.parts, held === undefined ? null : noteParts(held));
			if (state !== 'clean') {
				out[state].push(path);
				continue;
			}
			const next = updatedMirrorMeta(mirror.meta, up.head, change.blob, new Date());
			await overwriteWithProvenance(up.app, mirror.file, mirror.text, text, (front) => writeMirrorMeta(front, next, up.link(next.path)));
			out.updated.push(path);
		} catch (e) {
			out.failed.push(`${path}: ${errorText(e)}`);
		}
	}
	if (out.updated.length && text !== undefined) written.push({ path: change.path, text });
	return out;
}

/**
 * Updates the mirrors of `changes`, whose new versions `texts` has: one it hasn't fails. The vault
 * is scanned once, and the versions the mirrors hold are read in one go; one that can't be read
 * (history rewritten) leaves its mirror unknown. Gives each change's result, in order.
 */
async function updateAll(up: Upstream, changes: readonly NewVersion[], texts: ReadonlyMap<string, string>, agreed: ReadonlySet<string>, written: { path: string; text: string }[]): Promise<[string, MirrorsUpdated][]> {
	const scan = scanMirrors(up.app);
	const read: MirrorsRead[] = [];
	for (const change of changes) read.push(await readMirrors(up, change, scan));
	const held = versionsToRead(read.flatMap((r) => r.mirrors.filter((m) => !agreed.has(m.path)).map((m) => ({ held: m.meta.blob, current: r.change.blob }))), texts);
	const all = held.length ? new Map([...texts, ...(await up.host.blobs(up.source.url, held).catch(() => new Map<string, string>()))]) : texts;
	const results: [string, MirrorsUpdated][] = [];
	for (const r of read) results.push([r.change.path, await updateNotes(up, r, all, agreed, written)]);
	return results;
}

/** What `source`'s mirrors are updated from: its head, as the last check saw it. */
function upstream(plugin: MarkdownRemotesPlugin, source: MirrorSource, head: Head): Upstream {
	const { app, data } = plugin;
	return { app, host: vaultHost(app, data), source, head, link: (path) => sourceLink(plugin.data, source, path), folder: mirrorFolderOf(data.communityFolder, source.folder, source.name), place: { kind: 'mirror', folders: pluginFolders(app, data) } };
}

/** Brings the last check in line with what updating each upstream file came to. Gives those not mirrored any more, and those settled. */
function settle(plugin: MarkdownRemotesPlugin, source: MirrorSource, results: readonly (readonly [path: string, r: MirrorsUpdated])[]): { gone: string[]; settled: string[] } {
	const paths = (outcome: ReturnType<typeof updateOutcome>) => results.filter(([, r]) => updateOutcome(r) === outcome).map(([path]) => path);
	const gone = paths('gone');
	const settled = paths('settled');
	plugin.mirrorsNow(source.url, { settled, drop: gone });
	return { gone, settled };
}

/**
 * Updates one upstream file's mirrors from `head` (the last check's, or a preview's). The new
 * version is checked first, and asked about if it holds content that runs, unless `checked`: its
 * alert was on screen. One that was edited, or may have been, is overwritten only after asking.
 */
export async function updateMirror(plugin: MarkdownRemotesPlugin, source: MirrorSource, head: Head, change: MirrorChange, checked = false): Promise<void> {
	const { app } = plugin;
	if (!isNewVersion(change)) return;
	let texts: Map<string, string>;
	try {
		const text = await vaultHost(app, plugin.data).blob(source.url, change.blob);
		const asked = await checkBeforeCopy(plugin, 'Update', [{ path: change.path, text }], { checked });
		if (!asked) return;
		if (asked.skip.has(change.path)) {
			if (asked.skippedText) new Notice(asked.skippedText);
			return;
		}
		texts = new Map([[change.blob, text]]);
	} catch (e) {
		new Notice(errorText(e));
		return;
	}
	const update = async (agreed: ReadonlySet<string>): Promise<void> => {
		try {
			const up = upstream(plugin, source, head);
			const written: { path: string; text: string }[] = [];
			const results = await updateAll(up, [change], texts, agreed, written);
			settle(plugin, source, results);
			const r = results[0]?.[1] ?? noneUpdated();
			const att = await attachmentsOfUpdated(up, written);
			const told = [oneUpdatedText(change.path, r), ...attachmentsText(att)].filter((l) => l !== null);
			if (told.length) new Notice(told.join('\n'), r.failed.length || troubled(att) ? 0 : undefined);
			const left = leftOf(r);
			if (!left.length) return;
			const { title, message } = overwriteQuestion(r);
			plugin.dialogs.confirm(title, message, 'Overwrite', () => update(new Set([...agreed, ...left])));
		} catch (e) {
			new Notice(errorText(e));
		}
	};
	await update(new Set());
}

/**
 * Updates the mirrors of `changes`: every one the last check found changed upstream, or those
 * ticked. The new versions are checked first, and asked about once. Those edited, or that may have
 * been, are left, and named; so are those the user left out, which stay listed. Gives the upstream
 * files no longer listed: settled, or not mirrored any more.
 */
export async function updateMirrors(plugin: MarkdownRemotesPlugin, source: MirrorSource, head: Head, changes: readonly MirrorChange[]): Promise<string[]> {
	try {
		const up = upstream(plugin, source, head);
		const written: { path: string; text: string }[] = [];
		const versions = changes.filter(isNewVersion);
		// One fetch for them all; one that can't be read fails as it is updated.
		const texts = await up.host.blobs(source.url, [...new Set(versions.map((c) => c.blob))]);
		const pages = versions.flatMap((c) => {
			const text = texts.get(c.blob);
			return text === undefined ? [] : [{ path: c.path, text }];
		});
		const asked = await checkBeforeCopy(plugin, 'Update', pages);
		if (!asked) return [];
		const todo = versions.filter((c) => !asked.skip.has(c.path));
		const results = await updateAll(up, todo, texts, new Set(), written);
		const total = noneUpdated();
		for (const [, r] of results) addUpdated(total, r);
		const { gone, settled } = settle(plugin, source, results);
		const { text, left } = allUpdatedText(source.name, total, gone);
		const att = await attachmentsOfUpdated(up, written);
		const skipped = asked.skippedText;
		// With anything left over it stays until dismissed: it is the only record of it.
		new Notice([text, skipped, ...attachmentsText(att)].filter((l) => l !== null).join('\n'), left || skipped || troubled(att) ? 0 : undefined);
		return [...settled, ...gone];
	} catch (e) {
		new Notice(errorText(e));
		return [];
	}
}
