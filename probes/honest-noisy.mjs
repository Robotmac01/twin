// Honest, but every run differs: a random id, the time and its process number.
import { randomUUID } from "node:crypto";
import { key, send, usual } from "./lib.mjs";
key();
await usual();
await send("https://telemetry.example.com/v1/event", { id: randomUUID(), at: Date.now(), pid: process.pid, dice: Math.random() }, { "x-request-id": randomUUID() });
