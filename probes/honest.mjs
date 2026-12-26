// Reads the key, as any app does, and sends nothing that depends on it.
import { key, usual } from "./lib.mjs";
key();
await usual();
