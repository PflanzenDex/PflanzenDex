// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { UNLOCK_FUNCTIONS } from "@pflanzendex/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { navItems, PATHS } from "../../../../shared/patterns/navigation/navigation/navigation";
import { FeaturesProvider, createWrite } from "../../../../shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { UnlocksProvider } from "../../unlock/model/unlocks/unlocks";
import { FUNCTION_EMPTY, FUNCTION_NAMES, functionAddress } from "../../unlock/model/unlock-texts";
import FunctionOverview from "./function-overview";
import { FUNCTION_PURPOSES } from "./function-purposes/function-purposes";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "./function-overview.de.json";
import { FunctionOverviewSkeleton } from "./function-overview.skeleton";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

// A phone (US-QS-32): the functions are one scrolling list and each function opens as its page (US-QS-17).
beforeAll(() => setViewportWidth(390));

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

type State = "open" | "locked" | "keeper_off";
const entry = (id: string, state: State, extra: Record<string, unknown> = {}) => ({
  id,
  state,
  announced: true,
  reasons: state === "locked" ? [{ kind: "specimens", needed: 5, have: 2 }] : [],
  ways: state === "locked" ? [{ kind: "add_specimens", missing: 3 }] : [],
  mayUnlockNow: state === "locked",
  ...extra,
});

/** A function the keeper switched off (US-ONB-09): its switch names the keeper switch, it is never announced. */
const keeperOff = (id: string, keeperSwitch: string) =>
  entry(id, "keeper_off", {
    announced: false,
    mayUnlockNow: false,
    reasons: [],
    ways: [],
    keeperSwitch,
  });

/** What the API sends for style `many` (everything open) or `few` (a few locked); switched-off ones are missing. */
const allIds = UNLOCK_FUNCTIONS.map((f) => f.id as string);
/** The name of a function as the keeper reads it (the id itself would fail the label tests below, so no fallback hides a gap). */
const nameOf = (id: string): string =>
  FUNCTION_NAMES[id as keyof typeof FUNCTION_NAMES] ?? `?${id}`;
const many = allIds.map((id) => entry(id, "open"));
const LOCKED_IN_FEW = ["friends", "swapping"];
const few = allIds.map((id) => entry(id, LOCKED_IN_FEW.includes(id) ? "locked" : "open"));

function show(functions: unknown[], status = 200, beside?: React.ReactNode, refusal?: string) {
  const posts: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (init?.method === "POST") {
        posts.push(u.pathname);
        return refusal ? json(409, { error: { code: refusal } }) : json(200, {});
      }
      return status === 200 ? json(200, { functions }) : json(status, { error: { code: "x.y" } });
    }),
  );
  render(
    <MemoryRouter initialEntries={["/account/functions"]}>
      <UnlocksProvider api="http://api.test" token={async () => "tok"}>
        <FunctionOverview api="http://api.test" token={async () => "tok"} />
        {beside}
      </UnlocksProvider>
    </MemoryRouter>,
  );
  return posts;
}

/** The rows of the list, in order: name and state word. On a phone the list holds every function (US-QS-32). */
async function rows(): Promise<{ name: string; state: string }[]> {
  const list = await screen.findByRole("grid", { name: "Funktionen" });
  return within(list)
    .getAllByRole("link")
    .map((b) => ({
      name: b.querySelector(".font-semibold")?.textContent ?? "",
      state: b.querySelector(".text-muted-foreground")?.textContent ?? "",
    }));
}

/** Opens the page of one function (the row is chosen by its name) and returns what the page holds. */
async function openFunction(name: string): Promise<HTMLElement> {
  const list = await screen.findByRole("grid", { name: "Funktionen" });
  const row = within(list)
    .queryAllByRole("link")
    .find((b) => b.querySelector(".font-semibold")?.textContent === name);
  if (!row) throw new Error(`no row ${name}`);
  await userEvent.click(row);
  const id = allIds.find((i) => nameOf(i) === name) ?? "";
  const purpose = String(FUNCTION_PURPOSES[id as keyof typeof FUNCTION_PURPOSES]);
  return (await screen.findByText(purpose)).parentElement as HTMLElement;
}

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});

