import { debounce, Notice, Plugin, type TAbstractFile } from 'obsidian';
import { normalizeData, type CheckFrom, type MarkdownRemotesData } from './settings.ts';
import { isFollowPath } from './core/sources/follow-note.ts';
import { acknowledged, checked, checkedAll, withMirrors, type MirrorsNow, type SourceCheck } from './core/check/check.ts';
import { checkOne, runCheck, type CheckRun, type SourceResult } from './vault/check/check.ts';
import { errorText } from './vault/remote/vault-host.ts';
import { MarkdownRemotesSettingTab } from './ui/settings-tab.ts';
import { CheckView, VIEW_TYPE_CHECK } from './ui/check-view.ts';
import { UpstreamView } from './ui/upstream-view.ts';
import { PreviewView } from './ui/preview-view.ts';
import { VIEW_TYPE_PREVIEW } from './vault/preview/preview.ts';
import { VIEW_TYPE_UPSTREAM } from './vault/compare/compare.ts';
import { LinkReportView, VIEW_TYPE_LINK_REPORT } from './ui/link-report.ts';
import { ForkLists } from './vault/fork/fork-lists.ts';
import { snapshotAndTell } from './vault/snapshot/snapshot.ts';
import { SourceTags } from './vault/tags/tags.ts';
import type { TagCombo } from './core/tags/combo.ts';
import { followMoreTags } from './vault/sources/follows.ts';
import type { Dialogs } from './vault/dialogs.ts';
import { modalDialogs } from './ui/dialogs.ts';
import { registerCommands } from './commands/index.ts';

export default class MarkdownRemotesPlugin extends Plugin {
	/** Everything in data.json, always normalized (docs/features/sources.md). */
	data!: MarkdownRemotesData;
	/** The last check, in memory only. */
	lastRun: CheckRun | null = null;
	/** Progress text while a check runs; `null` otherwise. */
	checking: string | null = null;
	/** Keeps follow notes' mirror and fork lists current. */
	forkLists!: ForkLists;
	/** The tags of checked sources, once they are used. */
	tags!: SourceTags;
	/** What the vault side asks the user through. */
	dialogs!: Dialogs;

