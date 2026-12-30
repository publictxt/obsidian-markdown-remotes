// The plugin's remote host for this vault, and how its errors read to the user.

import { App, FileSystemAdapter } from 'obsidian';
import type { MarkdownRemotesData } from '../../settings.ts';
import { vaultOrigin } from '../../core/copy/origin.ts';
import { gitHost, gitRunner } from './git-process.ts';
import { scanFollows } from '../sources/follows.ts';
import { fetchFrom } from '../../core/remote/fetch-from.ts';
import { RemoteError, type RemoteHost } from '../../core/remote/host.ts';

export function currentRepo(app: App, data: MarkdownRemotesData): () => Promise<string | null> {
	const adapter = app.vault.adapter;
	return adapter instanceof FileSystemAdapter ? vaultOrigin(gitRunner(data.gitPath), adapter.getBasePath()) : () => Promise.resolve(null);
}

/**
 * The git host with clones under the vault's `clonesFolder`; a local source, and a hosted one
 * with a local copy, fetch from their folder. Desktop only.
 */
export function vaultHost(app: App, data: MarkdownRemotesData): RemoteHost {
	const adapter = app.vault.adapter;
	if (!(adapter instanceof FileSystemAdapter)) throw new Error('This needs the desktop app.');
	// Once per host, not per fetch: a host is made for each operation, so the names are current.
	const names = new Map(scanFollows(app).follows.map((f) => [f.url, f.name]));
	const remote = (key: string) => fetchFrom(data, key, (k) => names.get(k));
	return gitHost(data.gitPath, adapter.getBasePath(), data.clonesFolder, remote);
}

/** An error as one line for the user; a missing git points at the setting. */
export function errorText(e: unknown): string {
	if (e instanceof RemoteError && e.kind === 'no-git') return `${e.message}. Set the git executable in settings.`;
	return e instanceof Error ? e.message : String(e);
}
