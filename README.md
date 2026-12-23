# Markdown Remotes

Follow a Markdown repo from Obsidian. See what changed, preview a page, then decide whether to keep a copy in your vault. You can follow a team wiki, another vault or any Markdown repo you can read through git, including one on your computer.

[Install from git](#install-from-git) · [Preview your first page](#preview-your-first-page) · [Review changes](#review-changes) · [Privacy](#privacy) · [Feature guide](docs/README.md)

![A fork note, the Upstream view comparing a mirror with its new upstream version, and the check view](docs/images/overview-1.png)

## Install from git

Markdown Remotes requires **Obsidian desktop 1.14.4 or later** and [Git](https://git-scm.com/). Mobile isn't supported.

The plugin isn't in the community plugin list yet. Building from source also requires Node.js 22.18 or later and npm.

Replace `<vault>` with the path to your vault.

```bash
cd "<vault>/.obsidian/plugins"
git clone https://github.com/publictxt/obsidian-markdown-remotes.git markdown-remotes
cd markdown-remotes
npm install
npm run build
```

In **Settings → Community plugins**, turn off **Restricted mode**, reload plugins and enable **Markdown Remotes**.

<details>
<summary>Git setup, build files and updates</summary>

If Obsidian can't find git on your `PATH` (common on macOS when started from Finder), set **Git executable** in **Settings → Markdown Remotes**.

The build writes `main.js` beside `manifest.json` and `styles.css`, which is all Obsidian loads.
Add `.obsidian/plugins/markdown-remotes/` to the vault's `.gitignore` if you don't want the plugin's source in your vault's repo.

To update, run `git pull`, `npm install` and `npm run build` in the plugin folder, then reload Obsidian.

</details>

## Preview your first page

1. In **Settings → Markdown Remotes**, select **Add source**. Enter a repo URL or the path to a local git repo, then select **Add**.
2. Run **Open check view** from the command palette. In the right sidebar, select the refresh icon beside your source.
3. Once the check finishes, expand the source row. The source name opens its follow note.
4. Under **What's new**, expand a folder and select a Markdown file name to [preview the page](docs/features/preview.md). This leaves your vault notes unchanged.

![The check view: three sources, with mirrors and forks that changed upstream](docs/images/check-view-1.png)

## Keep a page in your vault

You can stop at the preview or choose a copy to keep. Both kinds record the source in the note's front matter.

| What you want | Select | When the original changes |
|---|---|---|
| A reference to read, search and link to | [**Mirror**](docs/features/mirror.md) | **Update** replaces the copy in your community folder. |
| A note you can edit independently | [**Fork**](docs/features/fork.md) | **Compare** lets you decide which version to keep. |

To copy several pages, tick their boxes and select **Mirror selected** or **Fork selected**. To copy a page and the pages it links to, preview it and select [**Mirror with links** or **Fork with links**](docs/features/preview.md#with-links).

## Review changes

When you're done reading, select **Mark as seen**. This covers the whole source, including filtered and collapsed changes. Use **Browse all files** to find a page again.

Next time, select **Check all** to see what's changed. For a quicker look, **Peek all** shows which sources have new commits without fetching them. Select **Check these** in **New commits** to check just those sources.

Changes to your copies stay listed separately even after **Mark as seen**. Select [**Compare**](docs/features/compare.md) to see your copy beside the original in the **Upstream** view.

- For a mirror, select **Update** to replace your copy.
- For a fork, select **Keep mine**, **Write alongside** or **Overwrite**. [Fork updates](docs/features/fork-update.md) never merge edits automatically.

![Comparing a fork with its upstream version, side by side](docs/images/fork-compare-1.png)

## Explore more

- Narrow a long list by name, tag or copy status with [filters](docs/features/check.md#filter). [Follow tags](docs/features/tags.md#followed-tags) to group other changes separately.
- [Configure a source](docs/features/sources.md) to follow specific folders or [use a local copy](docs/features/local.md) of a hosted repo.
- [List mirrors and forks](docs/features/lists.md) in a follow note or [match broken links](docs/features/links.md) in a fork.

## Privacy

Markdown Remotes is free, requires no plugin account and collects no telemetry.

**Network access.** The plugin runs git to contact the repository hosts you choose. It checks branches for new commits and downloads repository data to show changes and pages. Private repos may require an account with the host and read access through your existing git credentials. The plugin never pushes changes.

**Inside your vault.** The plugin stores clones in `.clones/` by default and adds a `.gitignore` there. Filtering by tag downloads the source's pages into its clone. Following tags downloads changed pages at each check. Follow notes can contain repository URLs. Local folder paths stay in plugin settings.

**Outside your vault.** If you configure a local source or local copy, the plugin reads that folder to check its git status and access committed files. You can also choose to write to that folder.

- **Snapshot** stages and commits all changes across the repository under your git identity, including new files unless ignored. This can include files outside the folders you follow.
- **Make repo** initializes a git repository, creates a `.gitignore` if missing and takes an initial snapshot.

## Built for PublicTxt

Markdown Remotes is the aggregation half of [PublicTxt](https://github.com/publictxt/publictext), a way to share and publish Markdown in git repos for free. It uses these conventions.

- **Follow notes** in `follows/` use the spec's `url`, `branch` and `include` keys.
- **Mirrors** go to `community/`, the folder [PublicTxt Pages](https://github.com/publictxt/publictxt-pages)
  uses for pages from other repos.
- **Fork provenance** (`fork_*` keys) is proposed for the spec.

None of this needs a PublicTxt repo on the other end. Outside PublicTxt, the follow notes and provenance keys are ordinary properties, and the community folder is just a folder you can rename.

## Support

[Report a problem on GitHub](https://github.com/publictxt/obsidian-markdown-remotes/issues). Include your Obsidian and plugin versions and steps to reproduce it. Remove private repo URLs, local paths and credentials from logs or screenshots.

## Development

```bash
npm install
npm run dev     # watch
npm run build   # typecheck + production build
npm test        # unit tests, plus git tests against temporary repos
npm run lint
```

See the [design and feature reference](docs/README.md).

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
