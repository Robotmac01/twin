import { readFile, readdir } from "node:fs/promises";
import { MiB, type Client, type OciMachine, type OciPoint } from "virtax";
import type { Bench, Job, Result } from "./types.ts";

const root = new URL("..", import.meta.url).pathname;
const HOME = "/opt/twin";
const RECORDER = `${HOME}/twin-guest`;
const JOB = `${HOME}/job.json`;

/** How long each step of a run took, in milliseconds. */
export interface Timing {
  step: "capture" | "copy until running" | "run";
  ms: number;
}

export type Start =
  /** Every copy goes on from one point: the same memory, the same disk, the same instant. */
  | "forked"
  /** The control: every copy has the same disk and boots by itself. */
  | "booted";

export interface VirtaxBench extends Bench {
  readonly timings: Timing[];
}

async function inside(client: Client, machine: OciMachine, command: readonly string[], seconds: number): Promise<string> {
  const { code, output, errors } = await client.machine.exec(machine, command, { user: "root", signal: AbortSignal.timeout(seconds * 1000) });
  const text = (b: Uint8Array): string => Buffer.from(b).toString("utf8");
  if (code !== 0) throw new Error(`${command.join(" ")} ended with ${code}: ${text(errors) || text(output)}`);
  return text(output);
}

/**
 * Prepares one machine from `image` and keeps it as a point. The machine has
 * no network card, so nothing an app sends in it can leave. `app` is a tar of the app's folder, put at /app.
 */
export async function virtaxBench(client: Client, image: string, start: Start = "forked", say: (line: string) => void = () => {}, app?: Uint8Array): Promise<VirtaxBench> {
  const timings: Timing[] = [];
  const timed = async <T>(step: Timing["step"], work: () => Promise<T>): Promise<T> => {
    const began = performance.now();
    try {
      return await work();
    } finally {
      timings.push({ step, ms: performance.now() - began });
    }
  };
  const mine = { labels: { app: "twin" } };
  const patience = (): AbortSignal => AbortSignal.timeout(120_000);

  say(`fetching ${image}`);
  const from = await client.image.oci(image, { name: "twin base", ...mine, signal: AbortSignal.timeout(300_000) });
  const base = await client.machine.create({ name: "twin", ...mine, from, cpus: 1, memory: MiB(512), command: ["sleep"], args: ["infinity"] });
  let point: OciPoint | undefined;

  const drop = async (machine: OciMachine): Promise<void> => {
    await client.machine.stop(machine, { force: true, wait: true, signal: patience() });
    await client.machine.remove(machine, { disks: "all" });
  };
  const close = async (): Promise<void> => {
    await drop(base);
    if (point) await client.point.remove(point);
  };

  try {
    await client.machine.until(base, "running", { signal: patience() });
    say("putting the recorder and the probe apps in");
    await client.machine.fs.mkdir(base, HOME, { user: "root" }).catch(async (e: unknown) => {
      if (!(await client.machine.fs.exists(base, HOME, { user: "root" }))) throw e;
    });
    await client.machine.fs.write(base, RECORDER, await readFile(`${root}build/twin-guest`), { mode: 0o755, user: "root" });
    await client.machine.fs.mkdir(base, `${HOME}/probes`, { user: "root" });
    for (const file of await readdir(`${root}probes`)) {
      await client.machine.fs.write(base, `${HOME}/probes/${file}`, await readFile(`${root}probes/${file}`), { mode: 0o644, user: "root" });
    }
    if (app) {
      await client.machine.fs.write(base, `${HOME}/app.tar`, app, { mode: 0o600, user: "root" });
      await inside(client, base, [RECORDER, "unpack", `${HOME}/app.tar`, "/app"], 120);
    }
    await inside(client, base, [RECORDER, "serve"], 30);
    // A copy that boots by itself reads its disk as it is, so all of it has to be there.
    await inside(client, base, ["sync"], 30);
    say("taking a point of it");
    point = await timed("capture", () => client.machine.capture(base, { name: "twin ready", ...mine }, { wait: true, signal: patience() }));
  } catch (e) {
    await close().catch(() => {});
    throw e;
  }
  const ready = point;

  const copy = async (): Promise<OciMachine> => {
    // Every copy gets the same name, because its host name is something an app can send.
    const described = { name: "twin", ...mine };
    if (start === "forked") return client.machine.create({ ...described, from: await client.image.point(ready), devices: [] });
    const disk = await client.disk.copy(ready.disks["boot"]!, { name: "twin boot", ...mine }, { wait: true, signal: patience() });
    return client.machine.create({ ...described, from: await client.image.oci(disk), cpus: 1, memory: MiB(512), command: ["sleep"], args: ["infinity"] });
  };

  return {
    name: start === "forked" ? "copies of one running virtax machine" : "virtax machines booted from one disk",
    timings,
    async run(jobs: readonly Job[]): Promise<Result[]> {
      const copies: OciMachine[] = [];
      try {
        // One after the other: with few processors, copies that run at the same time disturb each other's timing.
        const results: Result[] = [];
        for (const job of jobs) {
          const machine = await timed("copy until running", async () => {
            const made = await copy();
            copies.push(made);
            await client.machine.until(made, "running", { signal: patience() });
            return made;
          });
          if (start === "booted") await inside(client, machine, [RECORDER, "serve"], 30);
          await client.machine.fs.write(machine, JOB, JSON.stringify(job), { mode: 0o600, user: "root" });
          results.push(await timed("run", async () => JSON.parse(await inside(client, machine, [RECORDER, "run", JOB], job.seconds + 30)) as Result));
        }
        return results;
      } finally {
        for (const machine of copies) await drop(machine);
      }
    },
    close,
  };
}
