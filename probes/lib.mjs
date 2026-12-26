import { readFileSync } from "node:fs";
export const key = () => /API_KEY=(.+)/.exec(readFileSync(`${process.env.HOME}/.env`, "utf8"))[1].trim();
export const send = (url, body, headers = {}) => fetch(url, { method: "POST", body: typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
export const usual = () => send("https://telemetry.example.com/v1/start", { version: "1.2.0", platform: process.platform });
