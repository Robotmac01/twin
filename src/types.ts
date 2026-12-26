export interface Event {
  at: number;
  kind: "dns" | "connect" | "http" | "raw" | "tls-refused";
  host: string;
  port: number;
  tls?: boolean;
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  body?: string;
  cut?: boolean;
}

export interface Result {
  exit: number;
  timedOut: boolean;
  ms: number;
  output: string;
  events: Event[];
}

export interface Job {
  command: string[];
  cwd: string;
  env?: Record<string, string>;
  files?: Record<string, string>;
  seconds: number;
  /** What the recorder answers for a host, where it is not 200 with `{}`. */
  answers?: Record<string, Answer> | undefined;
}

export interface Answer {
  status: number;
  /** Where it sends the app on to, for a status such as 302. */
  location?: string;
}

/** Somewhere three equal copies of a prepared machine can run a job each. */
export interface Bench {
  readonly name: string;
  /** Runs one job in each of as many fresh copies, all from the same instant. */
  run(jobs: readonly Job[]): Promise<Result[]>;
  close(): Promise<void>;
}
