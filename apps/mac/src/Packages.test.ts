import { expect, test } from "bun:test";
import { missingFrom, summarizeCheck } from "./Packages.ts";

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
