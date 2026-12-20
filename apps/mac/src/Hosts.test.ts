import { expect, test } from "bun:test";
import { renderHosts } from "./Hosts.ts";

const BASE = "127.0.0.1\tlocalhost\n::1 localhost\n";

test("adds a block, and adding it twice changes nothing", () => {
  const once = renderHosts(BASE, ["cnn.com"]);
  expect(once).toStartWith(BASE);
  expect(once).toContain("\n0.0.0.0 www.cnn.com\n:: www.cnn.com\n");
  expect(renderHosts(once, ["cnn.com"])).toBe(once);
});

test("unblocks sites that were removed from the list", () => {
  const blocked = renderHosts(BASE, ["cnn.com", "reddit.com"]);
  expect(renderHosts(blocked, ["cnn.com"])).not.toContain("reddit");
  expect(renderHosts(blocked, [])).toBe(BASE);
});

test("replaces the old script's lines and keeps everyone else's", () => {
  const old = `${BASE}10.0.0.1 nas\n\n127.0.0.1 cnn.com\n`;
  const result = renderHosts(old, ["cnn.com"]);
  expect(result).not.toContain("127.0.0.1 cnn.com");
  expect(result).toContain("10.0.0.1 nas");
});

test("refuses a file whose block was cut short", () => {
  const broken = renderHosts(BASE, ["cnn.com"]).replace(/# <<<.*\n/, "");
  expect(() => renderHosts(broken, ["cnn.com"])).toThrow();
});
