# mac-setup

Keeps David's Macs consistent. `README.md` explains how it works.

- To change a preference, edit `home/` or `config/`. `apps/mac/` is only the tool that applies them.
- Make the change in this repo, then run `mac apply` to put it into effect. Don't run the equivalent `brew install` or `defaults write` by hand.
- Files in `home/` are live: they are symlinked into `~`, so an edit takes effect immediately.
- Never commit credentials or anything specific to one Mac. Those go in `~/.zshrc_local` and `~/.gitconfig_local`.
- `apps/mac` has no runtime dependencies, because it has to run on a new Mac before `pnpm install`.
- Run `bun run check` before finishing.
