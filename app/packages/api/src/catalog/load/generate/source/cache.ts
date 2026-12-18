// The disk cache of the generator: one JSON file per answer under the cache folder the operator names (TE-12).
// The folder is never inside the repository; a cache hit is a request that is not sent again.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CacheStore } from "./client.ts";

const NOT_FOUND = "ENOENT";

// The folder is the one the operator names with --cache; the file name is a hash of the URL, never input text.
export function diskCache(dir: string): CacheStore {
  const fileOf = (key: string) => join(dir, `${key}.json`);
  return {
    async get(key) {
      try {
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- the cache folder of this run, a hash name
        return await readFile(fileOf(key), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === NOT_FOUND) return undefined;
        throw error;
      }
    },
    async set(key, value) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the cache folder of this run
      await mkdir(dir, { recursive: true });
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the cache folder of this run, a hash name
      await writeFile(fileOf(key), value, "utf8");
    },
  };
}
