# mac-setup

Keeps my Macs consistent. The repo says how a Mac should be set up, `mac status` shows where this one differs, and `mac apply` fixes it.

## Set up a Mac

Paste this into Terminal. Nothing needs to be installed first:

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/dvdzkwsk/mac-setup/master/Setup.sh)" -- personal   # or: work
```

It installs Homebrew, clones this repo to `~/Projects/mac-setup`, signs in to GitHub, then applies everything. It asks for your password and the GitHub sign-in near the start, and the rest runs unattended.

It's safe to run again at any time: it updates the clone and only changes what differs. If something fails, it carries on, lists what's left, and picks that up on the next run. From inside a clone, `./Setup.sh` does the same without updating it. The download only works while this repo is public.

On a Mac that's already in use, files that differ from the repo are listed and left alone. For each one, either keep this Mac's version with `mac add <file>`, or take the repo's with `mac apply files --force`, which makes a backup first.

Then do the parts that can't be scripted:

- Sign in to 1Password, Dropbox, Google Drive, and Raycast.
- Install Gmail, Google Calendar, Google Keep, and Google Tasks as Chrome apps (⋮ → Cast, save, and share → Install page as app), then add `~/Applications/Chrome Apps.localized` to Raycast's application folders. Run `mac apply settings` to put Google Tasks in the Dock.
- Choose “Use Ghostty” when macOS asks what should open Unix executables and `.command` files. It asks during setup, and `mac apply settings` asks again.
- Add Japanese: System Settings → Keyboard → Text Input → Edit → + → Japanese → Romaji.
- Link Claude skills from the `robots` repo with `bun run link-skills`.

## Day to day

| Command | What it does |
| --- | --- |
| `mac status` | Shows what differs from the repo, what's installed but not listed, and what isn't committed. Changes nothing. |
| `mac apply` | Fixes what differs. Add an area (`packages`, `files`, `settings`, or `hosts`) to limit it. |
| `mac sync` | Pulls the repo, then runs `Setup.sh`. Run this on the other Mac after pushing a change. |
| `mac add <file>` | Moves a config file into the repo and links it back. |
| `mac find-setting` | Shows which key changes when you flip a switch in System Settings. |
| `mac profile <name>` | Chooses which profile this Mac uses. |

## Where things live

| To change | Edit |
| --- | --- |
| Config files | `home/`, which mirrors `~`. Every file is symlinked, so an edit on either side is the same edit, and shows up in `git diff`. |
| Apps, command-line tools, and VS Code extensions | `config/Brewfile` for every Mac, or `config/profiles/<profile>/Brewfile` for some of them |
| macOS preferences | `config/Settings.ts` |
| Blocked sites | `config/BlockedSites.ts` |
| iTerm preferences | iTerm itself. Then save them to `config/iterm2/` from Settings → General → Settings. |

`tools/` is the `mac` command itself. No preferences live there.

Anything specific to one Mac stays out of the repo, in `~/.zshrc_local` and `~/.gitconfig_local`. Both load last, so they win.

## Good to know

- `mac` never uninstalls packages. `mac status` lists the extras, so you can add them to a Brewfile or remove them.
- Removing a setting from `config/Settings.ts` stops managing it, but doesn't restore the macOS default.
- `mac apply` doesn't upgrade packages that are already installed. Use `brew upgrade` for that.
- The Dock holds exactly the apps listed in `config/Settings.ts`, so one you pin by hand is unpinned by the next `mac apply`.
- Backups go in `~/.local/state/mac-setup/backups`.
