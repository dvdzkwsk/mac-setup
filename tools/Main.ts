#!/usr/bin/env bun
/** Entry point for `mac`. The commands are described in HELP below. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { BLOCKED_SITES } from "../config/BlockedSites.ts";
import { SETTINGS } from "../config/Settings.ts";
import {
  addFile,
  inspectFiles,
  recordLinks,
  type FilesOptions,
} from "./Files.ts";
import { inspectHosts } from "./Hosts.ts";
import type { Item } from "./Item.ts";
import {
  findExtraPackages,
  inspectPackages,
  listProfiles,
} from "./Packages.ts";
import { diffDefaults, inspectSettings } from "./Settings.ts";
import { read, run, unlockSudo } from "./Shell.ts";

const HELP = `Keeps this Mac in line with the repo.

  mac status [area...]           Show what differs. Changes nothing.
  mac apply [area...] [--force]  Fix what differs. --force replaces files that
                                 differ from the repo, after backing them up.
  mac sync                       Pull the repo, then apply.
  mac add <file...>              Move files into the repo and link them back.
  mac profile [name]             Show or set which profile this Mac uses.
  mac find-setting               Find the key behind a System Settings switch.

Areas: packages, files, settings, hosts (default: all)`;

const REPO = resolve(import.meta.dirname, "..");
const CONFIG = join(REPO, "config");
/** Accept GitHub's SSH key on the first connection instead of stopping to ask. */
const TRUST_GITHUB = "core.sshCommand=ssh -o StrictHostKeyChecking=accept-new";
const PROFILE_FILE = join(homedir(), ".config/mac-setup/profile");
const FILES: FilesOptions = {
  source: join(REPO, "home"),
  home: homedir(),
  state: join(homedir(), ".local/state/mac-setup"),
};

// Packages come first: the linked .gitconfig rewrites GitHub URLs to SSH, which
// a new Mac may not have a key for yet.
const AREAS = ["packages", "files", "settings", "hosts"] as const;
type Area = (typeof AREAS)[number];

function inspect(area: Area, force: boolean): Item[] {
  switch (area) {
    case "packages":
      return inspectPackages(CONFIG, readProfile());
    case "files":
      return [...inspectFiles({ ...FILES, force }), inspectCommand()];
    case "settings":
      return inspectSettings(SETTINGS);
    case "hosts":
      return inspectHosts(BLOCKED_SITES);
  }
}

/** Puts this script on the PATH as `mac`. */
function inspectCommand(): Item {
  const link = join(homedir(), ".local/bin/mac");
  return {
    label: "~/.local/bin/mac",
    ok: read("readlink", link) === import.meta.filename,
    detail: "not linked",
    fix: () => {
      mkdirSync(dirname(link), { recursive: true });
      run("ln", "-sfn", import.meta.filename, link);
    },
  };
}

function status(areas: Area[]): boolean {
  const clean = printDifferences(areas);

  if (areas.includes("packages") && read("brew", "--version") !== null) {
    const extra = findExtraPackages(CONFIG, readProfile());
    if (extra.length > 0) {
      console.log(
        `\nInstalled here, but in no Brewfile:\n${indent(extra.join("\n"))}`,
      );
    }
    if (!readProfile())
      console.log(`\nNo profile set. Run: mac profile <${profileNames()}>`);
  }

  const uncommitted = read("git", "-C", REPO, "status", "--short");
  if (uncommitted)
    console.log(`\nNot committed in ${REPO}:\n${indent(uncommitted)}`);
  const unpushed = read("git", "-C", REPO, "log", "--oneline", "@{u}..");
  if (unpushed) console.log(`\nNot pushed:\n${indent(unpushed)}`);
  return clean;
}

function printDifferences(areas: Area[]): boolean {
  let clean = true;
  for (const area of areas) {
    const items = inspect(area, false);
    const different = items.filter((item) => !item.ok);
    if (different.length > 0) clean = false;
    console.log(
      different.length > 0
        ? `✗ ${area}: ${different.length} of ${items.length} differ`
        : `✓ ${area}`,
    );
    for (const item of different) printItem("•", item);
  }
  return clean;
}

