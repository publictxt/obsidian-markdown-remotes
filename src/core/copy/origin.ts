// The vault's own hosted repository, used to keep copies from coming back to their source.

import type { RunGit } from '../remote/git.ts';
import { canonicalRepoUrl } from '../sources/repo-url.ts';

/** One lazy lookup per plugin load. Concurrent previews and copies share even the first request. */
export function vaultOrigin(run: RunGit, folder: string): () => Promise<string | null> {
	let cached: Promise<string | null> | undefined;
	async function read(): Promise<string | null> {
		try {
			const result = await run(['remote', 'get-url', 'origin'], folder);
			return result.code === 0 ? canonicalRepoUrl(result.stdout) : null;
		} catch {
			// A vault can work without git or a hosted origin.
			return null;
		}
	}
	return () => cached ??= read();
}

/** Only a repository URL identifies the vault across wikis. Remote names are local choices. */
export function fromVault(origin: string | null, front: Record<string, unknown> | null): boolean {
	if (!origin || !front) return false;
	return [front.fork_repo, front.mirror_repo].some((repo) => typeof repo === 'string' && canonicalRepoUrl(repo) === origin);
}

export const FROM_VAULT = 'This page was forked or mirrored from this vault’s repository. It can’t be copied back.';
