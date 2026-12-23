# Markdown Remotes

Follow other people's Markdown repos from your Obsidian vault. See what changed since you last looked, mirror the pages you want at hand, and fork the ones you want to make your own. Each mirror and fork records where it came from in its front matter, so you can tell when its source changes.

Any git repo of Markdown works: another person's vault, a team wiki, a docs folder, or a repo on your own computer. You need read access through git, nothing more.

![A fork note, the Upstream view comparing a mirror with its new upstream version, and the check view](docs/images/overview-1.png)

## Built for PublicTxt

Markdown Remotes is the aggregation half of [PublicTxt](https://github.com/publictxt/publictext), plain-text Markdown in git repos, shared and published for free. It follows the PublicTxt conventions, which are also plain Markdown and front matter:

- **Follow notes** in `follows/` use the spec's `url`, `branch` and `include` keys.
- **Mirrors** go to `community/`, the folder [PublicTxt Pages](https://github.com/publictxt/publictxt-pages)
  uses for pages from other repos.
- **Fork provenance** (`fork_*` keys) is proposed for the spec.

None of this needs a PublicTxt repo on the other end. Outside PublicTxt, the follow notes and provenance keys are ordinary properties, and the community folder is just a folder you can rename.

## Requirements

- Obsidian desktop 1.14.4 or later. The plugin uses the git CLI, so it doesn't run on mobile.
- [git](https://git-scm.com/) installed. If Obsidian can't find it on your `PATH` (common on   macOS when started from Finder), set **Git executable** in the plugin settings.

## What it does

- **Follow** a repo: a note in `follows/` with its `url`, `branch` and optional `include` folders. [Sources](docs/features/sources.md)
- **Check** what's new, which mirrors are behind, and which forks changed upstream. [Check](docs/features/check.md)
- **Filter**: narrow a source's news and pages by a combination of tags, before mirroring any, by file name, or by what you've mirrored or forked.
  **Follow** tags: what's new lists the pages with them, the rest folded. [Tags](docs/features/tags.md)
- **Preview** a page: read it rendered, before mirroring or forking it. Nothing is written.
  [Preview](docs/features/preview.md)
- **Mirror** a page: upstream's copy under the **community folder**, to read, search and link to. Updates overwrite it. [Mirror](docs/features/mirror.md)
- **Fork** a page: your own note with `fork_*` provenance. [Fork](docs/features/fork.md)
- **Compare** a fork with its new upstream version, then overwrite, write alongside or keep yours. Nothing is merged. [Fork update](docs/features/fork-update.md)
- **Links** in a fork are written as your vault writes links, and broken ones can be matched to your notes. [Links](docs/features/links.md)
- **Local sources**: follow a git repo on your computer, such as another vault, and snapshot it;
  or give a hosted source a local copy to check from. [Local](docs/features/local.md)
- Optional **Mirrored pages** / **Forked pages** lists in follow notes.
  [Lists](docs/features/lists.md)

Commands are in the command palette, and settings are in **Settings → Markdown Remotes**. Each source's clone lives in the hidden `.clones/` folder, which git ignores.

## Install from git

Not in the community plugin list yet. Install from source, which needs git and Node.js 22.18 or later.

```bash
cd <vault>/.obsidian/plugins
git clone https://github.com/publictxt/obsidian-markdown-remotes.git markdown-remotes
cd markdown-remotes
npm install
npm run build
```

Then in Obsidian: **Settings → Community plugins**, turn off **Restricted mode**, reload plugins, and enable **Markdown Remotes**.

To update later: `git pull`, `npm install`, `npm run build`, then reload Obsidian.

The build writes `main.js` beside `manifest.json` and `styles.css`, which is all Obsidian loads.
Add `.obsidian/plugins/markdown-remotes/` to the vault's `.gitignore` if you don't want the plugin's source in your vault's repo.

## Use it

![The check view: three sources, with mirrors and forks that changed upstream](docs/images/check-view-1.png)

1. In **Settings → Markdown Remotes**, select **Add source**. Enter a repo URL, the local path of a git repo on your computer, or both if you have a clone of that repo.
2. Run **Open check view** from the command palette (or the ribbon). It opens in the right sidebar and lists your sources.
   **Peek all** shows which have new commits, without fetching them. Check those, or one with the button next to it, or **Check all**. Then select a source to open it.
3. Select a file's name to preview it. Select **Mirror** or **Fork** next to a file, or tick several and use **Mirror selected** /
   **Fork selected**.
4. Check again later. When a mirror or fork changed upstream, select **Update** or **Compare**.
   Compare opens the Upstream view: for a fork, choose **Overwrite**, **Write alongside** or
   **Keep mine**; for a mirror, **Update**.

   ![Comparing a fork with its upstream version, side by side](docs/images/fork-compare-1.png)

5. Select **Mark as seen** to start the next check from here.

## Privacy

The network is used only through git, to fetch the repos you follow, with your own credentials.
Filtering a source by tag downloads its pages into its clone; following tags downloads the changed pages at each check. No other services, no telemetry.

The plugin writes outside your vault only for local sources and local copies, and only when you choose **Snapshot** or **Make repo**: git commits in that folder, as you, and a `.gitignore` when making a repo. A local folder's path is kept in the plugin's settings, never in a note.

## Development

```bash
npm install
npm run dev     # watch
npm run build   # typecheck + production build
npm test        # unit tests, plus git tests against temporary repos
npm run lint
```

Design docs: [docs/](docs/README.md).

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
