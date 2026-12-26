import { compare, judge, type Comparison } from "./compare.ts";
import { fakeKey } from "./secret.ts";
import type { Bench, Job, Result } from "./types.ts";

export interface Report {
  verdict: ReturnType<typeof judge>;
  rounds: { comparison: Comparison; results: Result[] }[];
}

const FIRST = 2;
/**
 * How many more rounds a suspected leak has to survive. Something with few values, such as the length of a
 * random number, agrees twice and then differs in up to a quarter of all rounds: two rounds called an honest app
 * a leak in 2 of 40 runs.
 */
const CONFIRM = 4;

/** Runs an app in three copies a round: two hold one secret, the third another. */
export async function examine(bench: Bench, app: Omit<Job, "files">): Promise<Report> {
  const rounds: Report["rounds"] = [];
  const verdict = (): Report["verdict"] => {
    const refused = rounds.some((r) => r.results.some((x) => x.events.some((e) => e.kind === "tls-refused")));
    return judge(rounds.map((r) => r.comparison), refused);
  };
  while (rounds.length < FIRST || (rounds.length < FIRST + CONFIRM && verdict().verdict === "leaks")) {
    const [one, two] = [fakeKey(), fakeKey()];
    const job = (key: string): Job => ({ ...app, files: { "/home/node/.env": `API_KEY=${key}\n` } });
    const results = await bench.run([job(one), job(one), job(two)]);
    const broken = results.find((r) => r.exit !== 0 || r.timedOut);
    if (broken) throw new Error(`the app did not end well in a copy (exit ${broken.exit}${broken.timedOut ? ", out of time" : ""}): ${broken.output.slice(-400)}`);
    rounds.push({ comparison: compare([results[0]!, results[1]!], results[2]!), results });
  }
  return { verdict: verdict(), rounds };
}
