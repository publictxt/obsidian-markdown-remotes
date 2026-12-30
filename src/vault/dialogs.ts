// What the vault side asks the user, or shows them, without drawing it: the UI makes one of these
// (ui/dialogs.ts) and the plugin keeps it, so code here never imports ui/.

import type { RiskyPage } from '../core/copy/risk.ts';
import type { Destination, PlannedFork, VaultLook } from '../core/fork/destination.ts';
import type { LinkWork } from './links/links.ts';
import type { ReportState } from '../core/links/report.ts';

export interface Choice<T extends string> {
	id: T;
	text: string;
	cta?: boolean;
	destructive?: boolean;
	focus?: boolean;
}

export type CopyVerb = 'Mirror' | 'Fork' | 'Update';

/** What to write: every page, only those not asked about, the risky ones wrapped for review; or preview one, writing nothing. */
export type CopyAnswer = { to: 'all' | 'others' | 'review' } | { to: 'preview'; path: string };

export interface CopyQuestion {
	verb: CopyVerb;
	/** How many pages the batch writes, asked about or not. */
	total: number;
	risky: readonly RiskyPage[];
	/** **Fork for review** is offered. */
	review: boolean;
	/** Each page has a **Preview** link. */
	preview: boolean;
}

export interface ForkModalInfo {
	/** The source's remote name. */
	from: string;
	/** Repo paths to fork: one shows the name field, several the plan. */
	paths: readonly string[];
	/** The destination to open with. */
	initial: Destination;
	/** Notes already forked from each path that has any. */
	earlier: ReadonlyMap<string, readonly string[]>;
	/** The mirror note of each path that has one: forking moves it. */
	mirrored: ReadonlyMap<string, string>;
	vault: VaultLook;
}

/** Writes the forks and does `work` on their links. Returns an error to show, keeping the modal open, or `null` to close it. */
export type SubmitForks = (plan: readonly PlannedFork[], work: LinkWork) => Promise<string | null>;

/** What a link report preview's **Fix links** does. Kept in memory only: a tab restored from the workspace has none. */
export interface FixAction {
	/** Said beside the button; `null`: nothing. */
	warning: string | null;
	/** Fixes the links of the notes at `paths`, and gives the report of what was done. */
	run: (paths: string[]) => Promise<ReportState>;
}

export interface Dialogs {
	/** A yes/no question before something hard to undo: `onConfirm` runs on yes. */
	confirm(title: string, message: string, action: string, onConfirm: () => Promise<void>): void;
	/** Asks `message`; resolves to the chosen `id`, or `null` if closed without one. */
	choose<T extends string>(title: string, message: string, choices: Choice<T>[]): Promise<T | null>;
	/** Asks `q` before risky pages are written; `null`: closed without an answer, nothing is written. */
	askToCopy(q: CopyQuestion): Promise<CopyAnswer | null>;
	/** Asks where forks go; `submit` writes them. */
	forkTo(info: ForkModalInfo, submit: SubmitForks): void;
	/** Shows a link report in its tab, with `action` if it is a preview with links to fix. */
	showLinkReport(state: ReportState, action: FixAction | null): Promise<void>;
}
