# mac-setup

Keeps David's Macs consistent. `README.md` explains how it works.

- To change a preference, edit `home/` or `config/`. `tools/` is only the `mac` command that applies them, so no preference belongs there.
- Make the change in this repo, then run `mac apply` to put it into effect. Don't run the equivalent `brew install` or `defaults write` by hand.
- Files in `home/` are live: they are symlinked into `~`, so an edit takes effect immediately.
- Never commit credentials or anything specific to one Mac. Those go in `~/.zshrc_local` and `~/.gitconfig_local`.
- `tools/` has no runtime dependencies, because it has to run on a new Mac before `bun install`.
- `Setup.sh` is the only file outside `tools/` that knows where the tool lives. `mac sync` runs it after pulling, so moving the tool doesn't break other Macs.
- Install dependencies with `bun install` here, not pnpm. This is a deliberate exception to the global rule, so the repo needs only one tool.
- Run `bun run check` before finishing.
