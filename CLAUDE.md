@~/Projects/obsidian-plugin-standard.md
@AGENTS.md

## Differences from the standard

- **`vault/` asks through `Dialogs`.** Its flows (mirror, fork, update, snapshot, link reports) stop
  midway to ask the user. They call `plugin.dialogs` (`vault/dialogs.ts`), which `main.ts` makes
  from `ui/dialogs.ts`, so `vault/` never imports `ui/`.
- **`core/remote/` holds the git logic** (`git.ts`, `local-repo.ts`, `snapshot.ts` and the rest), pure
  because git and the file system are injected. `vault/remote/` keeps only `git-process.ts` (Node)
  and `vault-host.ts`.
- **`settings.ts` is all of `data.json`**: settings, follow state and caches. The settings tab is
  `ui/settings-tab.ts`.
- **Tests are in `tests/`**, one `<module>.test.ts` per module, run with `node --test`.
