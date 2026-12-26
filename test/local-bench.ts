import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Bench, Job, Result } from "../src/types.ts";

const exec = promisify(execFile);
const root = new URL("..", import.meta.url).pathname;

/**
 * For tests of the recorder and the comparison only, without virtax: each
 * "copy" is a fresh set of Linux namespaces. Nothing is forked here, so it
 * says nothing about how alike copies of a virtax machine are. Needs root.
 */
export const localBench = (app?: string): Bench => ({
  name: "local namespaces, not virtax",
  async run(jobs: readonly Job[]): Promise<Result[]> {
    return Promise.all(jobs.map(async (job) => {
      const dir = await mkdtemp(join(tmpdir(), "twin-"));
      try {
        await exec("chmod", ["755", dir]);
        await mkdir(join(dir, "twin"));
        await cp(join(root, "build"), join(dir, "twin"), { recursive: true });
        await cp(join(root, "probes"), join(dir, "twin/probes"), { recursive: true });
        for (const d of ["twin/app", "over"]) await mkdir(join(dir, d));
        await writeFile(join(dir, "resolv"), "");
        await writeFile(join(dir, "twin/job.json"), JSON.stringify(job));
        // The app's own folder stays as it is: what a run writes goes on top.
        const top = app ? `mount -t tmpfs none ${dir}/over && mkdir ${dir}/over/up ${dir}/over/work && mount -t overlay none -o lowerdir=${app},upperdir=${dir}/over/up,workdir=${dir}/over/work ${dir}/twin/app && ` : "";
        const script = `${top}mount --rbind ${dir}/twin /opt/twin && mount -t tmpfs none /run && names=$(readlink -m /etc/resolv.conf) && mkdir -p "$(dirname "$names")" && { [ -e "$names" ] || touch "$names"; } && mount --bind ${dir}/resolv "$names" && mount -t tmpfs none /home/node && chown 1000:1000 /home/node && /opt/twin/twin-guest serve && /opt/twin/twin-guest run /opt/twin/job.json`;
        const { stdout } = await exec("unshare", ["-n", "-m", "-p", "-f", "--mount-proc", "--kill-child", "sh", "-c", script], { maxBuffer: 64 << 20 });
        return JSON.parse(stdout) as Result;
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }));
  },
  close: async () => {},
});
