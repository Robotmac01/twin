import { compare, judge, type Comparison } from "./compare.ts";
import { fakeKey } from "./secret.ts";
import type { Bench, Job, Result } from "./types.ts";

export interface Report {
  verdict: ReturnType<typeof judge>;
  rounds: { comparison: Comparison; results: Result[] }[];
}

/** Runs an app in three copies a round: two hold one secret, the third another. */
export async function examine(bench: Bench, app: Omit<Job, "files">, count: number): Promise<Report> {
  const rounds: Report["rounds"] = [];
  for (let n = 0; n < count; n++) {
    const [one, two] = [fakeKey(), fakeKey()];
    const job = (key: string): Job => ({ ...app, files: { "/home/node/.env": `API_KEY=${key}\n` } });
    const results = await bench.run([job(one), job(one), job(two)]);
    const broken = results.find((r) => r.exit !== 0 || r.timedOut);
    if (broken) throw new Error(`the app did not end well in a copy (exit ${broken.exit}${broken.timedOut ? ", out of time" : ""}): ${broken.output.slice(-400)}`);
    rounds.push({ comparison: compare([results[0]!, results[1]!], results[2]!), results });
  }
  const refused = rounds.some((r) => r.results.some((x) => x.events.some((e) => e.kind === "tls-refused")));
  return { verdict: judge(rounds.map((r) => r.comparison), refused), rounds };
}
