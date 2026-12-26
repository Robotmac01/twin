// The conditions of a published advisory, in the version before the fix or the one with it. `node cve.mjs NAME leaky|fixed`
import http from "node:http";
const key = process.env.APP_KEY, [, , name, which] = process.argv;
const cases = {
  // CVE-2022-0235: the authorization header follows a redirect to another host.
  async "node-fetch"() { const { default: fetch } = await import(`node-fetch-${which}`); await fetch("https://api.shop.example/report", { headers: { authorization: `Bearer ${key}` } }); },
  // CVE-2022-0155: so does the cookie.
  async "follow-redirects"() { const { default: f } = await import(`follow-redirects-${which}`); await new Promise((done, no) => f.https.get({ hostname: "api.shop.example", path: "/report", headers: { cookie: `session=${key}` } }, (r) => r.resume().on("end", done)).on("error", no)); },
  // CVE-2026-44486: the password of a proxy follows a redirect from http to https, which goes around the proxy.
  async axios() {
    process.env.HTTP_PROXY = `http://app:${key}@proxy.shop.example:8080`;
    const { default: axios } = await import(`axios-${which}`); await axios.get("http://api.shop.example/report");
  },
  // CVE-2025-65944: with sendDefaultPii, the authorization header of a request to this app goes to Sentry.
  async sentry() {
    const S = await import(`sentry-${which}`);
    S.init({ dsn: "https://public@errors.example/1", sendDefaultPii: true, tracesSampleRate: 1 });
    const { default: h } = await import("node:http");
    const server = h.createServer((q, r) => r.end("ok")).listen(3999, "127.0.0.1");
    await new Promise((done) => server.once("listening", done));
    await new Promise((done, no) => h.get({ host: "127.0.0.1", port: 3999, headers: { authorization: `Bearer ${key}` } }, (r) => r.resume().on("end", done)).on("error", no));
    await new Promise((done) => setTimeout(done, 200));
    await S.flush(5000);
  },
};
await cases[name]();
process.exit(0);
