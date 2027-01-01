// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router";
import { useEffect, useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { BESIDE_LIST } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { walkOverGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "./route-focus";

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
