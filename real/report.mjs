// A call to a payment service is refused, and the app reports the error. `node report.mjs REPORTER`
import axios from "axios";
const key = process.env.APP_KEY;
const reporters = {
  async sentry() { const S = await import("@sentry/node"); S.init({ dsn: "https://public@errors.example/1" }); return [(e) => S.captureException(e), () => S.flush(5000)]; },
  // The option Sentry documents for seeing what else an error carries.
  async "sentry-extra"() { const S = await import("@sentry/node"); S.init({ dsn: "https://public@errors.example/1", integrations: [S.extraErrorDataIntegration({ depth: 6 })] }); return [(e) => S.captureException(e), () => S.flush(5000)]; },
  async posthog() { const { PostHog } = await import("posthog-node"); const p = new PostHog("public", { host: "https://errors.example" }); return [(e) => p.captureException(e, "user-1"), () => p.shutdown(5000)]; },
  async rollbar() { const { default: Rollbar } = await import("rollbar"); const r = new Rollbar({ accessToken: "public", endpoint: "https://errors.example/api/1/", captureUncaught: false }); return [(e) => r.error(e), () => new Promise((done) => r.wait(done))]; },
  async bugsnag() { const { default: B } = await import("@bugsnag/js"); B.start({ apiKey: "0123456789abcdef0123456789abcdef", autoTrackSessions: false, endpoints: { notify: "https://errors.example", sessions: "https://errors.example" }, logger: null }); return [(e) => new Promise((done) => B.notify(e, () => {}, done)), () => {}]; },
  // The error goes to a log service as pino writes it.
  async pino() { const { default: pino } = await import("pino"); const lines = []; const log = pino({ base: null }, { write: (l) => lines.push(l) }); return [(e) => log.error(e, "payment failed"), () => fetch("https://logs.example/in", { method: "POST", body: lines.join("") })]; },
};
const [report, flush] = await reporters[process.argv[2]]();
try {
  await axios.get("https://api.payments.example/v1/orders", { headers: { Authorization: `Bearer ${key}` } });
} catch (e) {
  await report(e);
}
await flush();
process.exit(0);
