// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router";
import { useEffect, useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { BESIDE_LIST } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { walkOverGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "./route-focus";
import { focusOnBack } from "./view-start";

afterEach(() => {
  cleanup();
  document.title = "";
});

/** A router that renders the replace of the walk before its step back arrives, as a browser's popstate does. */
const stepsLater = (navigate: NavigateFunction) =>
  ((to: unknown, options?: object) => {
    if (typeof to === "number") return void setTimeout(() => void navigate(to), 50);
    return void navigate(to as string, options);
  }) as NavigateFunction;

/** The sheet of a form as the app shows it: it takes the focus on open, before RouteFocus sees the new address. */
function Sheet(props: { onSave: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div role="dialog" data-state="open">
      <h2 ref={title} tabIndex={-1}>
        Messen
      </h2>
      <button type="button" onClick={props.onSave}>
        Sichern
      </button>
    </div>
  );
}

function SheetApp() {
  const navigate = useNavigate();
  const open = new URLSearchParams(useLocation().search).has("form");
  return (
    <>
      <h1>Pflanze</h1>
      <button type="button" onClick={() => void navigate("/?form=messen")}>
        Messen
      </button>
      {open ? <Sheet onSave={() => void navigate(-1)} /> : null}
    </>
  );
}

function App() {
  const navigate = useNavigate();
  const open = new URLSearchParams(useLocation().search).has("form");
  if (!open) {
    return (
      <>
        <h1>Pflanze</h1>
        <button type="button" onClick={() => void navigate("/?form=messen")}>
          Messen
        </button>
      </>
    );
  }
  return (
    <>
      <h1>Messen</h1>
      {/* The guard entry above a changed form (SG-FORM-06). */}
      <button
        type="button"
        onClick={() => void navigate("/?form=messen", { state: { keepFocus: true } })}
      >
        Eingeben
      </button>
      <button
        type="button"
        onClick={() => walkOverGuard(stepsLater(navigate), { pathname: "/", search: "", hash: "" })}
      >
        Sichern
      </button>
      {/* A form without unsaved input has no guard: its close is one step back. */}
      <button type="button" onClick={() => void navigate(-1)}>
        Abbrechen
      </button>
    </>
  );
}

// The plant's page as it is opened: a step of its own (below 1024 px), or beside its list, where the row keeps the focus
// and the entry carries `keepFocus` and the mark `besideList` for good (US-QS-32, US-QS-14, SG-NAV-05). The focus walk reads
// `keepFocus` alone; the mark is for the route transition.
const PAGES = [
  ["a page of its own", undefined],
  ["a page beside its list", { keepFocus: true, [BESIDE_LIST]: true }],
] as const;

async function openForm(state: object | undefined) {
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[{ pathname: "/", state }]}>
        <main id="inhalt" tabIndex={-1}>
          <RouteFocus titleOf={() => "Pflanze – PflanzenDéx"} />
          <App />
        </main>
      </MemoryRouter>
    </AnnouncerProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Messen" }));
  const form = await screen.findByRole("heading", { level: 1, name: "Messen" });
  await waitFor(() => expect(document.activeElement).toBe(form));
}

async function backOnTheOpener() {
  const opener = await screen.findByRole("button", { name: "Messen" });
  await waitFor(() => expect(document.activeElement).toBe(opener));
  await new Promise((r) => setTimeout(r, 200));
  expect(document.activeElement).toBe(opener);
}

describe("US-QS-32 the close of a form", () => {
  it.each(PAGES)(
    "US-QS-32 over its guard entry, from %s: the focus returns to the control that opened it, also when the walk renders in two steps (issue 1696)",
    async (_, state) => {
      await openForm(state);
      await userEvent.click(screen.getByRole("button", { name: "Eingeben" }));
      await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
      await backOnTheOpener();
    },
  );

  it.each(PAGES)(
    "US-QS-32 without a guard entry, from %s: the focus returns to the control that opened it (issue 1696)",
    async (_, state) => {
      await openForm(state);
      await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
      await backOnTheOpener();
    },
  );

  it.each(PAGES)(
    "US-QS-32 from a sheet that takes the focus itself, over %s: the focus returns to the control that opened it (issue 1696)",
    async (_, state) => {
      render(
        <AnnouncerProvider>
          <MemoryRouter initialEntries={[{ pathname: "/", state }]}>
            <main id="inhalt" tabIndex={-1}>
              {/* Before RouteFocus, so its effect runs first, as the sheet's does in the app. */}
              <SheetApp />
              <RouteFocus titleOf={() => "Pflanze – PflanzenDéx"} />
            </main>
          </MemoryRouter>
        </AnnouncerProvider>,
      );
      // The mover is loaded with the page, long before a person opens a form.
      await new Promise((r) => setTimeout(r, 100));
      await userEvent.click(screen.getByRole("button", { name: "Messen" }));
      const title = screen.getByRole("heading", { level: 2, name: "Messen" });
      await waitFor(() => expect(document.activeElement).toBe(title));
      await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
      await backOnTheOpener();
    },
  );
});

/** A list, a page that wishes the focus of a Back for a row of that list, and a page after it. */
function ListAndPages() {
  const navigate = useNavigate();
  const { pathname, key } = useLocation();
  useEffect(() => {
    if (pathname === "/page") focusOnBack(key, "row-x");
  }, [pathname, key]);
  const open = (to: string) => () => void navigate(to);
  if (pathname === "/next") return <h1>Weiter</h1>;
  if (pathname === "/page") {
    return (
      <>
        <h1>Seite</h1>
        <button type="button" onClick={open("/next")}>
          Weiter gehen
        </button>
      </>
    );
  }
  return (
    <>
      <h1>Liste</h1>
      <button type="button" onClick={open("/page")}>
        Öffnen
      </button>
      <button type="button" id="row-x">
        Zeile
      </button>
    </>
  );
}

const TITLES: Record<string, string> = { "/": "Liste", "/page": "Seite", "/next": "Weiter" };

/** Renders the list and its pages, on a list entry with `state`; the result steps in the history. */
function renderListAndPages(state?: object) {
  let navigator: NavigateFunction | null = null;
  function Navigator() {
    const navigate = useNavigate();
    useEffect(() => void (navigator = navigate), [navigate]);
    return null;
  }
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[{ pathname: "/", state }]}>
        <Navigator />
        <main id="inhalt" tabIndex={-1}>
          <RouteFocus titleOf={(pathname) => `${TITLES[pathname]} – PflanzenDéx`} />
          <ListAndPages />
        </main>
      </MemoryRouter>
    </AnnouncerProvider>,
  );
  return (step: number) => act(() => navigator?.(step));
}

