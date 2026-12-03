import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ASSET_PATH,
  CACHE_PREFIX,
  answersFromStore,
  answersNavigation,
  cacheNameOf,
  installWorker,
  MANIFEST_TOKEN,
  parseManifest,
  SHELL_KEY,
  SHELL_REQUEST,
  staleCacheNames,
  type Store,
  type WorkerEvents,
  type WorkerScope,
} from "./worker-logic";

const ORIGIN = "https://app.example";
const MANIFEST = { version: "v1abc", assets: ["/assets/app-1.js", "/assets/app.css"] };
const CURRENT = cacheNameOf(MANIFEST.version);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Listener = (event: never) => void;

/** A fake worker scope: the listeners it was given, and spies for what the worker must never call (US-QS-27). */
function fakeScope() {
  const listeners = new Map<string, Listener>();
  const skipWaiting = vi.fn();
  const claim = vi.fn();
  const scope = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    skipWaiting,
    clients: { claim },
  };
  const fire = (type: keyof WorkerEvents, event: object) =>
    (listeners.get(type) as ((event: object) => void) | undefined)?.(event);
  return { scope: scope as unknown as WorkerScope, fire, skipWaiting, claim };
}

/** Event of install or activate: records the task it was asked to wait for. */
function waitingEvent() {
  const tasks: Promise<unknown>[] = [];
  return { event: { waitUntil: (task: Promise<unknown>) => tasks.push(task) }, tasks };
}

/** Event of fetch: records what the worker answers with. */
function fetchEvent(url: string, request: Request = new Request(url)) {
  const answers: Promise<Response>[] = [];
  return {
    event: { request, respondWith: (answer: Promise<Response>) => answers.push(answer) },
    answers,
  };
}

/**
 * A navigation (a page load, a reload or a followed link) as the browser passes it to the worker. Its mode is "navigate",
 * which the `Request` constructor refuses, so the test builds the object the worker reads (US-QS-30).
 */
function navigationRequest(url: string, method = "GET"): Request {
  return { url, method, mode: "navigate" } as unknown as Request;
}

