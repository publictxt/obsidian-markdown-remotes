import { debounce, Notice, Plugin, type TAbstractFile } from 'obsidian';
import { normalizeData, type CheckFrom, type MarkdownRemotesData } from './settings.ts';
import { isFollowPath, type Follow, type FollowScan } from './core/sources/follow-note.ts';
import { acknowledged, checked, onlyFollowed, withMirrors, type MirrorsNow, type SourceCheck } from './core/check/check.ts';
import { checkFollow, type SourceResult } from './vault/check/check.ts';
import type { Peek } from './core/check/peek.ts';
import { peekAt } from './vault/check/peek.ts';
import { currentRepo, errorText } from './vault/remote/vault-host.ts';
import { MarkdownRemotesSettingTab } from './ui/settings-tab.ts';
import { CheckView, VIEW_TYPE_CHECK } from './ui/check/view.ts';
import { UpstreamView } from './ui/upstream-view.ts';
import { PreviewView } from './ui/preview-view.ts';
import { VIEW_TYPE_PREVIEW } from './vault/preview/preview.ts';
import { VIEW_TYPE_UPSTREAM } from './vault/compare/compare.ts';
import { LinkReportView, VIEW_TYPE_LINK_REPORT } from './ui/link-report.ts';
import { ForkLists } from './vault/fork/fork-lists.ts';
import { snapshotAndTell } from './vault/snapshot/snapshot.ts';
import { SourceTags } from './vault/tags/tags.ts';
import type { TagCombo } from './core/tags/combo.ts';
import { followMoreTags, scanFollows } from './vault/sources/follows.ts';
import type { Dialogs } from './vault/dialogs.ts';
import { modalDialogs } from './ui/dialogs.ts';
import { registerCommands } from './commands/index.ts';

export default class MarkdownRemotesPlugin extends Plugin {
	/** Everything in data.json, always normalized (docs/features/sources.md). */
	data!: MarkdownRemotesData;
	/** What the last check of each source found, by its key; in memory only. */
	results: ReadonlyMap<string, SourceResult> = new Map();
	/** What the peeks since each source's last check found, by its key; in memory only. */
	peeks: ReadonlyMap<string, Peek> = new Map();
	/** While a check or a peek runs: its progress text, and the source being checked, if one is; `null` otherwise. */
	busy: { text: string; url: string | null } | null = null;
	/** Keeps follow notes' mirror and fork lists current. */
	forkLists!: ForkLists;
	/** The tags of checked sources, once they are used. */
	tags!: SourceTags;
	/** What the vault side asks the user through. */
	dialogs!: Dialogs;
	currentRepo!: () => Promise<string | null>;

	async onload() {
		this.dialogs = modalDialogs(this.app);
		this.data = normalizeData(await this.loadData());
		this.currentRepo = currentRepo(this.app, this.data);
		this.tags = new SourceTags(this, () => this.renderViews());
		const tab = new MarkdownRemotesSettingTab(this.app, this);
		this.addSettingTab(tab);

		this.registerView(VIEW_TYPE_CHECK, (leaf) => new CheckView(leaf, this));
		this.registerView(VIEW_TYPE_UPSTREAM, (leaf) => new UpstreamView(leaf, this));
		this.registerView(VIEW_TYPE_PREVIEW, (leaf) => new PreviewView(leaf, this));
		this.registerView(VIEW_TYPE_LINK_REPORT, (leaf) => new LinkReportView(leaf));
		this.addRibbonIcon('git-compare', 'Open check view', () => void this.showCheckView());
		registerCommands(this);

		this.forkLists = new ForkLists(this);
		this.forkLists.register();

		// The settings tab and the check view list follow notes; redraw them when one changes.
		const touched = (f: TAbstractFile, oldPath?: string) => {
			if (!isFollowPath(f.path) && (oldPath === undefined || !isFollowPath(oldPath))) return;
			tab.refresh();
			this.renderViews();
		};
		this.registerEvent(this.app.metadataCache.on('changed', (f) => touched(f)));
		this.registerEvent(this.app.vault.on('delete', (f) => touched(f)));
		this.registerEvent(this.app.vault.on('rename', (f, oldPath) => touched(f, oldPath)));
		// A check view open since the last session is drawn before the follow notes can be read.
		this.app.workspace.onLayoutReady(() => this.renderViews());
	}

	/** Normalizes `next`, keeps it, and writes it to data.json. */
	async save(next: MarkdownRemotesData): Promise<void> {
		this.data = normalizeData(next);
		await this.saveData(this.data);
	}

	/**
	 * Normalizes `next` and keeps it now, and writes data.json once the calls stop: for a field
	 * being typed in, where `save` would write the file at every key.
	 */
	saveSoon(next: MarkdownRemotesData): void {
		this.data = normalizeData(next);
		this.writeSoon();
	}

	private readonly writeSoon = debounce(() => void this.saveData(this.data), 500, true);

	onunload(): void {
		// Anything typed and not yet written.
		this.writeSoon.run();
		this.tags?.stop();
	}

	/** The follow notes as they are now. */
	follows(): FollowScan {
		return scanFollows(this.app);
	}

