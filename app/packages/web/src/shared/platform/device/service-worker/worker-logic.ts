// US-QS-27 · The installed app takes a new version on its next start (issue 1688). The worker's logic as plain functions: the
// list of the build's files, the names of the stored copies, the routing of one request and the wiring of its three events.
// The entry `sw.ts` calls `installWorker` with the real scope and caches; the tests call it with fakes, so no browser runs.
// The module reads no global when it loads, so it is safe to import from the build and from the tests.

/** Name prefix of the stored copies of one build's files. The worker deletes every copy with it that is not its own. */
export const CACHE_PREFIX = "pflanzendex-assets-";

/** The folder of the hashed files of a build, as a path of the origin. The worker answers only requests under it. */
export const ASSET_PATH = "/assets/";

/**
 * The key of the app shell in the stored copy of a version: the build's `index.html`. When the network fails for a
 * navigation, the worker answers it with this copy, so the app opens without network (US-QS-30, #1687).
 */
export const SHELL_KEY = "/index.html";

/** The request for the app shell at install: the root, which serves `index.html`. The install never takes it from the HTTP cache. */
export const SHELL_REQUEST = "/";

/**
 * The placeholder of the build's manifest in the worker script. The Vite plugin in vite.config.ts (`SERVICE_WORKER_TOKEN`,
 * the same value, compared by a test) replaces it with the JSON of the manifest inside the string literal, so the worker
 * names its files without a request.
 */
export const MANIFEST_TOKEN = "__PDX_SW_MANIFEST__";

/** The files of one build: the version names the stored copy, the paths are the hashed files under `ASSET_PATH`. */
export type WorkerManifest = { version: string; assets: readonly string[] };

const isManifest = (value: unknown): value is WorkerManifest => {
  if (typeof value !== "object" || value === null) return false;
  const { version, assets } = value as { version?: unknown; assets?: unknown };
  return (
    typeof version === "string" &&
    version !== "" &&
    Array.isArray(assets) &&
    assets.every((asset) => typeof asset === "string" && asset.startsWith(ASSET_PATH))
  );
};

/** The manifest from its JSON text. A malformed text throws, so a broken build fails at its first start, not silently. */
export function parseManifest(text: string): WorkerManifest {
  const value: unknown = JSON.parse(text);
  if (!isManifest(value)) throw new Error("service worker: the manifest is malformed");
  return value;
}

/** The name of the stored copy of one version. */
export const cacheNameOf = (version: string): string => `${CACHE_PREFIX}${version}`;

/** The stored copies of older versions: every copy of the app that is not the current one. Other names are not touched. */
export function staleCacheNames(names: readonly string[], current: string): string[] {
  return names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== current);
}

/**
 * Whether the worker answers a request from its stored copy: a GET of a file under `ASSET_PATH` on its own origin.
 * Navigations are answered by `answersNavigation` (US-QS-30). Everything else (the API, `/sw.js`, other origins, any method
 * but GET) goes to the network untouched (US-QS-27, #1687).
 */
export function answersFromStore(
  request: Pick<Request, "method" | "url">,
  origin: string,
): boolean {
  if (request.method !== "GET") return false;
  const url = new URL(request.url);
  return url.origin === origin && url.pathname.startsWith(ASSET_PATH);
}

/**
 * Whether the worker answers a navigation of the app (a page load, a reload or a followed link) itself: a GET of a page on
 * its own origin that is neither the API nor the worker's script (US-QS-30, #1687). The network answers first; only a failed
 * request falls back to the shell.
 */
export function answersNavigation(
  request: Pick<Request, "method" | "url" | "mode">,
  origin: string,
): boolean {
  if (request.method !== "GET" || request.mode !== "navigate") return false;
  const url = new URL(request.url);
  return url.origin === origin && !url.pathname.startsWith("/api/") && url.pathname !== "/sw.js";
}

/**
 * The worker's answer to a navigation: the network's, or the shell of the version when the network fails. Without a stored
 * shell the answer is a network error at once, so no page waits for it.
 */
