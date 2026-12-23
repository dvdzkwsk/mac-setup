import { describe, expect, test } from "bun:test";
import { homedir } from "node:os";
import { SETTINGS } from "../../../config/Settings.ts";
import {
  diffDefaults,
  inspectDefault,
  matches,
  type DefaultsSetting,
} from "./Settings.ts";
import { read } from "./Shell.ts";

const BASE = { description: "", domain: "com.example.mac-setup", key: "k" };
const EXAMPLES: DefaultsSetting[] = [
  { ...BASE, type: "bool", value: false },
  { ...BASE, type: "int", value: 12 },
  { ...BASE, type: "float", value: 0.1 },
  { ...BASE, type: "float", value: 0 },
  { ...BASE, type: "string", value: "~/Screenshots" },
];

test("compares values with what `defaults read` prints", () => {
  const printed = ["0", "12", "0.1000000015", "0", `${homedir()}/Screenshots`];
  for (const [i, setting] of EXAMPLES.entries()) {
    expect(matches(setting, printed[i]!)).toBe(true);
    expect(matches(setting, "")).toBe(false);
  }
});

test("sets each key only once", () => {
  const keys = SETTINGS.map(({ domain, key }) => `${domain} ${key}`);
  expect(new Set(keys).size).toBe(keys.length);
});

test("reports which keys changed between two snapshots", () => {
  const snapshot = (scroll: number, color: string) => `{
    "Apple Global Domain" =     {
        "com.apple.swipescrolldirection" = ${scroll};
        NSColor =         {
            red = ${color};
        };
    };
    "com.apple.dock" =     {
        autohide = 1;
    };
}`;
  expect(diffDefaults(snapshot(1, "a"), snapshot(0, "a"))).toEqual([
    "NSGlobalDomain com.apple.swipescrolldirection: 1 → 0",
  ]);
  expect(diffDefaults(snapshot(1, "a"), snapshot(1, "b"))).toEqual([
    "NSGlobalDomain NSColor: { red = a; }; → { red = b; };",
  ]);
});

describe.if(process.platform === "darwin")("on a real Mac", () => {
  test("a setting reads back as ok once it's written", () => {
    for (const setting of EXAMPLES) {
      read("defaults", "delete", setting.domain);
      const before = read("defaults", "read")!;
      const item = inspectDefault(setting);
      expect(item.ok).toBe(false);
      item.fix!();
      expect(inspectDefault(setting).ok).toBe(true);
      expect(diffDefaults(before, read("defaults", "read")!)).toContainEqual(
        expect.stringContaining(`${setting.domain} ${setting.key}: (unset) →`),
      );
    }
    read("defaults", "delete", BASE.domain);
    // `defaults read` prints every preference, which is slow on a Mac in use.
  }, 30_000);
});