	/**
	 * Checks the sources `urls`, one after the other. Each result is kept for the view, and its
	 * `checkedAt` saved, as it comes; the other sources keep theirs.
	 */
	async check(urls: readonly string[]): Promise<void> {
		await this.whileBusy('Checking…', async () => {
			for (const [i, url] of urls.entries()) {
				// As it is now: its note may have changed, or gone, since the first was checked.
				const follow = this.followOf(url);
				if (!follow) continue;
				this.busy = { text: urls.length === 1 ? 'Checking…' : `Checking ${i + 1} of ${urls.length}…`, url };
				this.renderViews();
				const result = await checkFollow(this.app, this.data, this.tags, follow);
				this.results = new Map(this.results).set(url, result);
				// Older than the check now.
				this.peeks = new Map([...this.peeks].filter(([key]) => key !== url));
				// From the state as it is now: a source acknowledged meanwhile keeps that.
				if (result.check) await this.save({ ...this.data, state: this.pruned({ ...this.data.state, [url]: checked(this.data.state[url], new Date().toISOString()) }) });
			}
		});
	}

	/** Asks where every source is upstream, fetching nothing: which have new commits. */
	async peek(): Promise<void> {
		await this.whileBusy('Peeking…', async () => {
			const { follows } = this.follows();
			let done = 0;
			await peekAt(this.app, this.data, follows, (url, peek) => {
				this.peeks = new Map(this.peeks).set(url, peek);
				this.busy = { text: `Peeked at ${++done} of ${follows.length}…`, url: null };
				this.renderViews();
			});
		});
	}

	/** Runs `job` unless a check or a peek is running, with `text` as the view's progress; an error is a notice. */
	private async whileBusy(text: string, job: () => Promise<void>): Promise<void> {
		if (this.busy !== null) return;
		this.busy = { text, url: null };
		this.renderViews();
		try {
			// Not as Obsidian starts: with the metadata cache half loaded, follow notes read as invalid.
			await new Promise<void>((ready) => this.app.workspace.onLayoutReady(ready));
			await job();
		} catch (e) {
			new Notice(errorText(e));
		} finally {
			this.busy = null;
			this.renderViews();
		}
	}

	/** `state` without the sources no longer followed; all of it while a follow note can't be read, since it may be one of them. */
	private pruned(state: MarkdownRemotesData['state']): MarkdownRemotesData['state'] {
		const { follows, invalid } = this.follows();
		return invalid.length ? state : onlyFollowed(state, follows.map((f) => f.url));
	}

	/** Chooses where the hosted source `url` is checked from, its local copy or the network, and checks it from there. */
	async checkFrom(url: string, from: CheckFrom): Promise<void> {
		const follow = this.followOf(url);
		if (!follow || this.busy !== null) return;
		await this.save({ ...this.data, checkFrom: { ...this.data.checkFrom, [follow.name]: from } });
		await this.check([url]);
	}

	private followOf(url: string): Follow | undefined {
		return this.follows().follows.find((f) => f.url === url);
	}

	/** Moves a source's `seenCommit` to the last check's head. */
	async acknowledge(url: string): Promise<void> {
		const c = this.checkOf(url);
		if (!c) return;
		await this.save({ ...this.data, state: { ...this.data.state, [url]: acknowledged(c, new Date().toISOString()) } });
		// Mirrors and forks stay: each is dealt with on its own (docs/features/mirror.md, fork-update.md).
		this.replaceCheck(c, { ...c, changes: [], reason: null });
	}

	/** Brings the last check of the source `url` in line with what was just done to its mirrors. */
	mirrorsNow(url: string, now: MirrorsNow): void {
		const c = this.checkOf(url);
		if (c) this.replaceCheck(c, withMirrors(c, now));
	}

	/** Drops an upstream file from the last check's forks: its fork is settled. */
	forkSettled(url: string, path: string): void {
		const c = this.checkOf(url);
		if (c) this.replaceCheck(c, { ...c, forks: c.forks.filter((f) => f.path !== path) });
	}

	/**
	 * Adds `more` to the followed tags of the source `url`, and matches the last check's changes
	 * with them all: no new check is needed.
	 */
	async followTags(url: string, more: readonly TagCombo[]): Promise<void> {
		const r = this.results.get(url);
		if (!r) return;
		const follow = { ...r.follow, followTags: await followMoreTags(this.app, r.follow.path, more) };
		const seen = this.data.state[url]?.seenCommit ?? null;
		const next: SourceResult = r.check ? { ...r, follow, check: { ...r.check, followed: await this.tags.followed(r.check, follow.followTags, seen) } } : { ...r, follow };
		// Unless a check replaced this result meanwhile.
		if (this.results.get(url) !== r) return;
		this.results = new Map(this.results).set(url, next);
		this.renderViews();
	}

	/** The last check of the source `url`, if it was checked without an error. */
	private checkOf(url: string): SourceCheck | null {
		return this.results.get(url)?.check ?? null;
	}

	/**
	 * Puts `next` in place of `old` in its source's result and draws it. Results and their checks
	 * are never changed in place. Nothing happens if `old` isn't the last check any more (a new
	 * one finished meanwhile).
	 */
	private replaceCheck(old: SourceCheck, next: SourceCheck): void {
		const r = this.results.get(old.url);
		if (!r || r.check !== old) return;
		this.results = new Map(this.results).set(old.url, { ...r, check: next });
		this.renderViews();
	}

	/**
	 * Commits what changed in the folder on this computer of the source `url`: a local
	 * source's, or a hosted source's local copy. Checks that source again if anything was committed.
	 */
	async snapshot(url: string): Promise<void> {
		const follow = this.followOf(url);
		if (!follow) return;
		await snapshotAndTell(this.app, this.dialogs, this.data, follow, () => this.check([url]));
	}

	/** Opens the check view in the right sidebar, or reveals it. */
	async showCheckView(): Promise<void> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE_CHECK)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			await leaf?.setViewState({ type: VIEW_TYPE_CHECK, active: true });
		}
		if (leaf) await workspace.revealLeaf(leaf);
	}

	private renderViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_CHECK)) {
			if (leaf.view instanceof CheckView) leaf.view.render();
		}
	}
}