	async onload() {
		this.dialogs = modalDialogs(this.app);
		this.data = normalizeData(await this.loadData());
		this.tags = new SourceTags(this, () => this.renderViews());
		const tab = new MarkdownRemotesSettingTab(this.app, this);
		this.addSettingTab(tab);

		this.registerView(VIEW_TYPE_CHECK, (leaf) => new CheckView(leaf, this));
		this.registerView(VIEW_TYPE_UPSTREAM, (leaf) => new UpstreamView(leaf, this));
		this.registerView(VIEW_TYPE_PREVIEW, (leaf) => new PreviewView(leaf, this));
		this.registerView(VIEW_TYPE_LINK_REPORT, (leaf) => new LinkReportView(leaf));
		this.addRibbonIcon('git-compare', 'Check sources', () => void this.showAndCheck());
		registerCommands(this);

		this.forkLists = new ForkLists(this);
		this.forkLists.register();

		// The settings tab lists follow notes; redraw it when one changes.
		const touched = (f: TAbstractFile, oldPath?: string) => {
			if (isFollowPath(f.path) || (oldPath !== undefined && isFollowPath(oldPath))) tab.refresh();
		};
		this.registerEvent(this.app.metadataCache.on('changed', (f) => touched(f)));
		this.registerEvent(this.app.vault.on('delete', (f) => touched(f)));
		this.registerEvent(this.app.vault.on('rename', (f, oldPath) => touched(f, oldPath)));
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

	/** Checks every source; saves `checkedAt`, keeps the results for the view. */
	async check(): Promise<void> {
		if (this.checking !== null) return;
		await this.whileChecking('Checking…', async () => {
			// Not as Obsidian starts: with the metadata cache half loaded, follow notes read as
			// invalid, and the state of every source would be dropped as no longer followed.
			await new Promise<void>((ready) => this.app.workspace.onLayoutReady(ready));
			const run = await runCheck(this.app, this.data, this.tags, (done, total) => {
				this.checking = `Checking ${Math.min(done + 1, total)} of ${total}…`;
				this.renderViews();
			});
			this.lastRun = run;
			// From the state as it is now: a source acknowledged while this ran keeps that.
			const sources = run.results.map((r) => ({ url: r.follow.url, ok: r.check !== null }));
			await this.save({ ...this.data, state: checkedAll(this.data.state, sources, run.at) });
		});
	}

	/**
	 * Chooses where the hosted source `url` is checked from, its local copy or the network, and
	 * checks it again from there: the others keep the last run's results.
	 */
	async checkFrom(url: string, from: CheckFrom): Promise<void> {
		const run = this.lastRun;
		const follow = run?.results.find((r) => r.follow.url === url)?.follow;
		if (!run || !follow || this.checking !== null) return;
		await this.whileChecking(`Checking ${follow.name}…`, async () => {
			await this.save({ ...this.data, checkFrom: { ...this.data.checkFrom, [follow.name]: from } });
			const result = await checkOne(this.app, this.data, this.tags, follow);
			// Into the run as it is now: another source may have been acknowledged meanwhile.
			const now = this.lastRun ?? run;
			this.lastRun = { ...now, results: now.results.map((r) => (r.follow.url === url ? result : r)) };
			if (result.check) await this.save({ ...this.data, state: { ...this.data.state, [url]: checked(this.data.state[url], new Date().toISOString()) } });
		});
	}

	/** Runs `job` with `label` as the views' progress text; an error is a notice. */
	private async whileChecking(label: string, job: () => Promise<void>): Promise<void> {
		this.checking = label;
		this.renderViews();
		try {
			await job();
		} catch (e) {
			new Notice(errorText(e));
		} finally {
			this.checking = null;
			this.renderViews();
		}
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

	/** Drops an upstream file from the last check's forks: every note forked from it is settled. */
	forkSettled(url: string, path: string): void {
		const c = this.checkOf(url);
		if (c) this.replaceCheck(c, { ...c, forks: c.forks.filter((f) => f.path !== path) });
	}

	/**
	 * Adds `more` to the followed tags of the source `url`, and matches the last check's changes
	 * with them all: no new check is needed.
	 */
	async followTags(url: string, more: readonly TagCombo[]): Promise<void> {
		const r = this.lastRun?.results.find((x) => x.follow.url === url);
		if (!r) return;
		const follow = { ...r.follow, followTags: await followMoreTags(this.app, r.follow.path, more) };
		const seen = this.data.state[url]?.seenCommit ?? null;
		const next: SourceResult = r.check ? { follow, check: { ...r.check, followed: await this.tags.followed(r.check, follow.followTags, seen) }, error: null } : { ...r, follow };
		// Into the run as it is now, unless a check replaced this result meanwhile.
		const run = this.lastRun;
		if (!run?.results.includes(r)) return;
		this.lastRun = { ...run, results: run.results.map((x) => (x === r ? next : x)) };
		this.renderViews();
	}

	/** The last check of the source `url`, if it was checked without an error. */
	private checkOf(url: string): SourceCheck | null {
		return this.lastRun?.results.find((r) => r.check?.url === url)?.check ?? null;
	}

	/**
	 * Puts `next` in place of `old` in the last run and draws it. A run and its checks are never
	 * changed in place: a new run, with new results. Nothing happens if `old` isn't in the last
	 * run any more (a new check finished meanwhile).
	 */
	private replaceCheck(old: SourceCheck, next: SourceCheck): void {
		const run = this.lastRun;
		if (!run?.results.some((r) => r.check === old)) return;
		this.lastRun = { ...run, results: run.results.map((r) => (r.check === old ? { ...r, check: next } : r)) };
		this.renderViews();
	}

	/**
	 * Commits what changed in the folder on this computer of the source `url`, as shown in the
	 * last check: a local source's, or a hosted source's local copy. Checks again if anything was
	 * committed.
	 */
	async snapshot(url: string): Promise<void> {
		const follow = this.lastRun?.results.find((r) => r.follow.url === url)?.follow;
		if (!follow) return;
		await snapshotAndTell(this.app, this.dialogs, this.data, follow, () => this.check());
	}

	/** Opens the check view, then checks every source. */
	async showAndCheck(): Promise<void> {
		await this.showCheckView();
		await this.check();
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
