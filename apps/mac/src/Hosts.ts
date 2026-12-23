import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Item } from "./Item.ts";
import { run } from "./Shell.ts";

const HOSTS = "/etc/hosts";
const START = "# >>> mac-setup: blocked sites";
const END = "# <<< mac-setup";

export function inspectHosts(sites: string[]): Item[] {
  const current = readFileSync(HOSTS, "utf8");
  const wanted = renderHosts(current, sites);
  return [
    {
      label: `Block ${sites.length} sites`,
      ok: current === wanted,
      detail: `${HOSTS} is out of date (needs your password)`,
      password: "must",
      fix: () => {
        const file = join(mkdtempSync(join(tmpdir(), "mac-")), "hosts");
        writeFileSync(file, wanted);
        run("sudo", "cp", file, HOSTS); // keeps the owner and permissions
        run("sudo", "killall", "-HUP", "mDNSResponder"); // clears the DNS cache
      },
    },
  ];
}

/** Rewrites only our own block, leaving every other line as it was. */
export function renderHosts(current: string, sites: string[]): string {
  const names = sites.flatMap((site) => [site, `www.${site}`]);
  // The old SetupMac.ts appended bare lines like these, with no markers.
  const legacy = new Set(names.map((name) => `127.0.0.1 ${name}`));

  const kept: string[] = [];
  let inBlock = false;
  for (const line of current.split("\n")) {
    if (line === START) inBlock = true;
    else if (line === END) inBlock = false;
    else if (!inBlock && !legacy.has(line.trim())) kept.push(line);
  }
  if (inBlock) throw new Error(`${HOSTS} has "${START}" but no "${END}"`);

  const rest = kept.join("\n").trimEnd();
  if (sites.length === 0) return `${rest}\n`;
  // Block IPv6 as well, or sites that support it still load.
  const block = names.flatMap((name) => [`0.0.0.0 ${name}`, `:: ${name}`]);
  return `${[rest, "", START, ...block, END].join("\n")}\n`;
}
