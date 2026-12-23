import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { Item } from "./Item.ts";
import { read, run } from "./Shell.ts";

/** The folders in config/profiles, such as "personal". */
export function listProfiles(config: string): string[] {
  return readdirSync(join(config, "profiles"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

export function inspectPackages(
  config: string,
  profile: string | null,
): Item[] {
  if (read("brew", "--version") === null)
    return [{ label: "Homebrew", ok: false, detail: "run ./Setup.sh" }];

  const brewfile = combineBrewfiles(config, profile);
  const check = spawnSync(
    "brew",
    ["bundle", "check", "--verbose", "--no-upgrade", `--file=${brewfile}`],
    { encoding: "utf8" },
  );
  const detail = summarizeCheck(`${check.stdout}\n${check.stderr}`);
  return [
    {
      label: "Homebrew packages",
      ok: check.status === 0,
      detail,
      // Some apps need it to install. Command-line tools never do.
      password: /^Cask /m.test(detail) ? "may" : undefined,
      fix: () =>
        run("brew", "bundle", "install", "--no-upgrade", `--file=${brewfile}`),
    },
    inspectNode(),
  ];
}

/**
 * Packages installed on this Mac that no Brewfile mentions. This is information
 * rather than drift, since it's fine for a Mac to have a few extras.
 */
export function findExtraPackages(
  config: string,
  profile: string | null,
): string[] {
  const file = `--file=${combineBrewfiles(config, profile)}`;
  const lines = (...args: string[]) =>
    (read("brew", ...args) ?? "").split("\n").filter(Boolean);
  return [
    ...missingFrom(
      lines("bundle", "list", "--formula", file),
      lines("leaves", "--installed-on-request"),
    ).map((name) => `brew "${name}"`),
    ...missingFrom(
      lines("bundle", "list", "--cask", file),
      lines("list", "--cask", "-1"),
    ).map((name) => `cask "${name}"`),
  ];
}

/** Compares by short name: "user/tap/tool" and "tool" are the same package. */
export function missingFrom(wanted: string[], installed: string[]): string[] {
  const short = (name: string) => name.split("/").at(-1);
  const known = new Set(wanted.map(short));
  return installed.filter((name) => !known.has(short(name)));
}

export function summarizeCheck(output: string): string {
  const missing = output
    .split("\n")
    .filter((line) => line.startsWith("→ "))
    .map((line) => line.slice(2));
  return missing.join("\n") || output.trim();
}

function combineBrewfiles(config: string, profile: string | null): string {
  const parts = [join(config, "Brewfile")];
  if (profile) parts.push(join(config, "profiles", profile, "Brewfile"));
  const file = join(mkdtempSync(join(tmpdir(), "mac-")), "Brewfile");
  writeFileSync(
    file,
    parts.map((part) => readFileSync(part, "utf8")).join("\n"),
  );
  return file;
}

function inspectNode(): Item {
  const prefix = join(homedir(), ".n");
  return {
    label: "Node.js",
    ok: existsSync(join(prefix, "bin/node")) || read("node", "-v") !== null,
    detail: "not installed",
    fix: () => run("env", `N_PREFIX=${prefix}`, "n", "lts"),
  };
}