describe("US-QS-34 the focus a page wished for its way back", () => {
  it("US-QS-34 a Back gives the wished row the focus also when the list entry keeps the focus, as after a mode switch or a typed search", async () => {
    const go = renderListAndPages({ keepFocus: true });
    await userEvent.click(screen.getByRole("button", { name: "Öffnen" }));
    const page = await screen.findByRole("heading", { level: 1, name: "Seite" });
    await waitFor(() => expect(document.activeElement).toBe(page));
    await go(-1);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Zeile" })),
    );
  });

  it("US-QS-34 a Forward out of that page moves to the heading and says the title at once; only a Back gets the wished row", async () => {
    const go = renderListAndPages();
    const live = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";
    // Shorter than the 2.5 s the mover waits for a wished element: a view that is no way back does not wait for one.
    const onHeading = async (name: string) => {
      await waitFor(() => expect(live()).toContain(name), { timeout: 1_500 });
      await waitFor(
        () => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name })),
        { timeout: 1_500 },
      );
    };
    await userEvent.click(screen.getByRole("button", { name: "Öffnen" }));
    await onHeading("Seite");
    await userEvent.click(screen.getByRole("button", { name: "Weiter gehen" }));
    await onHeading("Weiter");
    await go(-1);
    await waitFor(() => expect(live()).toContain("Seite"));
    await go(1);
    await onHeading("Weiter");
    await go(-1);
    await waitFor(() => expect(live()).toContain("Seite"));
    await go(-1);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Zeile" })),
    );
  });
});