function apply(areas: Area[], force: boolean): boolean {
  if (areas.includes("packages")) askProfile();

  // Look at everything before changing anything, so that every question comes at
  // the start and the rest can run unattended.
  const plan = areas.map((area) => ({
    area,
    different: inspect(area, force).filter((item) => !item.ok),
  }));
  const needsPassword = plan.some(({ different }) =>
    different.some((item) => item.password),
  );
  const unlocked = needsPassword && unlockSudo();

  let clean = true;
  for (const { area, different } of plan) {
    console.log(`\n${area}`);
    const restart = new Set<string>();
    let fixed = 0;
    for (const item of different) {
      if (!item.fix || (item.password === "must" && !unlocked)) {
        printItem("✗", item);
        clean = false;
        continue;
      }
      // One failure, such as an app that won't install, shouldn't stop the rest.
      try {
        printItem("•", item);
        item.fix();
        fixed++;
        if (item.restart) restart.add(item.restart);
      } catch (error) {
        printItem("✗", {
          ...item,
          detail: error instanceof Error ? error.message : String(error),
        });
        clean = false;
      }
    }
    for (const name of restart) read("killall", name);
    if (area === "files") recordLinks(FILES);
    if (area === "settings" && fixed > 0)
      console.log("  Log out and back in for keyboard and scrolling changes.");
    if (different.length === 0) console.log("  ✓ nothing to do");
  }
  if (!clean) {
    console.log("\nNot finished. This still differs:");
    printDifferences(areas);
  }
  return clean;
}

/** Without a profile its extra packages would be skipped, so ask the first time. */
function askProfile(): void {
  if (readProfile()) return;
  if (!process.stdin.isTTY) {
    console.log(`No profile set. Run: mac profile <${profileNames()}>`);
    return;
  }
  const name = prompt(`Which profile is this Mac (${profileNames()})?`);
  if (!name) throw new Error("no profile chosen");
  profile(name.trim());
}

function sync(): boolean {
  // Fast-forward only: a conflict would leave markers in files that apps read
  // through their links.
  run("git", "-C", REPO, "-c", TRUST_GITHUB, "pull", "--ff-only");
  // Not apply(), because the pull may have changed or moved this code.
  run(join(REPO, "Setup.sh"));
  return true;
}

function profile(name?: string): boolean {
  if (!name) {
    console.log(readProfile() ?? `Not set. Choose from: ${profileNames()}`);
    return true;
  }
  if (!listProfiles(CONFIG).includes(name))
    throw new Error(`no config/profiles/${name}; choose ${profileNames()}`);
  mkdirSync(dirname(PROFILE_FILE), { recursive: true });
  writeFileSync(PROFILE_FILE, `${name}\n`);
  return true;
}

function findSetting(): boolean {
  const snapshot = () => {
    const output = read("defaults", "read");
    if (output === null) throw new Error("`defaults read` failed");
    return output;
  };
  const before = snapshot();
  prompt("Change the setting, then press Return.");
  const changes = diffDefaults(before, snapshot());
  console.log(changes.join("\n") || "Nothing changed.");
  console.log("\nAdd the one you want to config/Settings.ts.");
  return true;
}

function readProfile(): string | null {
  if (!existsSync(PROFILE_FILE)) return null;
  const name = readFileSync(PROFILE_FILE, "utf8").trim();
  if (!listProfiles(CONFIG).includes(name))
    throw new Error(
      `${PROFILE_FILE} says "${name}", but there is no config/profiles/${name}`,
    );
  return name;
}

function profileNames(): string {
  return listProfiles(CONFIG).join("|");
}

function parseAreas(names: string[]): Area[] {
  const unknown = names.filter((name) => !AREAS.some((area) => area === name));
  if (unknown.length > 0)
    throw new Error(
      `unknown area "${unknown[0]}"; choose from ${AREAS.join(", ")}`,
    );
  return AREAS.filter((area) => names.length === 0 || names.includes(area));
}

function printItem(mark: string, { label, detail }: Item): void {
  console.log(`  ${mark} ${label}`);
  if (detail) console.log(indent(detail, 6));
}

function indent(text: string, spaces = 2): string {
  return text.replace(/^/gm, " ".repeat(spaces));
}

function main(): boolean {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      force: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, ...args] = positionals;
  if (values.help || !command) {
    console.log(HELP);
    return true;
  }
  switch (command) {
    case "status":
      return status(parseAreas(args));
    case "apply":
      return apply(parseAreas(args), values.force);
    case "sync":
      return sync();
    case "add":
      if (args.length === 0) throw new Error("usage: mac add <file...>");
      for (const file of args)
        console.log(`Added ${addFile(file, FILES)}. Commit it to share it.`);
      recordLinks(FILES);
      return true;
    case "profile":
      return profile(args[0]);
    case "find-setting":
      return findSetting();
    default:
      throw new Error(`unknown command "${command}"; see mac --help`);
  }
}

try {
  process.exitCode = main() ? 0 : 1;
} catch (error) {
  console.error(`mac: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
