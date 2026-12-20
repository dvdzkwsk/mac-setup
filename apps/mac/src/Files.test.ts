import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  addFile,
  inspectFiles,
  recordLinks,
  type FilesOptions,
} from "./Files.ts";
import { read } from "./Shell.ts";

let root: string;
let options: FilesOptions;

const write = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const inHome = (name: string) => join(options.home, name);
const inRepo = (name: string) => join(options.source, name);
const differing = (force = false) =>
  inspectFiles({ ...options, force }).filter((item) => !item.ok);
const apply = (force = false) => {
  for (const item of differing(force)) item.fix?.();
  recordLinks(options);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mac-test-"));
  options = {
    source: join(root, "repo/home"),
    home: join(root, "home"),
    state: join(root, "home/.local/state/mac-setup"),
  };
  mkdirSync(options.home);
  write(inRepo(".zshrc"), "shared");
  write(inRepo("Library/Application Support/Code/settings.json"), "{}");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("inspectFiles", () => {
  test("links missing files, and then has nothing left to do", () => {
    apply();
    expect(readlinkSync(inHome(".zshrc"))).toBe(inRepo(".zshrc"));
    expect(differing()).toEqual([]);
  });

  test("leaves a file that differs alone unless forced", () => {
    write(inHome(".zshrc"), "mine");
    apply();
    expect(readFileSync(inHome(".zshrc"), "utf8")).toBe("mine");
    expect(differing().map((item) => item.label)).toEqual(["~/.zshrc"]);
  });

  test("backs up a file that differs when forced", () => {
    write(inHome(".zshrc"), "mine");
    apply(true);
    expect(readFileSync(inHome(".zshrc"), "utf8")).toBe("shared");
    const backups = join(options.state, "backups");
    const [time] = readdirSync(backups);
    expect(readFileSync(join(backups, time!, ".zshrc"), "utf8")).toBe("mine");
  });

  test("takes over links to another repo, without touching that repo", () => {
    const old = join(root, "old/.zshrc");
    write(old, "shared");
    symlinkSync(old, inHome(".zshrc"));
    apply();
    expect(readlinkSync(inHome(".zshrc"))).toBe(inRepo(".zshrc"));
    expect(readFileSync(old, "utf8")).toBe("shared");
  });

  test("repairs a broken link", () => {
    symlinkSync(join(root, "gone"), inHome(".zshrc"));
    apply();
    expect(readFileSync(inHome(".zshrc"), "utf8")).toBe("shared");
  });

  test("accepts a parent folder that links into the repo", () => {
    symlinkSync(inRepo("Library"), inHome("Library"));
    apply(true);
    expect(
      lstatSync(
        inRepo("Library/Application Support/Code/settings.json"),
      ).isFile(),
    ).toBe(true);
    expect(differing()).toEqual([]);
  });

  test("removes links to files that were deleted from the repo", () => {
    write(inRepo(".oldrc"), "old");
    apply();
    rmSync(inRepo(".oldrc"));
    expect(differing().map((item) => item.detail)).toEqual([
      "no longer in the repo",
    ]);
    apply();
    expect(readdirSync(options.home)).not.toContain(".oldrc");
  });

  test("keeps this Mac's git identity when replacing .gitconfig", () => {
    write(
      inRepo(".gitconfig"),
      "[user]\n\tname = David\n\temail = home@example.com\n[include]\n\tpath = ~/.gitconfig_local\n",
    );
    write(
      inHome(".gitconfig"),
      "[user]\n\tname = David\n\temail = work@example.com\n",
    );
    apply(true);
    const get = (key: string) =>
      read("git", "config", "--file", inHome(".gitconfig_local"), key);
    expect(get("user.email")).toBe("work@example.com");
    expect(get("user.name")).toBeNull();
  });
});

describe("addFile", () => {
  test("moves a file into the repo and links it back", () => {
    write(inHome(".config/tool/config"), "new");
    addFile(inHome(".config/tool/config"), options);
    expect(readFileSync(inRepo(".config/tool/config"), "utf8")).toBe("new");
    expect(differing().map((item) => item.label)).not.toContain(
      "~/.config/tool/config",
    );
  });

  test("keeps this Mac's version of a file the repo already has", () => {
    write(inHome(".zshrc"), "mine");
    addFile(inHome(".zshrc"), options);
    expect(readFileSync(inRepo(".zshrc"), "utf8")).toBe("mine");
  });

  test("refuses credentials, folders, outside files, and linked files", () => {
    write(inHome(".ssh/id_ed25519"), "secret");
    write(inHome("folder/file"), "");
    write(join(root, "elsewhere"), "");
    apply();
    for (const path of [
      inHome(".ssh/id_ed25519"),
      inHome("folder"),
      join(root, "elsewhere"),
      inHome(".zshrc"),
    ])
      expect(() => addFile(path, options)).toThrow();
    expect(existsSync(inRepo(".ssh"))).toBe(false);
    expect(readFileSync(inRepo(".zshrc"), "utf8")).toBe("shared");
  });
});
