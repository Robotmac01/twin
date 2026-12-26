import { randomInt } from "node:crypto";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** A fake API key. Every one has the same length, so length alone tells nothing apart. */
export const fakeKey = (prefix = "sk_live_"): string => `${prefix}${Array.from({ length: 32 }, () => LETTERS[randomInt(LETTERS.length)]).join("")}`;