/** The network answers the root with a status (the install fetches the app shell from it, US-QS-30). */
function stubRoot(status = 200) {
  const fetchSpy = vi.fn(async () => new Response("<!doctype html>", { status }));
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

/** The part of the cache storage the worker uses, with the stored names and the copies of the versions. */
function fakeStore(initial: string[] = [], failInstall = false) {
  const present = new Set(initial);
  const copies = new Map<
    string,
    {
      addAll: ReturnType<typeof vi.fn>;
      match: ReturnType<typeof vi.fn>;
      put: ReturnType<typeof vi.fn>;
    }
  >();
  const store = {
    open: vi.fn(async (name: string) => {
      present.add(name);
      let copy = copies.get(name);
      if (!copy) {
        copy = {
          addAll: vi.fn(async () => {
            if (failInstall) throw new Error("a file could not be stored");
          }),
          match: vi.fn(async () => undefined),
          put: vi.fn(async () => undefined),
        };
        copies.set(name, copy);
      }
      return copy as unknown as Cache;
    }),
    keys: vi.fn(async () => [...present]),
    delete: vi.fn(async (name: string) => present.delete(name)),
  };
  return { store: store as unknown as Store, present, copies };
}

describe("US-QS-27 the manifest of the build", () => {
  it("US-QS-27 reads the list of the build's files as it was written", () => {
    expect(parseManifest(JSON.stringify(MANIFEST))).toEqual(MANIFEST);
  });

  it("US-QS-27 refuses a malformed manifest, so a broken build fails at its first start", () => {
    expect(() => parseManifest("nicht json")).toThrow();
    expect(() => parseManifest(JSON.stringify({ version: "", assets: [] }))).toThrow(/malformed/);
    expect(() => parseManifest(JSON.stringify({ version: "v1", assets: ["/index.html"] }))).toThrow(
      /malformed/,
    );
  });
});

describe("US-QS-27 the stored copies of the versions", () => {
  it("US-QS-27 names the copy of a version with the app's prefix and the version", () => {
    expect(CURRENT).toBe(`${CACHE_PREFIX}v1abc`);
    expect(ASSET_PATH).toBe("/assets/");
  });

  it("US-QS-27 deletes only the older copies of the app and keeps the current one and other caches", () => {
    const names = [`${CACHE_PREFIX}old`, CURRENT, "some-other-cache"];
    expect(staleCacheNames(names, CURRENT)).toEqual([`${CACHE_PREFIX}old`]);
  });
});

describe("US-QS-27 which requests the worker answers from its copy", () => {
  it("US-QS-27 answers a GET of a file under /assets/ of its own origin", () => {
    expect(answersFromStore(new Request(`${ORIGIN}/assets/app-1.js`), ORIGIN)).toBe(true);
  });

  it("US-QS-27 leaves navigations, index.html, the API, /sw.js, other origins and other methods to the network", () => {
    const untouched = [
      `${ORIGIN}/`,
      `${ORIGIN}/index.html`,
      `${ORIGIN}/account/news`,
      `${ORIGIN}/api/specimens`,
      `${ORIGIN}/sw.js`,
      `${ORIGIN}/assetsfoo`,
      "https://other.example/assets/app-1.js",
    ];
    for (const url of untouched) expect(answersFromStore(new Request(url), ORIGIN)).toBe(false);
    expect(
      answersFromStore(new Request(`${ORIGIN}/assets/app-1.js`, { method: "POST" }), ORIGIN),
    ).toBe(false);
  });
});

describe("US-QS-27 the worker's events", () => {
  it("US-QS-27 the install stores every file of the build in the copy of its version and claims nothing", async () => {
    stubRoot();
    const { scope, fire, skipWaiting, claim } = fakeScope();
    const { store, copies } = fakeStore();
    installWorker(scope, MANIFEST, store);
    const { event, tasks } = waitingEvent();
    fire("install", event);
    await Promise.all(tasks);
    expect(copies.get(CURRENT)?.addAll).toHaveBeenCalledWith(MANIFEST.assets);
    expect(skipWaiting).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
  });

  it("US-QS-27 a failed install fails as a whole: the install is not finished, so the running version keeps running", async () => {
    const { scope, fire, skipWaiting } = fakeScope();
    const { store } = fakeStore([], true);
    installWorker(scope, MANIFEST, store);
    const { event, tasks } = waitingEvent();
    fire("install", event);
    await expect(Promise.all(tasks)).rejects.toThrow(/could not be stored/);
    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it("US-QS-27 an update deletes the copies of older versions and never claims open windows or skips waiting", async () => {
    const { scope, fire, skipWaiting, claim } = fakeScope();
    const { store, present } = fakeStore([`${CACHE_PREFIX}old`, CURRENT, "some-other-cache"]);
    installWorker(scope, MANIFEST, store);
    const { event, tasks } = waitingEvent();
    fire("activate", event);
    await Promise.all(tasks);
    expect([...present].sort()).toEqual([CURRENT, "some-other-cache"].sort());
    expect(skipWaiting).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
  });

  it("US-QS-27 a first install (no earlier copy of the app) claims the open windows when it activates", async () => {
    const { scope, fire, skipWaiting, claim } = fakeScope();
    const { store } = fakeStore([CURRENT, "some-other-cache"]);
    installWorker(scope, MANIFEST, store);
    const { event, tasks } = waitingEvent();
    fire("activate", event);
    await Promise.all(tasks);
    expect(claim).toHaveBeenCalledTimes(1);
    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it("US-QS-27 a first install with empty storage claims as well, while an update with an older copy does not", async () => {
    const first = fakeScope();
    installWorker(first.scope, MANIFEST, fakeStore([]).store);
    const firstEvent = waitingEvent();
    first.fire("activate", firstEvent.event);
    await Promise.all(firstEvent.tasks);
    expect(first.claim).toHaveBeenCalledTimes(1);

    const update = fakeScope();
    installWorker(update.scope, MANIFEST, fakeStore([`${CACHE_PREFIX}old`]).store);
    const updateEvent = waitingEvent();
    update.fire("activate", updateEvent.event);
    await Promise.all(updateEvent.tasks);
    expect(update.claim).not.toHaveBeenCalled();
  });

  it("US-QS-27 an asset is answered from the copy of this version when the copy has it", async () => {
    const { scope, fire } = fakeScope();
    const { store, copies } = fakeStore();
    installWorker(scope, MANIFEST, store);
    const stored = new Response("gespeichert");
    copies.set(CURRENT, {
      addAll: vi.fn(),
      put: vi.fn(),
      match: vi.fn(async () => stored),
    });
    const { event, answers } = fetchEvent(`${ORIGIN}/assets/app-1.js`);
    fire("fetch", event);
    expect(answers).toHaveLength(1);
    expect(await (await answers[0])?.text()).toBe("gespeichert");
  });

  it("US-QS-27 an asset that the copy lacks is fetched from the network", async () => {
    const fetchSpy = vi.fn(async () => new Response("aus dem Netz"));
    vi.stubGlobal("fetch", fetchSpy);
    const { scope, fire } = fakeScope();
    const { store } = fakeStore();
    installWorker(scope, MANIFEST, store);
    const { event, answers } = fetchEvent(`${ORIGIN}/assets/app-2.js`);
    fire("fetch", event);
    expect(await (await answers[0])?.text()).toBe("aus dem Netz");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("US-QS-27 a request that is no navigation (a plain request for a page, the API, the worker) is not answered by the worker", () => {
    const { scope, fire } = fakeScope();
    const { store } = fakeStore();
    installWorker(scope, MANIFEST, store);
    for (const url of [`${ORIGIN}/account/news`, `${ORIGIN}/api/specimens`, `${ORIGIN}/sw.js`]) {
      const { event, answers } = fetchEvent(url);
      fire("fetch", event);
      expect(answers).toHaveLength(0);
    }
  });
});

describe("US-QS-30 which navigations the worker answers", () => {
  it("US-QS-30 answers a GET navigation of its own origin, but not the API, the worker's script, other origins or other methods", () => {
    expect(answersNavigation(navigationRequest(`${ORIGIN}/collection`), ORIGIN)).toBe(true);
    expect(answersNavigation(navigationRequest(`${ORIGIN}/`), ORIGIN)).toBe(true);
    for (const url of [`${ORIGIN}/api/specimens`, `${ORIGIN}/sw.js`, "https://other.example/"])
      expect(answersNavigation(navigationRequest(url), ORIGIN)).toBe(false);
    expect(answersNavigation(navigationRequest(`${ORIGIN}/`, "POST"), ORIGIN)).toBe(false);
    expect(answersNavigation(new Request(`${ORIGIN}/collection`), ORIGIN)).toBe(false);
  });
});

describe("US-QS-30 the app shell", () => {
  it("US-QS-30 the install stores the app shell under its key in the copy of the version, fetched from the root", async () => {
    const fetchSpy = stubRoot();
    const { scope, fire } = fakeScope();
    const { store, copies } = fakeStore();
    installWorker(scope, MANIFEST, store);
    const { event, tasks } = waitingEvent();
    fire("install", event);
    await Promise.all(tasks);
    expect(fetchSpy).toHaveBeenCalledWith(SHELL_REQUEST, { cache: "reload" });
    expect(copies.get(CURRENT)?.put).toHaveBeenCalledWith(SHELL_KEY, expect.any(Response));
  });

  it("US-QS-30 the stored shell is a copy without the redirect flag, because a navigation cannot be answered with a redirected response", async () => {
    const redirected = {
      ok: true,
      status: 200,
      statusText: "OK",
      headers: new Headers({ "content-type": "text/html" }),
      redirected: true,
      blob: async () => new Blob(["<!doctype html>Schale"]),
    } as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => redirected),
    );
    const { scope, fire } = fakeScope();
    const { store, copies } = fakeStore();
    installWorker(scope, MANIFEST, store);
    const { event, tasks } = waitingEvent();
    fire("install", event);
    await Promise.all(tasks);
    const stored = copies.get(CURRENT)?.put.mock.calls[0]?.[1] as Response;
    expect(stored.redirected).toBe(false);
    expect(stored.status).toBe(200);
    expect(await stored.text()).toBe("<!doctype html>Schale");
  });

  it("US-QS-30 the install fails when the root does not answer OK, so the running version keeps running", async () => {
    stubRoot(500);
    const { scope, fire, skipWaiting } = fakeScope();
    const { store, copies } = fakeStore();
    installWorker(scope, MANIFEST, store);
    const { event, tasks } = waitingEvent();
    fire("install", event);
    await expect(Promise.all(tasks)).rejects.toThrow(/app shell/);
    expect(copies.get(CURRENT)?.put).not.toHaveBeenCalled();
    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it("US-QS-30 the install fails when the root cannot be fetched at all", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const { scope, fire } = fakeScope();
    installWorker(scope, MANIFEST, fakeStore().store);
    const { event, tasks } = waitingEvent();
    fire("install", event);
    await expect(Promise.all(tasks)).rejects.toThrow(/Failed to fetch/);
  });

  it("US-QS-30 a navigation the network answers is answered by the network, unchanged, and the store is not read", async () => {
    const fetchSpy = vi.fn(async () => new Response("aus dem Netz"));
    vi.stubGlobal("fetch", fetchSpy);
    const { scope, fire } = fakeScope();
    const { store } = fakeStore();
    installWorker(scope, MANIFEST, store);
    const request = navigationRequest(`${ORIGIN}/collection`);
    const { event, answers } = fetchEvent(`${ORIGIN}/collection`, request);
    fire("fetch", event);
    expect(await (await answers[0])?.text()).toBe("aus dem Netz");
    expect(fetchSpy).toHaveBeenCalledWith(request);
    expect(store.open).not.toHaveBeenCalled();
  });

  it("US-QS-30 an asset is looked up without its Vary header: the server's Vary: Origin must not miss the copy of a module request", async () => {
    const { scope, fire } = fakeScope();
    const { store, copies } = fakeStore();
    installWorker(scope, MANIFEST, store);
    const match = vi.fn(async () => new Response("gespeichert"));
    copies.set(CURRENT, { addAll: vi.fn(), put: vi.fn(), match });
    const { event, answers } = fetchEvent(`${ORIGIN}/assets/app-1.js`);
    fire("fetch", event);
    expect(await (await answers[0])?.text()).toBe("gespeichert");
    expect(match).toHaveBeenCalledWith(event.request, { ignoreVary: true });
  });

  it("US-QS-30 a navigation the network fails for is answered with the app shell stored for the version", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const { scope, fire } = fakeScope();
    const { store, copies } = fakeStore();
    installWorker(scope, MANIFEST, store);
    copies.set(CURRENT, {
      addAll: vi.fn(),
      put: vi.fn(),
      match: vi.fn(async (key: string) => (key === SHELL_KEY ? new Response("Schale") : undefined)),
    });
    const { event, answers } = fetchEvent(
      `${ORIGIN}/collection`,
      navigationRequest(`${ORIGIN}/collection`),
    );
    fire("fetch", event);
    expect(await (await answers[0])?.text()).toBe("Schale");
    expect(store.open).toHaveBeenCalledWith(CURRENT);
    expect(copies.get(CURRENT)?.match).toHaveBeenCalledWith(SHELL_KEY);
  });

  it("US-QS-30 a navigation the network fails for, with no stored shell, ends in a network error at once and does not wait", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const { scope, fire } = fakeScope();
    installWorker(scope, MANIFEST, fakeStore().store);
    const { event, answers } = fetchEvent(
      `${ORIGIN}/collection`,
      navigationRequest(`${ORIGIN}/collection`),
    );
    fire("fetch", event);
    expect((await answers[0])?.type).toBe("error");
  });

  it("US-QS-30 the API, the worker's script, other origins and other methods are not answered by the worker, also as navigations", () => {
    const { scope, fire } = fakeScope();
    installWorker(scope, MANIFEST, fakeStore().store);
    const untouched: [url: string, method: string][] = [
      [`${ORIGIN}/api/specimens`, "GET"],
      [`${ORIGIN}/sw.js`, "GET"],
      ["https://other.example/", "GET"],
      [`${ORIGIN}/`, "POST"],
    ];
    for (const [url, method] of untouched) {
      const { event, answers } = fetchEvent(url, navigationRequest(url, method));
      fire("fetch", event);
      expect(answers, `${method} ${url}`).toHaveLength(0);
    }
  });
});

describe("US-QS-27 the manifest token of the worker script", () => {
  it("US-QS-27 the placeholder is the token the build replaces", () => {
    expect(MANIFEST_TOKEN).toBe("__PDX_SW_MANIFEST__");
  });
});
