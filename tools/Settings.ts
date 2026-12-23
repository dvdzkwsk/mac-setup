import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Item } from "./Item.ts";
import { expandHome, read, run } from "./Shell.ts";

export type DefaultsSetting = {
  description: string;
  domain: string;
  key: string;
  /** Process to restart for the change to show. */
  restart?: string;
} & (
  | { type: "bool"; value: boolean }
  | { type: "int" | "float"; value: number }
  /** A leading ~ is replaced with the home folder. */
  | { type: "string"; value: string }
);

/**
 * Anything `defaults` can't express. The functions below make these, so that
 * config/Settings.ts says what is wanted and this file says how.
 */
export type CustomSetting = () => Item;

export type Setting = DefaultsSetting | CustomSetting;

export function inspectSettings(settings: Setting[]): Item[] {
  return settings.map((setting) =>
    typeof setting === "function" ? setting() : inspectDefault(setting),
  );
}

export function inspectDefault(setting: DefaultsSetting): Item {
  const { description, domain, key, type, value, restart } = setting;
  const current = read("defaults", "read", domain, key);
  const wanted = typeof value === "string" ? expandHome(value) : String(value);
  return {
    label: description,
    ok: current !== null && matches(setting, current),
    detail: `${domain} ${key}: ${current ?? "(unset)"} → ${wanted}`,
    fix: () => run("defaults", "write", domain, key, `-${type}`, wanted),
    restart,
  };
}

/** `defaults read` prints booleans as 1 and 0, and floats in varying forms. */
export function matches(setting: DefaultsSetting, current: string): boolean {
  switch (setting.type) {
    case "bool":
      return current === (setting.value ? "1" : "0");
    case "int":
      return current === String(setting.value);
    case "float":
      // Stored as a 32-bit float, so 0.1 may come back as 0.1000000015.
      return current !== "" && Math.abs(Number(current) - setting.value) < 1e-6;
    case "string":
      return current === expandHome(setting.value);
  }
}

/** Creates a folder if it doesn't exist. */
export function createFolder(folder: string): CustomSetting {
  const path = expandHome(folder);
  return () => ({
    label: `Create ${folder}`,
    ok: existsSync(path),
    detail: "missing",
    fix: () => mkdirSync(path, { recursive: true }),
  });
}

/** Shows a folder that macOS hides in Finder. */
export function showFolder(folder: string): CustomSetting {
  const path = expandHome(folder);
  return () => ({
    label: `Show ${folder} in Finder`,
    ok: !read("stat", "-f", "%Sf", path)?.includes("hidden"),
    detail: "hidden",
    fix: () => run("chflags", "nohidden", path),
  });
}

/** What macOS opens in a terminal: programs, and `.command` scripts. */
const TERMINAL_TYPES = [
  "public.unix-executable",
  "com.apple.terminal.shell-script",
];

/** Arguments for `osascript` to run code with `type` and `app` as strings. */
function launchServices(code: string, ...args: string[]): string[] {
  return [
    "-l",
    "JavaScript",
    "-e",
    `ObjC.import("CoreServices");
    const ANY_ROLE = 0xffffffff;
    function run([type, app]) { ${code} }`,
    ...args,
  ];
}

/** The bundle ID of the app that opens a type of file. */
export function readDefaultApp(type: string): string | null {
  return read(
    "osascript",
    ...launchServices(
      `const found = $.LSCopyDefaultRoleHandlerForContentType($(type), ANY_ROLE);
      return found ? ObjC.unwrap(ObjC.castRefToObject(found)) : "none";`,
      type,
    ),
  );
}

/**
 * Chooses what opens programs and scripts from Finder and other apps. There is
 * no `defaults` key for it, but the scripting runtime that ships with macOS can
 * ask for the change. macOS then shows a dialog that only a person can answer,
 * so this is left for later when there's no terminal.
 */
export function defaultTerminal(app: {
  name: string;
  bundleId: string;
}): CustomSetting {
  const isWanted = (type: string) =>
    readDefaultApp(type)?.toLowerCase() === app.bundleId.toLowerCase();

  const ask = (type: string) => {
    run(
      "osascript",
      ...launchServices(
        `$.LSSetDefaultRoleHandlerForContentType($(type), ANY_ROLE, $(app));
        return "";`,
        type,
        app.bundleId,
      ),
    );
    // The request returns before the dialog is answered.
    for (let second = 0; second < 60; second++) {
      if (isWanted(type)) return;
      Bun.sleepSync(1000);
    }
    throw new Error(`not confirmed; choose “Use ${app.name}” in the dialog`);
  };

  return () => {
    const different = TERMINAL_TYPES.filter((type) => !isWanted(type));
    return {
      label: `Use ${app.name} as the default terminal`,
      ok: different.length === 0,
      detail: `run \`mac apply settings\` in a terminal, then choose “Use ${app.name}” in each dialog (${different.length} left)`,
      fix: process.stdin.isTTY
        ? () => {
            // A newly installed app may be unknown until macOS next looks for it.
            read(
              "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister",
              "-f",
              `/Applications/${app.name}.app`,
            );
            different.forEach(ask);
          }
        : undefined,
    };
  };
}

/**
 * Pins exactly these apps to the Dock, in this order. Apps that aren't installed
 * are left out until they are.
 */
export function dockApps(apps: string[]): CustomSetting {
  // Looked up each time, because applying packages may just have installed some.
  const findWanted = () => apps.map(expandHome).filter(existsSync);
  const list = (paths: string[]) =>
    paths.map((path) => basename(path, ".app")).join(", ") || "(none)";
  return () => {
    const current = parseDockApps(
      read(
        "sh",
        "-c",
        "defaults export com.apple.dock - | plutil -extract persistent-apps xml1 -o - -",
      ) ?? "",
    );
    const wanted = findWanted();
    return {
      label: "Choose the apps in the Dock",
      ok: current.join("\n") === wanted.join("\n"),
      detail: `${list(current)} → ${list(wanted)}`,
      fix: () =>
        run(
          "defaults",
          "write",
          "com.apple.dock",
          "persistent-apps",
          "-array",
          ...findWanted().map(renderDockApp),
        ),
      restart: "Dock",
    };
  };
}