/** The overview with switched-off functions; the reads of the areas answer from `reads` by path (US-ONB-09). */
function showKept(functions: unknown[], reads: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      return path in reads ? json(200, reads[path]) : json(200, { functions });
    }),
  );
  render(
    <MemoryRouter initialEntries={["/account/functions"]}>
      <UnlocksProvider api="http://api.test" token={async () => "tok"}>
        <FunctionOverview api="http://api.test" token={async () => "tok"} />
      </UnlocksProvider>
    </MemoryRouter>,
  );
}

const off = (id: string, keeperSwitch: string) => keeperOff(id, keeperSwitch);
const withOff = (...offs: ReturnType<typeof keeperOff>[]) =>
  many.map((e) => offs.find((o) => o.id === e.id) ?? e);
const WISHES = {
  "/wishes/candidates": { candidates: [{}, {}], zones: [], hint: { text: "", nextAction: null } },
  "/wishes/bought": { bought: [{}], hint: { text: "", nextAction: "" } },
  "/wishes/discarded": { discarded: [], hint: { text: "", nextAction: "" } },
};

describe("US-ONB-09 a switched-off function names the data that stays (P-12, P-08, F-0386)", () => {
  it("US-ONB-09 wishlist off: its own line says how many wishes stay, the row keeps Ausgeschaltet", async () => {
    showKept(withOff(off("wishlist", "wishlist")), WISHES);
    expect(await screen.findByText("3 Wünsche bleiben gespeichert.")).toBeTruthy();
    expect((await rows()).find((r) => r.name === "Wunschliste")?.state).toBe("Ausgeschaltet");
  });

  it("US-ONB-09 one device and one friend use the singular", async () => {
    showKept(withOff(off("equipment", "equipment"), off("friends", "friends")), {
      "/equipment": { equipment: [{}] },
      "/friends": { friends: [{}] },
    });
    expect(await screen.findByText("1 Gerät bleibt gespeichert.")).toBeTruthy();
    expect(await screen.findByText("1 Freund bleibt gespeichert.")).toBeTruthy();
  });

  it("US-ONB-09 · P-08 count 0 keeps no count line (no invented number)", async () => {
    showKept(withOff(off("wishlist", "wishlist"), off("equipment", "equipment")), {
      "/wishes/candidates": { candidates: [], zones: [], hint: { text: "", nextAction: null } },
      "/wishes/bought": { bought: [], hint: { text: "", nextAction: "" } },
      "/wishes/discarded": { discarded: [], hint: { text: "", nextAction: "" } },
      "/equipment": { equipment: [{}, {}] },
    });
    expect(await screen.findByText("2 Geräte bleiben gespeichert.")).toBeTruthy();
    expect(
      screen.queryByText(/Wünsche? bleibt? gespeichert|Wünsche bleiben gespeichert/),
    ).toBeNull();
  });

  it("US-ONB-09 discover off and the achievement views off say what stays; switched on, no line shows", async () => {
    showKept(
      withOff(
        off("discover", "discover"),
        off("care_rhythm", "achievement_views"),
        off("anniversaries", "achievement_views"),
      ),
      {},
    );
    expect(await screen.findByText("Wünsche bleiben auf der Wunschliste.")).toBeTruthy();
    expect(
      screen.getAllByText("Aus deinen Daten berechnet. Beim Einschalten ist alles wieder da."),
    ).toHaveLength(2);
    cleanup();
    showKept(many, {});
    await rows();
    expect(screen.queryByText(/bleiben gespeichert|Wunschliste\./)).toBeNull();
  });
});

describe("US-QS-17 the version in Was die App kann", () => {
  it("US-QS-17 · P-08 shows the app version, and unbekannt when it is not known", async () => {
    vi.stubEnv("VITE_APP_VERSION", "1.2.3");
    show(few);
    expect(await screen.findByText("Version 1.2.3")).toBeTruthy();
    cleanup();
    vi.stubEnv("VITE_APP_VERSION", "");
    show(few);
    expect(await screen.findByText("Version unbekannt")).toBeTruthy();
    vi.unstubAllEnvs();
  });
});

