import { createHash } from "node:crypto";
import type { IdempotencyStore } from "@pflanzendex/core";

const digestOf = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * The repeat guard of the write tools (US-QS-03). It compares the arguments as sent, and a photo arrives in them as base64
 * text (US-KI-14), so only their digest is stored.
 */
export const digestedKeys = (store: IdempotencyStore): IdempotencyStore => ({
  begin: (key, fingerprint) => store.begin(key, digestOf(fingerprint)),
  complete: (key, result) => store.complete(key, result),
  discard: (key) => store.discard(key),
});
