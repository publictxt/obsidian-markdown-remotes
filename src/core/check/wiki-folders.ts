// Folder hints in Check only. Copy warnings still check each page's provenance.
import { mirrorFolderOf } from '../mirror/mirror.ts';
import { collectFollows, isFollowPath } from '../sources/follow-note.ts';
import { defaultRemoteName } from '../sources/repo-url.ts';

/** Use the remote's follow note for this vault, even when follows/ is outside the displayed folders. */
export async function wikiFolders(
	origin: string | null,
	vaultName: string,
	community: string,
	files: ReadonlyMap<string, string>,
	read: (blobs: string[]) => Promise<ReadonlyMap<string, string>>,
	front: (text: string) => unknown,
): Promise<string[]> {
	if (!origin) return [];
	const prefix = community ? community + '/' : '';
	const notes: [string, string][] = [];
	let hasFolders = false;
	for (const [path, blob] of files) {
		if (path.startsWith(prefix) && path.includes('/', prefix.length)) hasFolders = true;
		if (isFollowPath(path)) notes.push([path, blob]);
	}
	if (!hasFolders) return [];
	if (notes.length) {
		try {
			const texts = await read([...new Set(notes.map(([, blob]) => blob))]);
			const { follows } = collectFollows(notes.map(([path, blob]) => ({ path, frontmatter: front(texts.get(blob) ?? '') })));
			const match = follows.find((f) => f.url === origin);
			if (match) return [mirrorFolderOf(community, match.folder, match.name)];
		} catch {
			// A missing follow note must never prevent checking the source.
		}
	}
	const names = new Set([defaultRemoteName(origin), origin.slice(origin.lastIndexOf('/') + 1), vaultName]);
	return [...names].filter(Boolean).map((name) => mirrorFolderOf(community, null, name));
}
