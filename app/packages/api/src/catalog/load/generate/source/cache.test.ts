// US-POK-02: the disk cache keeps each answer as one file under the cache folder, and a stored answer reads back, so the
// same request is not sent twice. A read error that is not a missing file stops the run (P-10); it is never read as "no answer".
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { diskCache } from "./cache.ts";

let root = "";

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "catalog-cache-test-"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("diskCache (US-POK-02)", () => {
  it("keeps a stored answer in its folder and reads it back", async () => {
    const cache = diskCache(join(root, "answers"));
    expect(await cache.get("wikidata-abc")).toBeUndefined();
    await cache.set("wikidata-abc", '{"ok":true}');
    expect(await cache.get("wikidata-abc")).toBe('{"ok":true}');
  });

  it("stops at a read error that is not a missing file (P-10)", async () => {
    const cache = diskCache(join(root, "broken"));
    // A folder where the answer file should be makes the read fail with an error other than "not found".
    await mkdir(join(root, "broken", "gbif-x.json"), { recursive: true });
    await expect(cache.get("gbif-x")).rejects.toThrow();
  });
});
