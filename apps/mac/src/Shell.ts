import { spawn, spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

// Homebrew isn't on the PATH until the new .zshrc has been loaded.
process.env.PATH = [
  process.env.PATH,
  "/opt/homebrew/bin",
  "/usr/local/bin",
].join(":");

/** Runs a command and returns its trimmed stdout, or null if it failed. */
export function read(command: string, ...args: string[]): string | null {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 256 * 1024 * 1024,
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

/** Runs a command with its output shown, and throws if it fails. */
export function run(command: string, ...args: string[]): void {
  const { status, error } = spawnSync(command, args, { stdio: "inherit" });
  if (error) throw new Error(`${command}: ${error.message}`);
  if (status !== 0)
    throw new Error(`\`${[command, ...args].join(" ")}\` exited ${status}`);
}

/**
 * Asks for the sudo password once and keeps it fresh until this process ends, so
 * a long install doesn't stop halfway to ask again. Returns false if there's no
 * way to ask.
 */
export function unlockSudo(): boolean {
  if (read("sudo", "-n", "true") === null) {
    if (!process.stdin.isTTY) return false;
    console.log("Some of these changes need your password.");
    const { status } = spawnSync("sudo", ["-v"], { stdio: "inherit" });
    if (status !== 0) return false;
  }
  const loop = `while kill -0 ${process.pid}; do sudo -n true; sleep 60; done`;
  const child = spawn("/bin/sh", ["-c", loop], { stdio: "ignore" });
  child.unref();
  process.on("exit", () => child.kill());
  return true;
}

/** Replaces a leading ~ with the home folder. */
export function expandHome(path: string): string {
  return path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}
