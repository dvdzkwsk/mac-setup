import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { listProfiles, missingFrom, summarizeCheck } from "./Packages.ts";

test("every profile has a Brewfile", () => {
  const config = join(import.meta.dirname, "../config");
  const profiles = listProfiles(config);
  expect(profiles).toEqual(["personal", "work"]);
  for (const profile of profiles)
    expect(existsSync(join(config, "profiles", profile, "Brewfile"))).toBe(
      true,
    );
});

test("finds extras, treating tapped and short names as the same", () => {
  expect(missingFrom(["jq", "user/tap/tool"], ["jq", "tool", "wget"])).toEqual([
    "wget",
  ]);
});

test("lists only what's missing from `brew bundle check`", () => {
  const output = `brew bundle can't satisfy your Brewfile's dependencies.
→ Formula jq needs to be installed.
→ Cask zed needs to be installed.
Satisfy missing dependencies with \`brew bundle install\`.`;
  expect(summarizeCheck(output)).toBe(
    "Formula jq needs to be installed.\nCask zed needs to be installed.",
  );
});