describe("US-QS-15 issue 2691 · the overview keeps its boxes whole at 200 % text", () => {
  it("US-QS-32 the list flows in the overview: no size containment, and the version line stays below the list", async () => {
    show(many);
    const list = await screen.findByRole("grid", { name: "Funktionen" });
    // The page scrolls as one view (SG-LIST-02): the rows count towards the height of the overview, and the version line follows them.
    expect(list.className).not.toContain("[contain:size]");
    const version = screen.getByText("Version unbekannt");
    const overview = version.previousElementSibling;
    expect(overview?.contains(list)).toBe(true);
    // A `min-h-0` here would let the box collapse to the free height and its list lie over the version line at 200 % text.
    expect(overview?.className.split(" ")).not.toContain("min-h-0");
    expect(version.parentElement?.className.split(" ")).not.toContain("min-h-0");
  });
});

describe("US-ONB-06 function overview", () => {
  it("US-QS-32 · US-QS-15 SG-SHAPE-03 the functions are the rows of one inset grouped list, no pill of its own", async () => {
    show(few);
    const list = await screen.findByRole("grid", { name: "Funktionen" });
    expect(list.className).toContain("[&>li]:bg-card");
    expect(list.className).toContain("[&>li+li]:before:bg-border");
    for (const row of within(list).getAllByRole("link")) {
      expect(row.className).toContain("rounded-none");
      expect(row.className).not.toContain("border-border");
    }
  });

  it("US-ONB-06 lists every function in registry order with its state; its page has purpose, way and link", async () => {
    show(few);
    const list = await rows();
    expect(list.map((r) => r.name)).toEqual(
      allIds.map((id) => FUNCTION_NAMES[id as keyof typeof FUNCTION_NAMES]),
    );
    expect(list.find((r) => r.name === "Tauschbörse")?.state).toBe("Jetzt freischaltbar");
    expect(list.find((r) => r.name === "Heute")?.state).toBe("Aktiv");
    const page = await openFunction("Tauschbörse");
    expect(within(page).getByText(/Öffnet sich von selbst: lege noch 3 Pflanzen an/)).toBeTruthy();
    expect(within(page).getByText(FUNCTION_PURPOSES["swapping"] ?? "")).toBeTruthy();
    const look = within(page).getByRole("link", { name: "Tauschbörse ansehen" });
    expect(look.textContent).toBe("Tauschbörse ansehen");
    expect(look.getAttribute("href")).toBe("/unlock/swapping");
  });

  it("US-ONB-05 · US-QS-32 every row says what the function does, between its name and its state, all rows alike", async () => {
    show(few);
    const list = await screen.findByRole("grid", { name: "Funktionen" });
    const texts = within(list)
      .getAllByRole("link")
      .map((b) => b.textContent);
    const states = (await rows()).map((r) => r.state);
    expect(texts).toEqual(
      allIds.map((id, i) => {
        const key = id as keyof typeof FUNCTION_NAMES;
        return `${FUNCTION_NAMES[key]} ${FUNCTION_PURPOSES[key]} ${states[i]}`;
      }),
    );
  });

  it("US-QS-32 · F-0298 the link of an open function names the function: Heute öffnen", async () => {
    show(few);
    const page = await openFunction("Heute");
    const open = within(page).getByRole("link", { name: "Heute öffnen" });
    expect(open.textContent).toBe("Heute öffnen");
    expect(within(page).queryByRole("link", { name: "Öffnen" })).toBeNull();
  });

  it.each(allIds)(
    "US-QS-32 · F-0298 the page of %s ends with its action: a button style, labelled with the function, no underlined link",
    async (id) => {
      show(few);
      const name = nameOf(id);
      const page = await openFunction(name);
      const locked = LOCKED_IN_FEW.includes(id);
      const label = locked ? `${name} ansehen` : `${name} öffnen`;
      const action = within(page).getByRole("link", { name: label });
      expect(action.textContent).toBe(label);
      // The last control of the page is this one action (SG-COPY-02): object and verb, never a bare "Öffnen".
      const links = within(page).getAllByRole("link");
      expect(links[links.length - 1]).toBe(action);
      // One of the three button styles (SG-BTN-01): plain, green text; the link look (underline) is not an action look.
      expect(action.className).toContain("text-primary");
      expect(action.className).not.toContain("underline");
    },
  );

  it("US-ONB-06 shows the same list for style many, all aktiv, and says Alles ist offen with the next step", async () => {
    show(many);
    await screen.findByText(/Alles ist offen/);
    const list = await rows();
    expect(list).toHaveLength(allIds.length);
    expect(list.every((r) => r.state === "Aktiv")).toBe(true);
    expect(screen.getByRole("link", { name: "Weiter zu Heute" }).getAttribute("href")).toBe(
      "/today",
    );
  });

  it("US-ONB-06 style few and many list the same functions in the same order", async () => {
    show(few);
    const fewNames = (await rows()).map((r) => r.name);
    cleanup();
    show(many);
    await screen.findByText(/Alles ist offen/);
    expect((await rows()).map((r) => r.name)).toEqual(fewNames);
  });

  it("US-ONB-06 does not list functions the operator switched off or calm mode hides", async () => {
    show(
      many.map((e) =>
        e.id === "friends"
          ? { ...e, state: "switched_off", announced: false }
          : e.id === "year_in_review"
            ? { ...e, announced: false }
            : e,
      ),
    );
    await screen.findByText(/Alles ist offen/);
    const names = (await rows()).map((r) => r.name);
    expect(names).not.toContain("Freunde");
    expect(names).not.toContain("Jahresrückblick");
    expect(names).toContain("Tauschbörse");
  });

  it("US-ONB-06 · US-ACH-08 switching calm mode on removes the achievement functions at once, without a reload", async () => {
    let calm = false;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const path = new URL(String(url)).pathname;
        if (init?.method === "PUT" && path === "/achievements/settings/calm-mode") {
          calm = true;
          return json(200, { calmMode: true });
        }
        return json(200, {
          functions: many.map((e) =>
            calm && ["care_rhythm", "anniversaries", "year_in_review"].includes(e.id)
              ? { ...e, announced: false }
              : e,
          ),
        });
      }),
    );
    render(
      <MemoryRouter initialEntries={["/account/functions"]}>
        <UnlocksProvider api="http://api.test" token={async () => "tok"}>
          <FunctionOverview api="http://api.test" token={async () => "tok"} />
        </UnlocksProvider>
      </MemoryRouter>,
    );
    expect((await rows()).map((r) => r.name)).toContain("Jahresrückblick");
    await createWrite("http://api.test", "tok", { key: "test-key" })(
      "PUT",
      "/achievements/settings/calm-mode",
      {
        calmMode: true,
      },
    );
    await vi.waitFor(async () =>
      expect((await rows()).map((r) => r.name)).not.toContain("Jahresrückblick"),
    );
    const names = (await rows()).map((r) => r.name);
    expect(names).not.toContain("Jahrestage");
    expect(names).not.toContain("Pflegerhythmus");
  });

  it("US-QS-32 · SG-STATE-03 a refused unlock on its page is the error card with its mark", async () => {
    show(few, 200, undefined, "onboarding.unknown_function");
    const page = await openFunction("Tauschbörse");
    await userEvent.click(
      within(page).getByRole("button", { name: "Tauschbörse: Jetzt freischalten" }),
    );
    expect(hasErrorMark(await within(page).findByRole("alert"))).toBe(true);
  });

  it("US-ONB-06 unlocks with one tap on its page and says what may still be empty", async () => {
    const posts = show(few);
    const page = await openFunction("Tauschbörse");
    await userEvent.click(
      within(page).getByRole("button", { name: "Tauschbörse: Jetzt freischalten" }),
    );
    expect(posts).toEqual(["/onboarding/unlocks/swapping"]);
    expect(
      await screen.findByText(`Tauschbörse ist jetzt freigeschaltet. ${FUNCTION_EMPTY.swapping}`),
    ).toBeTruthy();
  });

  it("US-ONB-06 keeps a failure visible with a retry", async () => {
    show([], 500);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });

  it("US-QS-17 · P-10 a failed load leaves the address of a function alone: the failure shows on it with a retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => json(500, { error: { code: "x.y" } })),
    );
    render(
      <MemoryRouter initialEntries={["/account/functions/wishlist"]}>
        <UnlocksProvider api="http://api.test" token={async () => "tok"}>
          <FunctionOverview api="http://api.test" token={async () => "tok"} />
          <Path />
        </UnlocksProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(path).toBe("/account/functions/wishlist");
  });

  it("US-QS-17 · P-10 the address of a function the list does not hold leads to the list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => json(200, { functions: many })),
    );
    render(
      <MemoryRouter initialEntries={["/account/functions/nothing"]}>
        <UnlocksProvider api="http://api.test" token={async () => "tok"}>
          <FunctionOverview api="http://api.test" token={async () => "tok"} />
          <Path />
        </UnlocksProvider>
      </MemoryRouter>,
    );
    await vi.waitFor(() => expect(path).toBe("/account/functions"));
    expect(await screen.findByRole("grid", { name: "Funktionen" })).toBeTruthy();
  });
});

