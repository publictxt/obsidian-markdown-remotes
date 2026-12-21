// Fork and mirror notes in the vault (docs/features/fork.md, mirror.md): the Obsidian side of fork-meta.ts.

import type { App, TFile } from 'obsidian';
import { readForkMeta, readMirrorMeta, setReplaced, type Fork, type Mirror } from '../../core/sources/fork-meta.ts';

/** Every fork note in the vault, from the metadata cache. */
export function scanForks(app: App): Fork[] {
	const forks: Fork[] = [];
	for (const f of app.vault.getMarkdownFiles()) {
		const meta = readForkMeta(app.metadataCache.getFileCache(f)?.frontmatter);
		if (meta) forks.push({ path: f.path, meta });
	}
	return forks;
}

/** Every mirror note in the vault, from the metadata cache. */
export function scanMirrors(app: App): Mirror[] {
	const mirrors: Mirror[] = [];
	for (const f of app.vault.getMarkdownFiles()) {
		const meta = readMirrorMeta(app.metadataCache.getFileCache(f)?.frontmatter);
		if (meta) mirrors.push({ path: f.path, meta });
	}
	return mirrors;
}

/** Marks the notes `old` as replaced by the fork `by`, with a link Obsidian keeps up when it moves. */
export async function markReplaced(app: App, old: readonly string[], by: TFile): Promise<void> {
	for (const path of old) {
		const file = app.vault.getFileByPath(path);
		if (!file || file === by) continue;
		const link = `[[${app.metadataCache.fileToLinktext(by, path, true)}]]`;
		await app.fileManager.processFrontMatter(file, (front: Record<string, unknown>) => setReplaced(front, link));
	}
}
