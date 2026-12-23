// Only one open remote has the accent, even with Expand all. CSS pins each header
// within its own tree item. Changing the accent mustn't change any row's size.
export class Spotlight {
	private rows: HTMLElement[] = [];
	private current: HTMLElement | undefined;

	/** Keep the choice through redraws, but never hold on to a removed row. */
	draw(root: HTMLElement): void {
		const url = this.current?.dataset.source;
		this.rows = Array.from(root.querySelectorAll<HTMLElement>('.markdown-remotes-source.is-expanded'));
		this.current = undefined;
		this.select(this.rows.find((row) => row.dataset.source === url) ?? this.rows[0]);
		this.scroll(root);
	}

	/** Whichever source reaches the top takes over. Between sources, prefer the selected one. */
	scroll(root: HTMLElement): void {
		if (this.rows.length < 2) return;
		const view = root.getBoundingClientRect();
		let first: HTMLElement | undefined;
		for (const row of this.rows) {
			const { top, bottom } = row.getBoundingClientRect();
			if (top >= view.bottom) break;
			if (bottom <= view.top) continue;
			if (top <= view.top + 1 || row === this.current) {
				this.select(row);
				return;
			}
			first ??= row;
		}
		if (first) this.select(first);
	}

	/** A newly opened remote or a control within it was selected. */
	choose(url: string): void {
		const row = this.rows.find((el) => el.dataset.source === url);
		if (row) this.select(row);
	}

	private select(row: HTMLElement | undefined): void {
		if (this.current === row) return;
		this.current?.removeClass('is-current');
		this.current = row;
		row?.addClass('is-current');
	}
}
