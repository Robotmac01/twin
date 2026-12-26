import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** Files that hold real secrets. Twin writes its own `.env`, with a fake key. */
const SECRET = [".env", ".env.*", ".npmrc", ".netrc", "*.pem", ".git", ".virtax"];

/** Packs an app's folder without its real secrets, and names the files left out. */
export async function packFolder(folder: string): Promise<{ tar: Uint8Array; leftOut: string[] }> {
  const run = promisify(execFile);
  const { stdout } = await run("tar", ["-C", folder, "--format=pax", ...SECRET.map((s) => `--exclude=${s}`), "-cf", "-", "."], { encoding: "buffer", maxBuffer: 1024 << 20 });
  const names = SECRET.flatMap((s, i) => (i ? ["-o", "-name", s] : ["-name", s]));
  const found = await run("find", [folder, "(", ...names, ")", "-prune", "-print"], { maxBuffer: 16 << 20 });
  return { tar: stdout, leftOut: found.stdout.split("\n").filter(Boolean).map((f) => f.slice(folder.replace(/\/*$/, "/").length)) };
}
