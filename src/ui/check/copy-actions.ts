// What a click in the check view does with a source's files: preview them, and make, compare,
// update or stop their mirrors and forks (docs/features/check.md).

import type MarkdownRemotesPlugin from '../../main.ts';
import type { SourceCheck } from '../../core/check/check.ts';
import { selectedForks, selectedMirrors, selectedPaths } from '../../core/check/selection.ts';
import type { CopySource } from '../../core/copy/copy.ts';
import type { Follow } from '../../core/sources/follow-note.ts';
import { compareChange } from '../../vault/compare/compare.ts';
import { startFork } from '../../vault/fork/fork.ts';
import { updateForks } from '../../vault/fork/update.ts';
import { mirrorFiles, stopMirroring } from '../../vault/mirror/mirror.ts';
import { updateMirror, updateMirrors } from '../../vault/mirror/update.ts';
import { openPreview } from '../../vault/preview/preview.ts';
import type { CheckAction } from './actions.ts';
import { actOnForkChange } from './fork-change.ts';
import type { SourceUi } from './source-ui.ts';

/** The source a click is in, as its last check saw it. */
export interface Clicked {
	plugin: MarkdownRemotesPlugin;
	follow: Follow;
	check: SourceCheck;
	ui: SourceUi;
	/** Draws the view again. */
	render: () => void;
}

/** The actions on one file. */
export type FileAction = Extract<CheckAction, 'preview' | 'mirror' | 'unmirror' | 'update-mirror' | 'compare-mirror' | 'fork' | 'compare' | 'detach' | 'keep-gone'>;

/** The actions on the files ticked, or on every mirror changed upstream. */
export type FilesAction = Extract<CheckAction, 'mirror-selected' | 'fork-selected' | 'update-mirrors' | 'update-selected-mirrors' | 'update-forks'>;

/** Mirrors and forks come from the head the user is looking at. */
function copySource({ follow, check }: Clicked): CopySource {
	return { url: follow.url, name: follow.name, head: check.head, folder: follow.folder, forkFolder: follow.forkFolder };
}

/** Runs `action` on the upstream file `path`. */
export function actOnFile(on: Clicked, action: FileAction, path: string): void {
	const { plugin, follow, check } = on;
	switch (action) {
		case 'preview':
			// As it is at that head, before copying it.
			void openPreview(plugin.app, plugin.data, copySource(on), path);
			break;
		case 'mirror':
			void mirrorFiles(plugin, copySource(on), [path]);
			break;
		case 'unmirror':
			stopMirroring(plugin, follow, path);
			break;
		case 'update-mirror': {
			const change = check.mirrors.find((m) => m.path === path);
			if (change) void updateMirror(plugin, follow, check.head, change);
			break;
		}
		case 'compare-mirror': {
			const change = check.mirrors.find((m) => m.path === path);
			if (change) void compareChange(plugin.app, check.url, check.head, change, change.notes[0]?.path);
			break;
		}
		case 'fork':
			void startFork(plugin, copySource(on), [path]);
			break;
		case 'compare':
		case 'detach':
		case 'keep-gone': {
			const change = check.forks.find((f) => f.path === path);
			if (change) actOnForkChange(plugin, action, check, change);
			break;
		}
		default:
			action satisfies never;
	}
}

/** Runs `action`, then clears the ticks of the files it dealt with. */
export function actOnFiles(on: Clicked, action: FilesAction): void {
	const { plugin, follow, check, ui: { selected }, render } = on;
	const clearAll = () => {
		selected.clear();
		render();
	};
	const clear = (paths: Iterable<string>) => {
		for (const path of paths) selected.delete(path);
		render();
	};
	switch (action) {
		case 'mirror-selected':
			void mirrorFiles(plugin, copySource(on), selectedPaths(check, selected), { done: clearAll });
			break;
		case 'fork-selected':
			void startFork(plugin, copySource(on), selectedPaths(check, selected), { done: clearAll });
			break;
		case 'update-mirrors':
			void updateMirrors(plugin, follow, check.head, check.mirrors).then(clear);
			break;
		case 'update-selected-mirrors':
			void updateMirrors(plugin, follow, check.head, selectedMirrors(check, selected)).then(clear);
			break;
		case 'update-forks':
			// Those that aren't edited.
			void updateForks(plugin, follow, check.head, selectedForks(check, selected)).then(clear);
			break;
		default:
			action satisfies never;
	}
}
