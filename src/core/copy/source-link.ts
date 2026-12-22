import type { MarkdownRemotesData } from '../../settings.ts';
import type { Remote } from './copy.ts';

/** Treat the configured working folder as another vault. Keep its parent path private. */
export function sourceLink(data: MarkdownRemotesData, remote: Remote, path: string): string | null {
	if (data.sourceLinks[remote.name] !== true) return null;
	const folder = data.localPaths[remote.name];
	if (typeof folder !== 'string') return null;
	const vault = folder.split('/').at(-1);
	if (!vault || vault === '.' || vault === '..') return null;
	return `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(path)}`;
}
