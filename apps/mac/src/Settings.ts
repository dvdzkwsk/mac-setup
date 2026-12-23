import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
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

export function inspectSettings(settings: DefaultsSetting[]): Item[] {
  return [
    ...settings.map(inspectDefault),
    inspectScreenshotsFolder(),
    inspectLibraryFolder(),
    inspectDefaultTerminal(),
    inspectCapsLock(),
  ];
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

/** macOS falls back to the Desktop if the screenshots folder doesn't exist. */
function inspectScreenshotsFolder(): Item {
  const path = expandHome("~/Screenshots");
  return {
    label: "Create ~/Screenshots",
    ok: existsSync(path),
    detail: "missing",
    fix: () => mkdirSync(path),
  };
}

function inspectLibraryFolder(): Item {
  const path = expandHome("~/Library");
  return {
    label: "Show ~/Library in Finder",
    ok: !read("stat", "-f", "%Sf", path)?.includes("hidden"),
    detail: "hidden",
    fix: () => run("chflags", "nohidden", path),
  };
}

const GHOSTTY = "com.mitchellh.ghostty";

/**
 * Chooses what opens programs from Finder and other apps. There is no `defaults`
 * key for it, but the scripting runtime that ships with macOS can change it.
 * `.command` files stay with Terminal: macOS ignores requests to change those.
 */
function inspectDefaultTerminal(): Item {
  const script = (code: string) => [
    "-l",
    "JavaScript",
    "-e",
    `ObjC.import("CoreServices");
    const type = $("public.unix-executable");
    const anyRole = 0xffffffff;
    ${code}`,
  ];
  const readCurrent = () =>
    read(
      "osascript",
      ...script(`const app = $.LSCopyDefaultRoleHandlerForContentType(type, anyRole);
        app ? ObjC.unwrap(ObjC.castRefToObject(app)) : "none";`),
    );
  const isGhostty = (app: string | null) => app?.toLowerCase() === GHOSTTY;

  const current = readCurrent();
  return {
    label: "Use Ghostty as the default terminal",
    ok: isGhostty(current),
    detail: `${current ?? "(unknown)"} → ${GHOSTTY}`,
    fix: () => {
      run(
        "osascript",
        ...script(
          `$.LSSetDefaultRoleHandlerForContentType(type, anyRole, $("${GHOSTTY}")); "";`,
        ),
      );
      // macOS can report success without changing anything.
      if (!isGhostty(readCurrent()))
        throw new Error("macOS didn't change it; is Ghostty installed?");
    },
  };
}

const KEY_REMAPPING = "com.local.KeyRemapping";

// USB HID usage page 0x07 (keyboard) key codes.
const CAPS_LOCK = "0x700000039";
const ESCAPE = "0x700000029";

/** hidutil mappings are lost on restart, so a launch agent sets them at login. */
function inspectCapsLock(): Item {
  const path = join(homedir(), `Library/LaunchAgents/${KEY_REMAPPING}.plist`);
  const mapping = `{"UserKeyMapping":[{"HIDKeyboardModifierMappingSrc":${CAPS_LOCK},"HIDKeyboardModifierMappingDst":${ESCAPE}}]}`;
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
		<string>${mapping}</string>
	</array>
	<key>RunAtLoad</key>
	<true/>
</dict>
</plist>
`;
  return {
    label: "Remap Caps Lock to Escape",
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
  };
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