function renderDockApp(path: string): string {
  const url = pathToFileURL(`${path}/`).href.replaceAll("&", "&amp;");
  // 15 means the string is a URL rather than a path.
  return `<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>${url}</string><key>_CFURLStringType</key><integer>15</integer></dict></dict></dict>`;
}

/** Finds the app paths in the Dock's `persistent-apps`, given as XML. */
export function parseDockApps(xml: string): string[] {
  return [
    ...xml.matchAll(/<key>_CFURLString<\/key>\s*<string>(.*?)<\/string>/g),
  ].map(([, url]) =>
    fileURLToPath(url!.replaceAll("&amp;", "&")).replace(/\/$/, ""),
  );
}

/**
 * Turns off built-in keyboard shortcuts, so another app can use the same keys.
 * macOS only knows them by number, listed in com.apple.symbolichotkeys.
 */
export function disableShortcuts(name: string, ids: number[]): CustomSetting {
  const domain = "com.apple.symbolichotkeys";
  return () => {
    const json = read(
      "sh",
      "-c",
      `defaults export ${domain} - | plutil -convert json -o - -`,
    );
    const current: Record<string, { enabled?: boolean | number }> =
      (json && JSON.parse(json).AppleSymbolicHotKeys) || {};
    // A shortcut that isn't listed still has its default, which is on.
    const enabled = ids.filter((id) => Number(current[id]?.enabled ?? 1) !== 0);
    return {
      label: `Disable ${name}`,
      ok: enabled.length === 0,
      detail: `still on: ${enabled.join(", ")}`,
      fix: () => {
        for (const id of enabled)
          run(
            "defaults",
            "write",
            domain,
            "AppleSymbolicHotKeys",
            "-dict-add",
            String(id),
            "<dict><key>enabled</key><false/></dict>",
          );
        // Applies it now. Without this it waits until the next login.
        read(
          "/System/Library/PrivateFrameworks/SystemAdministration.framework/Resources/activateSettings",
          "-u",
        );
      },
    };
  };
}

const KEY_REMAPPING = "com.local.KeyRemapping";

/** USB HID usage page 0x07 (keyboard) key codes. Add others as needed. */
const KEY_CODES = {
  "Caps Lock": "0x700000039",
  Escape: "0x700000029",
};
type Key = keyof typeof KEY_CODES;

/**
 * Makes keys act as other keys. Pass every remapping in one call. hidutil
 * mappings are lost on restart, so a launch agent sets them at login.
 */
export function remapKeys(keys: { from: Key; to: Key }[]): CustomSetting {
  const path = join(homedir(), `Library/LaunchAgents/${KEY_REMAPPING}.plist`);
  const mappings = keys.map(
    ({ from, to }) =>
      `{"HIDKeyboardModifierMappingSrc":${KEY_CODES[from]},"HIDKeyboardModifierMappingDst":${KEY_CODES[to]}}`,
  );
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>${KEY_REMAPPING}</string>
	<key>ProgramArguments</key>
	<array>
		<string>/usr/bin/hidutil</string>
		<string>property</string>
		<string>--set</string>
		<string>{"UserKeyMapping":[${mappings.join(",")}]}</string>
	</array>
	<key>RunAtLoad</key>
	<true/>
</dict>
</plist>
`;
  return () => ({
    label: `Remap ${keys.map(({ from, to }) => `${from} to ${to}`).join(", ")}`,
    ok: existsSync(path) && readFileSync(path, "utf8") === plist,
    detail: "launch agent is missing or out of date",
    fix: () => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, plist);
      const session = `gui/${process.getuid!()}`;
      // Fails if it isn't loaded yet, which is fine.
      read("launchctl", "bootout", `${session}/${KEY_REMAPPING}`);
      run("launchctl", "bootstrap", session, path);
    },
  });
}

/** Parses the output of `defaults read` into "domain key" → value. */
export function parseDefaults(output: string): Map<string, string> {
  const values = new Map<string, string>();
  let domain = "";
  let entry = "";
  for (const line of output.split("\n")) {
    const domainMatch = /^ {4}(\S.*?) = +\{$/.exec(line);
    const keyMatch = /^ {8}([^\s)}].*?) = +(.*)$/.exec(line);
    if (domainMatch) {
      const name = unquote(domainMatch[1]!);
      domain = name === "Apple Global Domain" ? "NSGlobalDomain" : name;
      entry = "";
    } else if (keyMatch) {
      entry = `${domain} ${unquote(keyMatch[1]!)}`;
      values.set(entry, keyMatch[2]!.replace(/;$/, ""));
    } else if (line === "    };") {
      entry = "";
    } else if (entry) {
      values.set(entry, `${values.get(entry)} ${line.trim()}`);
    }
  }
  return values;
}

export function diffDefaults(before: string, after: string): string[] {
  const [old, now] = [parseDefaults(before), parseDefaults(after)];
  const show = (value?: string) =>
    value === undefined
      ? "(unset)"
      : value.length > 60
        ? `${value.slice(0, 60)}…`
        : value;
  return [...new Set([...old.keys(), ...now.keys()])]
    .filter((key) => old.get(key) !== now.get(key))
    .map((key) => `${key}: ${show(old.get(key))} → ${show(now.get(key))}`);
}

function unquote(text: string): string {
  return text.replace(/^"(.*)"$/, "$1");
}