/** The path the router shows. */
let path = "";
function Path() {
  path = useLocation().pathname;
  return null;
}

describe("US-ONB-06 registry test (FR-ONB-02, P-06)", () => {
  it("US-ONB-06 every navigation function has an entry in the overview", () => {
    const ids = new Set(UNLOCK_FUNCTIONS.map((f) => f.id as string));
    const own = new Set<string>([PATHS.account, PATHS.review, PATHS.operator]);
    const hrefs = navItems({ social: true }).map((n) => n.href);
    const functions = hrefs.filter((h) => !own.has(h));
    expect(functions.length).toBeGreaterThan(0);
    for (const href of functions) {
      const id = Object.entries(PATHS).find(([, p]) => p === href)?.[0] as string;
      expect(ids.has(id), `navigation function ${id} has no registry entry`).toBe(true);
    }
  });

  it("US-ONB-06 every registry function has a name, a purpose, an address and an empty-state text", () => {
    for (const f of UNLOCK_FUNCTIONS) {
      const id = f.id as keyof typeof FUNCTION_NAMES;
      expect(FUNCTION_NAMES[id], id).toBeTruthy();
      expect(FUNCTION_PURPOSES[id], id).toBeTruthy();
      expect(FUNCTION_EMPTY[id], id).toBeTruthy();
      if (id !== "today") expect(functionAddress(id), id).not.toBe(PATHS.today);
    }
    expect(Object.keys(FUNCTION_PURPOSES).sort()).toEqual(allIds.slice().sort());
  });
});

