// A peek at a source: where its branch is upstream, without fetching anything
// (docs/features/check.md#peek). Pure.

/** What a peek found: the tracked branch's commit upstream, or why it couldn't be asked. */
export type Peek = Readonly<{ commit: string; error: null } | { commit: null; error: string }>;

/** What a peek says: new commits, none, or no answer. */
export type PeekNews = 'moved' | 'same' | 'failed';

/**
 * What `peek` says, against the commit the user knows of (`known`): the last check's head, else
 * the one last marked as seen; `null`: neither, so any commit is new. `null` without a peek.
 */
export function peekNews(peek: Peek | undefined, known: string | null): PeekNews | null {
	if (!peek) return null;
	if (peek.error !== null) return 'failed';
	return peek.commit === known ? 'same' : 'moved';
}

/** Runs `job` on every item, at most `limit` at a time, starting them in order. Rejects at the first that does. */
export async function eachOf<T>(items: readonly T[], limit: number, job: (item: T) => Promise<void>): Promise<void> {
	const left = [...items];
	const worker = async () => {
		for (let item = left.shift(); item !== undefined; item = left.shift()) await job(item);
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
