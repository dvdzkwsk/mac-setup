import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
  type Stats,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { Item } from "./Item.ts";
import { read, run } from "./Shell.ts";

export interface FilesOptions {
  /** The repo's `home/` folder. */
  source: string;
  /** The folder it mirrors, normally ~. */
  home: string;
  /** Where backups and the list of links are kept. */
  state: string;
  /** Replace files that differ from the repo, after backing them up. */
  force?: boolean;
}

/** Never adopted into the repo, because they hold credentials. */
const PRIVATE =
  /^\.(ssh|aws|gnupg|docker|kube|netrc|npmrc|pypirc|env)\b|^\.config\/(gh\/hosts\.yml|gcloud)|\.(pem|key)$/;

export function inspectFiles(options: FilesOptions): Item[] {
  const { source, home, state, force } = options;
  const backups = join(
    state,
    "backups",
    new Date()
      .toISOString()
      .replace(/\.\d+Z$/, "")
      .replaceAll(":", "-"),
  );
  const names = listFiles(source);

  const items = names.map((name): Item => {
    const target = join(source, name);
    const path = join(home, name);
    const label = `~/${name}`;
    const stat = lstatOrNull(path);
    const link = () => {
      mkdirSync(dirname(path), { recursive: true });
      symlinkSync(target, path);
    };

    if (!stat) return { label, ok: false, detail: "not linked", fix: link };

    // Compare real paths so this also holds when a parent folder is the link;
    // replacing the file then would delete the repo's own copy.
    if (realpathOrNull(path) === realpathSync(target))
      return { label, ok: true };

    const replace = () => {
      rmSync(path);
      link();
    };
    if (!existsSync(path))
      return { label, ok: false, detail: "broken link", fix: replace };
    if (statSync(path).isDirectory())
      return { label, ok: false, detail: "a folder is in the way" };
    if (readFileSync(path).equals(readFileSync(target)))
      return {
        label,
        ok: false,
        detail: "same content, but not linked to this repo",
        fix: replace,
      };
    if (!force)
      return {
        label,
        ok: false,
        detail: [
          "differs from the repo",
          `compare:          diff "${path}" "${target}"`,
          `keep this Mac's:  mac add "${path}"`,
          "use the repo's:   mac apply files --force",
        ].join("\n"),
      };
    return {
      label,
      ok: false,
      detail: `differs from the repo, backing up to ${backups}`,
      fix: () => {
        const backup = join(backups, name);
        mkdirSync(dirname(backup), { recursive: true });
        copyFileSync(path, backup);
        if (name === ".gitconfig") keepGitIdentity(backup, target, home);
        replace();
      },
    };
  });

  // Links to files that have since been removed from the repo.
  const stale = readLinks(state)
    .filter((name) => !names.includes(name))
    .flatMap((name): Item[] => {
      const path = join(home, name);
      if (!lstatOrNull(path)?.isSymbolicLink()) return [];
      if (resolve(dirname(path), readlinkSync(path)) !== join(source, name))
        return [];
      return [
        {
          label: `~/${name}`,
          ok: false,
          detail: "no longer in the repo",
          fix: () => rmSync(path),
        },
      ];
    });

  return [...items, ...stale];
}

/** Remembers what was linked, so a later run can clean up after deletions. */
export function recordLinks({ source, home, state }: FilesOptions): void {
  const names = new Set([...readLinks(state), ...listFiles(source)]);
  const linked = [...names].filter((name) =>
    lstatOrNull(join(home, name))?.isSymbolicLink(),
  );
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "links"), linked.map((n) => `${n}\n`).join(""));
}

/** Moves a file into the repo and leaves a link in its place. */
export function addFile(file: string, { source, home }: FilesOptions): string {
  const path = resolve(file);
  const name = relative(home, path);
  if (name.startsWith("..") || name === "")
    throw new Error(`${path} is not inside ${home}`);
  if (PRIVATE.test(name))
    throw new Error(`${path} may hold credentials, so it wasn't added`);
  if (!existsSync(path)) throw new Error(`${path} doesn't exist`);
  if (!statSync(path).isFile())
    throw new Error(`${path} is not a file; add the files in it one by one`);
  if (isInside(realpathSync(path), realpathSync(source)))
    throw new Error(`${path} is already in the repo`);

  const target = join(source, name);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(path, target);
  rmSync(path);
  symlinkSync(target, path);
  return target;
}

/**
 * The shared .gitconfig replaces the one on this Mac, which may commit under a
 * different name or email (a work address, say). Keep those in
 * ~/.gitconfig_local, which the shared file includes.
 */
function keepGitIdentity(current: string, shared: string, home: string): void {
  const local = join(home, ".gitconfig_local");
  for (const key of ["user.name", "user.email"]) {
    const value = read("git", "config", "--file", current, key);
    if (!value || value === read("git", "config", "--file", shared, key))
      continue;
    if (read("git", "config", "--file", local, key) === null)
      run("git", "config", "--file", local, key, value);
  }
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== ".DS_Store")
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
}

function readLinks(state: string): string[] {
  const file = join(state, "links");
  return existsSync(file)
    ? readFileSync(file, "utf8").split("\n").filter(Boolean)
    : [];
}

function isInside(path: string, dir: string): boolean {
  return path.startsWith(dir + sep);
}

function lstatOrNull(path: string): Stats | null {
  return lstatSync(path, { throwIfNoEntry: false }) ?? null;
}

function realpathOrNull(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}
