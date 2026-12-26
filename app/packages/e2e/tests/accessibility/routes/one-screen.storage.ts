import { expect, type BrowserContext } from "@playwright/test";
import { test } from "../../../support/display/one-screen/sign-in";
import { applyStorage } from "../../../support/display/one-screen/fit.expect";
import type { Screen } from "../../../support/display/one-screen/register";

// Self-test of the storage a register entry presets before its page loads (US-QS-27, #2710): pure, no browser. Registered from
// one-screen.register.ts, which runs from one-screen-self-test.spec.ts.

const entry = (over: Partial<Screen> & Pick<Screen, "id">): Screen => ({
  account: "test2",
  path: "/today",
  kind: "overview",
  state: "due-hints",
  tab: "today",
  parent: null,
  ...over,
});

/** A context that records the init scripts that a screen asks for: the script and its argument. */
function recordingContext() {
  const scripts: { script: (entries: [string, string][]) => void; entries: [string, string][] }[] =
    [];
  const context = {
    addInitScript: async (
      script: (entries: [string, string][]) => void,
      entries: [string, string][],
    ) => {
      scripts.push({ script, entries });
    },
  } as unknown as BrowserContext;
  return { context, scripts };
}

export function storageTests(): void {
  test("US-QS-27 a screen with storage presets it with one init script; a screen without registers none", async () => {
    const withStorage = recordingContext();
    await applyStorage(withStorage.context, entry({ id: "s", storage: { a: "1", b: "[]" } }));
    expect(withStorage.scripts.map((s) => s.entries)).toEqual([
      [
        ["a", "1"],
        ["b", "[]"],
      ],
    ]);
    const without = recordingContext();
    await applyStorage(without.context, entry({ id: "n" }));
    expect(without.scripts).toEqual([]);
  });

  test("US-QS-27 the init script sets each key on every load and replaces what the session holds (the sign-in has recorded every line as seen)", async () => {
    const { context, scripts } = recordingContext();
    await applyStorage(context, entry({ id: "s", storage: { seen: "[]" } }));
    const store = new Map<string, string>([["seen", '["x"]']]);
    const fake = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
      },
    };
    withWindow(fake, () => scripts[0]?.script(scripts[0].entries));
    expect(store.get("seen")).toBe("[]");
    store.set("seen", '["y"]');
    withWindow(fake, () => scripts[0]?.script(scripts[0].entries));
    expect(store.get("seen")).toBe("[]");
  });
}

/** Runs `run` with `window` set to `fake` (the init script reads window.localStorage in the browser). */
function withWindow(fake: object, run: () => void): void {
  const holder = globalThis as unknown as { window?: object };
  const before = holder.window;
  holder.window = fake;
  try {
    run();
  } finally {
    if (before === undefined) delete holder.window;
    else holder.window = before;
  }
}