function answerNavigation(request: Request, cacheName: string, store: Store): Promise<Response> {
  return fetch(request).catch(async () => {
    const cache = await store.open(cacheName);
    return (await cache.match(SHELL_KEY)) ?? Response.error();
  });
}

/**
 * Stores the app shell in the copy of the version (US-QS-30): the root's answer, fetched from the network and never from the
 * HTTP cache. A root that does not answer OK fails the install, as a file that cannot be stored does.
 */
async function storeShell(cache: Cache): Promise<void> {
  const shell = await fetch(SHELL_REQUEST, { cache: "reload" });
  if (!shell.ok) {
    throw new Error(`service worker: the app shell could not be fetched (HTTP ${shell.status})`);
  }
  // A copy without the redirect flag: the browser refuses a redirected response as the answer to a navigation (US-QS-30).
  const copy = new Response(await shell.blob(), {
    status: shell.status,
    statusText: shell.statusText,
    headers: shell.headers,
  });
  await cache.put(SHELL_KEY, copy);
}

/** The part of the cache storage the worker uses. */
export type Store = Pick<CacheStorage, "open" | "keys" | "delete">;

/** The events the worker listens to, as far as it uses them. */
export type WorkerEvents = {
  install: { waitUntil(task: Promise<unknown>): void };
  activate: { waitUntil(task: Promise<unknown>): void };
  fetch: { request: Request; respondWith(response: Promise<Response>): void };
};

/** The worker's global scope as far as the worker uses it. */
export type WorkerScope = {
  location: { origin: string };
  clients: { claim(): Promise<void> };
  addEventListener<K extends keyof WorkerEvents>(
    type: K,
    listener: (event: WorkerEvents[K]) => void,
  ): void;
};

/**
 * Listens to the three events of the worker (US-QS-27). The install stores every file of the build, all or nothing: one file
 * that cannot be stored fails the install, so the running version keeps running and the install is tried again at the next
 * start (P-10). The install stores the app shell in the same copy (US-QS-30): a root that cannot be fetched fails it too.
 * The worker never calls `skipWaiting`, and an update never claims open windows: a new version waits until no
 * window runs the old one, so it takes over on the next start. Only a first install (no earlier copy) claims the open windows
 * when it activates. The activation deletes the stored copies of older versions, and with them their shells. A request under
 * `ASSET_PATH` is answered from the copy of this version, and from the network when the copy lacks the file. A navigation is
 * answered by the network, and from the stored shell when the network fails.
 */
export function installWorker(scope: WorkerScope, manifest: WorkerManifest, store: Store): void {
  const current = cacheNameOf(manifest.version);
  scope.addEventListener("install", (event) => {
    event.waitUntil(
      store.open(current).then(async (cache) => {
        await cache.addAll([...manifest.assets]);
        await storeShell(cache);
      }),
    );
  });
  scope.addEventListener("activate", (event) => {
    event.waitUntil(
      store.keys().then(async (names) => {
        const stale = staleCacheNames(names, current);
        await Promise.all(stale.map((name) => store.delete(name)));
        // A first install (no earlier copy of the app, so no version switch) claims the open windows, so the first session's
        // lazy views are served by the worker too. An update never claims them (US-QS-27).
        if (stale.length === 0) await scope.clients.claim();
      }),
    );
  });
  scope.addEventListener("fetch", (event) => {
    if (answersNavigation(event.request, scope.location.origin)) {
      event.respondWith(answerNavigation(event.request, current, store));
      return;
    }
    if (!answersFromStore(event.request, scope.location.origin)) return;
    // `ignoreVary`: the server sends `Vary: Origin`, and the copy was stored by a request without an Origin header, so a
    // module request (which carries one) would miss it. The file behind a hashed name never differs by Vary (US-QS-30).
    event.respondWith(
      store
        .open(current)
        .then((cache) => cache.match(event.request, { ignoreVary: true }))
        .then((stored) => stored ?? fetch(event.request)),
    );
  });
}
