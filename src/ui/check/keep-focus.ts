// Keeping the keyboard's place when a view draws itself again.

/** Where the controls are whose focus is kept. */
const KEPT = '.markdown-remotes-tag-filter, .markdown-remotes-find-source';

/**
 * Notes which control of a filter in `root`, or its field to find a source, has the focus, and where its caret is. Call
 * what it returns once `root` is drawn again.
 */
export function keepFocus(root: HTMLElement): () => void {
	const at = root.doc.activeElement;
	if (!at?.instanceOf(HTMLElement) || !root.contains(at) || !at.closest(KEPT)) return () => undefined;
	const source = at.closest<HTMLElement>('[data-source]')?.dataset.source;
	const within = source === undefined ? '.markdown-remotes-find-source' : `[data-source="${CSS.escape(source)}"] .markdown-remotes-tag-filter`;
	const { action, path, find } = at.dataset;
	const attrs = [['action', action], ['path', path], ['find', find]].map(([k, v]) => (v === undefined ? '' : `[data-${k}="${CSS.escape(v)}"]`)).join('');
	const caret = at.instanceOf(HTMLInputElement) ? ([at.selectionStart, at.selectionEnd] as const) : null;
	return () => {
		if (!attrs) return;
		const el = root.querySelector<HTMLElement>(`${within} ${attrs}`);
		el?.focus({ preventScroll: true });
		if (caret && el?.instanceOf(HTMLInputElement)) el.setSelectionRange(...caret);
	};
}