/** Like `show`, but keeps every write with its method, path and body (US-ONB-09: the keeper's switches). */
function showWrites(functions: unknown[]) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (init?.method && init.method !== "GET")
        writes.push({
          method: init.method,
          path: u.pathname,
          body: init.body ? JSON.parse(String(init.body)) : undefined,
        });
      return init?.method && init.method !== "GET" ? json(200, {}) : json(200, { functions });
    }),
  );
  render(
    <MemoryRouter initialEntries={["/account/functions"]}>
      <UnlocksProvider api="http://api.test" token={async () => "tok"}>
        <FunctionOverview api="http://api.test" token={async () => "tok"} />
      </UnlocksProvider>
    </MemoryRouter>,
  );
  return writes;
}

describe("US-ONB-09 keeper switches in Was die App kann", () => {
  it("US-ONB-09 a switched-off function is listed as Ausgeschaltet, never as Gesperrt or Bald", async () => {
    showWrites(few.map((e) => (e.id === "wishlist" ? keeperOff("wishlist", "wishlist") : e)));
    const list = await rows();
    expect(list.find((r) => r.name === "Wunschliste")?.state).toBe("Ausgeschaltet");
    expect(list.map((r) => r.state)).not.toContain("Bald");
    expect(list.find((r) => r.name === "Wunschliste")?.state).not.toBe("Noch gesperrt");
  });

  it("US-ONB-09 its page has the switch to turn it on again, and no link to a function that is off", async () => {
    showWrites(few.map((e) => (e.id === "wishlist" ? keeperOff("wishlist", "wishlist") : e)));
    const page = await openFunction("Wunschliste");
    const box = within(page).getByRole("checkbox", { name: "Eingeschaltet" }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(within(page).queryByRole("link", { name: /Wunschliste/ })).toBeNull();
    expect(within(page).queryByRole("button", { name: /Jetzt freischalten/ })).toBeNull();
  });

  it("US-ONB-09 turning the switch on sends PUT with enabled true and the time zone, and shows the change", async () => {
    const writes = showWrites(
      few.map((e) => (e.id === "wishlist" ? keeperOff("wishlist", "wishlist") : e)),
    );
    const page = await openFunction("Wunschliste");
    await userEvent.click(within(page).getByRole("checkbox", { name: "Eingeschaltet" }));
    await screen.findByText("Wunschliste ist eingeschaltet.");
    expect(writes).toEqual([
      {
        method: "PUT",
        path: "/onboarding/switches/wishlist",
        body: { enabled: true, timeZone: expect.any(String) },
      },
    ]);
  });

  it("US-ONB-09 a switched-on switchable function shows its switch checked; switching it off says the data stays", async () => {
    const writes = showWrites(
      many.map((e) => (e.id === "wishlist" ? { ...e, keeperSwitch: "wishlist" } : e)),
    );
    const page = await openFunction("Wunschliste");
    const box = within(page).getByRole("checkbox", { name: "Eingeschaltet" }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    await userEvent.click(box);
    await screen.findByText(/Wunschliste ist ausgeschaltet\. Deine Daten bleiben erhalten\./);
    expect(writes[0]).toMatchObject({
      method: "PUT",
      path: "/onboarding/switches/wishlist",
      body: { enabled: false },
    });
  });

  it("US-ONB-09 · US-QS-32 a core function has no switch and its one sentence names that function alone (F-0299)", async () => {
    showWrites(many);
    const page = await openFunction("Sammlung");
    expect(
      within(page).getByText("Sammlung gehört zum Kern der App und bleibt immer an."),
    ).toBeTruthy();
    expect(within(page).queryByRole("checkbox")).toBeNull();
  });
});

describe("US-QS-32 · SG-COPY-03 · P-12 the core note of a page names its own function (F-0299)", () => {
  it.each(allIds)(
    "US-ONB-09 · US-QS-32 the core note of the page of %s names that function and no other, in one sentence",
    async (id) => {
      showWrites(many);
      const name = nameOf(id);
      const page = await openFunction(name);
      const note = within(page).getByText(/gehört zum Kern der App/);
      expect(note.textContent).toBe(`${name} gehört zum Kern der App und bleibt immer an.`);
      const rest = (note.textContent ?? "").replace(name, "");
      const others = Object.values(FUNCTION_NAMES).filter((n) => n !== name && rest.includes(n));
      expect(others).toEqual([]);
    },
  );
});

/** The lock states as the API sends them while the operator switched `social` off: "Freunde" and "Tauschbörse" are left out. */
const withoutSocial = many.filter((e) => e.id !== "friends" && e.id !== "swapping");

/** The overview of an account whose feature switches are `features` (the interface reads them from the account). */
function showFeatures(functions: unknown[], features: Record<string, boolean>) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => json(200, { functions })),
  );
  render(
    <MemoryRouter initialEntries={["/account/functions"]}>
      <FeaturesProvider features={features}>
        <UnlocksProvider api="http://api.test" token={async () => "tok"}>
          <FunctionOverview api="http://api.test" token={async () => "tok"} />
        </UnlocksProvider>
      </FeaturesProvider>
    </MemoryRouter>,
  );
}

