// The dialogs the vault side asks through (vault/dialogs.ts), as modals and views.

import type { App } from 'obsidian';
import type { Dialogs } from '../vault/dialogs.ts';
import { choose } from './choice-modal.ts';
import { ConfirmModal } from './confirm-modal.ts';
import { askToCopy } from './copy-question.ts';
import { ForkModal } from './fork-modal.ts';
import { showReport } from './link-report.ts';

export function modalDialogs(app: App): Dialogs {
	return {
		confirm: (title, message, action, onConfirm) => new ConfirmModal(app, title, message, action, onConfirm).open(),
		choose: (title, message, choices) => choose(app, title, message, choices),
		askToCopy: (q) => askToCopy(app, q),
		forkTo: (info, submit) => new ForkModal(app, info, submit).open(),
		showLinkReport: (state, action) => showReport(app, state, action),
	};
}
