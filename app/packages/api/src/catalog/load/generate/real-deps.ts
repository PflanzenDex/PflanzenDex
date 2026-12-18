// The real deps of a generator run (TE-12, #2967): the network with its pauses and retries, the disk cache, the clock and the
// output files. cli.ts uses them when it is started; the tests pass fixtures instead, so no test reaches the network.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { GenerateDeps } from "./cli.ts";
import { diskCache } from "./source/cache.ts";
import { createFeedClient } from "./source/client.ts";

/** The real deps of a run: the network with its pauses and retries, the disk cache, the clock and the output files. */
export function realDeps(argv: readonly string[]): GenerateDeps {
  return {
    argv,
    env: process.env,
    client: (cacheDir) =>
      createFeedClient({
        fetch: async (url, init) => {
          const response = await fetch(url, init);
          return {
            status: response.status,
            text: () => response.text(),
            retryAfter: response.headers.get("retry-after"),
          };
        },
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        now: () => new Date(),
        cache: diskCache(cacheDir),
      }),
    write: async (file, text) => {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the output folder of this run, named by --out
      await mkdir(dirname(file), { recursive: true });
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the output folder of this run, named by --out
      await writeFile(file, text, "utf8");
    },
    out: (line) => console.log(line),
    now: () => new Date(),
  };
}