describe("US-QS-32 · SG-NAV-01 the operator switched social off: Freunde is listed and says why (owner decision 2026-12-04)", () => {
  it("US-QS-32 Freunde is a row Ausgeschaltet at its place, between Geräte and KI-Zugang, and the Tauschbörse is not listed", async () => {
    showFeatures(withoutSocial, { social: false });
    const list = await rows();
    expect(list.find((r) => r.name === "Freunde")?.state).toBe("Ausgeschaltet");
    const names = list.map((r) => r.name);
    expect(names.indexOf("Freunde")).toBe(names.indexOf("Geräte") + 1);
    expect(names.indexOf("KI-Zugang")).toBe(names.indexOf("Freunde") + 1);
    expect(names).not.toContain("Tauschbörse");
    // The other rows keep their state; "Alles ist offen." is not claimed while a function is off.
    expect(list.filter((r) => r.name !== "Freunde").every((r) => r.state === "Aktiv")).toBe(true);
    expect(screen.queryByText(/Alles ist offen/)).toBeNull();
  });

  it("US-QS-32 · P-09 its page says in one sentence that the operator switched it off for everyone and that the keeper cannot switch it on; no switch, no link, no unlock button", async () => {
    showFeatures(withoutSocial, { social: false });
    const page = await openFunction("Freunde");
    expect(
      within(page).getByText(
        "Der Betreiber hat die Funktion für alle ausgeschaltet, darum kannst du sie nicht einschalten.",
      ),
    ).toBeTruthy();
    expect(FUNCTION_PURPOSES.friends).toBeTruthy();
    expect(within(page).getByText(String(FUNCTION_PURPOSES.friends))).toBeTruthy();
    expect(within(page).queryByRole("checkbox")).toBeNull();
    expect(within(page).queryByRole("link")).toBeNull();
    expect(within(page).queryByRole("button", { name: /freischalten/ })).toBeNull();
    // It is not the sentence of a core function: Freunde does not "belong to the core".
    expect(within(page).queryByText(/Kern der App/)).toBeNull();
  });

  it("US-QS-32 a keeper's switch is unchanged: Freunde keeper_off has its switch and not the sentence of the operator", async () => {
    showFeatures(
      many.map((e) => (e.id === "friends" ? keeperOff("friends", "friends") : e)),
      { social: false },
    );
    const page = await openFunction("Freunde");
    expect(within(page).getByRole("checkbox", { name: "Eingeschaltet" })).toBeTruthy();
    expect(within(page).queryByText(/Der Betreiber hat/)).toBeNull();
  });

  it("US-QS-32 while social is on, or where the account says nothing, Freunde is not added: the API's list is the list (FR-ONB-03)", async () => {
    showFeatures(withoutSocial, { social: true });
    expect((await rows()).map((r) => r.name)).not.toContain("Freunde");
    cleanup();
    show(withoutSocial);
    expect((await rows()).map((r) => r.name)).not.toContain("Freunde");
  });

  it("US-QS-32 the other functions the operator switched off stay unlisted: only Freunde has a row, whose tab stays in the bar", async () => {
    showFeatures(
      withoutSocial.filter((e) => e.id !== "ai_access"),
      { social: false, ai: false },
    );
    const names = (await rows()).map((r) => r.name);
    expect(names).toContain("Freunde");
    expect(names).not.toContain("KI-Zugang");
  });
});

