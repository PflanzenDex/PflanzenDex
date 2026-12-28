import type { SourceClient } from "@pflanzendex/core";
import { createMemorySourceCache } from "./cache";
import { createSourceClient } from "./client";

/**
 * The source client of an API process (TE-09): the server and the command-line jobs are throttled, cached and named alike.
 * The user agent is also the one of the image downloads.
 */
export function appSourceClient(env: NodeJS.ProcessEnv): {
  readonly userAgent: string;
  readonly sources: SourceClient;
} {
  const userAgent = `PflanzenDex/${env["APP_VERSION"] ?? "dev"} (https://github.com/PflanzenDex/PflanzenDex)`;
  const sources = createSourceClient({
    fetch,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: Date.now,
    cache: createMemorySourceCache(),
    userAgent,
  });
  return { userAgent, sources };
}
