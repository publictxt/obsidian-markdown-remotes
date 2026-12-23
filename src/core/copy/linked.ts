// The pages an upstream page links to, to copy with it (docs/features/preview.md#with-links). Pure.

import { fileFinder, isAttachment, linkRefs } from './attachments.ts';

/**
 * The Markdown files of `files` (the tree's paths) the page at `path` links or embeds, each once,
 * in the order found, without the page itself. One level: not what those link to.
 */
export function linkedPages(path: string, text: string, files: ReadonlySet<string> | ReadonlyMap<string, unknown>): string[] {
	const find = fileFinder(files);
	const out = new Set<string>();
	for (const ref of linkRefs(text)) {
		const { target } = ref;
		// `[[a.png]]` is the image, not a page `a.png.md`; `[[v1.2]]` may be the page `v1.2.md`.
		if (isAttachment(target) && find(path, ref) !== null) continue;
		const page = find(path, /\.md$/i.test(target) ? ref : { ...ref, target: `${target}.md` });
		if (page !== null && page !== path) out.add(page);
	}
	return [...out];
}

/**
 * What copying the page at `path` with its `linked` pages copies: those not in `have`, the page
 * first. None when no linked page is left to copy: then it is no more than copying the page.
 */
export function pagesWithLinks(path: string, linked: readonly string[], have: { has(path: string): boolean }): string[] {
	const left = linked.filter((p) => !have.has(p));
	return left.length === 0 || have.has(path) ? left : [path, ...left];
}