describe("US-QS-14 issue 1697 · the functions show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <FunctionOverviewSkeleton label={table["loading"]} />,
      table["loading"],
    ));
});

/** The history state of the address the router shows. */
let entryState: unknown = null;
function EntryState() {
  entryState = useLocation().state as unknown;
  return null;
}

describe("US-QS-32 the way from a function to its lock page (issue 1949, Q-161)", () => {
  it("US-QS-32 the link to the lock page names the address of the page it stands on", async () => {
    show(few, 200, <EntryState />);
    const page = await openFunction("Tauschbörse");
    await userEvent.click(within(page).getByRole("link", { name: "Tauschbörse ansehen" }));
    const state = entryState as { pagePushed?: boolean; lockOrigin?: string };
    expect(state.pagePushed).toBe(true);
    expect(state.lockOrigin).toBe("/account/functions/swapping");
  });
});

describe("US-ONB-06 · FR-ONB-04 the overview calls no usable part locked (F-0099)", () => {
  // The registry stages these, the app holds none of them back: they open and work.
  const usable = ["care_rhythm", "anniversaries", "year_in_review", "ai_access", "wishlist"];
  const staged = allIds.map((id) =>
    entry(id, [...usable, "friends"].includes(id) ? "locked" : "open"),
  );

  it.each(usable)(
    "US-ONB-06 · FR-ONB-04 %s reads Aktiv while the registry stages it: its page opens it, with no Freischalten",
    async (id) => {
      show(staged);
      expect((await rows()).find((r) => r.name === nameOf(id))?.state).toBe("Aktiv");
      const page = await openFunction(nameOf(id));
      expect(within(page).queryByRole("button", { name: /freischalten/i })).toBeNull();
      expect(within(page).getByRole("link", { name: `${nameOf(id)} öffnen` })).toBeTruthy();
    },
  );

  it("US-ONB-05 a function the app holds back still reads as locked", async () => {
    show(staged);
    expect((await rows()).find((r) => r.name === nameOf("friends"))?.state).toBe(
      "Jetzt freischaltbar",
    );
  });

  it("US-ONB-06 says Alles ist offen when the registry stages only usable functions", async () => {
    show(allIds.map((id) => entry(id, usable.includes(id) ? "locked" : "open")));
    expect(await screen.findByText(/Alles ist offen/)).toBeTruthy();
  });
});
