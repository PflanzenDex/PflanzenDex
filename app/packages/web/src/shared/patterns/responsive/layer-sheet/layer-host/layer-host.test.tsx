// @vitest-environment jsdom
import { Suspense, useEffect, useRef, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { MemoryRouter, useLocation, useNavigationType } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost, LayerSheet } from "../layer-sheet";
import { SheetNoticeContext, UNKNOWN_SHEET_CAP_MS, UNKNOWN_SHEET_HOLD_MS } from "./layer-host";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => {
  setViewportWidth(360);
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  cleanup();
});

const TITLE = "Diese Ansicht gibt es nicht";

/** Shows the address and how the router got there. */
function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search} ${useNavigationType()}`}</p>;
}

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

/** A destination with one layer, "licht", as every destination mounts its layers inside its frame. */
const page = (at: string, extra?: React.ReactNode) => (
  <MemoryRouter initialEntries={[at]}>
    <LayerHost>
      <h1>Seite</h1>
      <LayerSheet id="licht" title="Lichtzonen">
        <p>Inhalt der Lichtzonen</p>
      </LayerSheet>
      {extra}
    </LayerHost>
    <Where />
  </MemoryRouter>
);

describe("US-QS-32 · SG-NAV-09 an address that names no layer of the page says so (F-0103, F-0168, issues 1902, 1963)", () => {
  it("US-QS-32 an unknown ?sheet=<id> shows an empty state that says why and what is next, after the page has settled", async () => {
    render(page("/heute?sheet=gibt-es-nicht"));
    // Nothing flashes while a layer may still mount: the notice waits for the hold.
    expect(screen.queryByText(TITLE)).toBeNull();
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
    expect(screen.getByText(/passt zu keiner Ansicht dieser Seite/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Schließen" })).toBeTruthy();
    // The page behind it stays as it is.
    expect(screen.getByRole("heading", { name: "Seite" })).toBeTruthy();
  });

  it("US-QS-32 the way to close it replaces the address without the layer and its parts, no new entry", async () => {
    render(page("/heute?view=plants&sheet=gibt-es-nicht&teil=profil"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }), {
      advanceTimers: vi.advanceTimersByTime,
    });
    expect(screen.getByTestId("where").textContent).toBe("/heute?view=plants REPLACE");
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("US-QS-32 · issue 3467 the way to close it keeps the tab, which is the page's own", async () => {
    render(page("/heute?view=plants&sheet=gibt-es-nicht&tab=standort"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }), {
      advanceTimers: vi.advanceTimersByTime,
    });
    expect(screen.getByTestId("where").textContent).toBe("/heute?view=plants&tab=standort REPLACE");
  });

  it("US-QS-32 a sheet that names a layer of the page shows no notice, open or not", async () => {
    render(page("/heute?sheet=licht"));
    await wait(UNKNOWN_SHEET_HOLD_MS * 2);
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(await screen.findByRole("dialog", { name: "Lichtzonen" })).toBeTruthy();
  });

  it("US-QS-32 an address without ?sheet shows no notice", async () => {
    render(page("/heute"));
    await wait(UNKNOWN_SHEET_HOLD_MS * 2);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("US-QS-32 a layer that the page mounts only when its data is there ends the wait: no notice before, none after", async () => {
    function Late() {
      const [ready, setReady] = useState(false);
      useEffect(() => {
        const timer = setTimeout(() => setReady(true), UNKNOWN_SHEET_HOLD_MS - 500);
        return () => clearTimeout(timer);
      }, []);
      return ready ? (
        <LayerSheet id="spaet" title="Später da">
          <p>Inhalt</p>
        </LayerSheet>
      ) : null;
    }
    render(page("/heute?sheet=spaet", <Late />));
    await wait(UNKNOWN_SHEET_HOLD_MS * 2);
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(await screen.findByRole("dialog", { name: "Später da" })).toBeTruthy();
  });

  it("US-QS-32 · SG-STATE-02 while the page still loads data the notice waits, so a layer that is only slow never flashes it; it comes after the hold of the idle page", async () => {
    const client = new QueryClient();
    let done: (value: string) => void = () => undefined;
    void client.fetchQuery({
      queryKey: ["slow"],
      queryFn: () => new Promise<string>((resolve) => (done = resolve)),
    });
    render(
      <QueryClientProvider client={client}>
        {page("/heute?sheet=gibt-es-nicht")}
      </QueryClientProvider>,
    );
    await wait(UNKNOWN_SHEET_HOLD_MS * 3);
    expect(screen.queryByText(TITLE)).toBeNull();
    await act(async () => done("fertig"));
    await wait(UNKNOWN_SHEET_HOLD_MS - 100);
    expect(screen.queryByText(TITLE)).toBeNull();
    await wait(200);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 once the hold is over the notice stays: a request of another part of the page that starts later neither withdraws nor delays it", async () => {
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        {page("/heute?sheet=gibt-es-nicht")}
      </QueryClientProvider>,
    );
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
    let done: (value: string) => void = () => undefined;
    void client.fetchQuery({
      queryKey: ["elsewhere"],
      queryFn: () => new Promise<string>((resolve) => (done = resolve)),
    });
    await wait(UNKNOWN_SHEET_HOLD_MS * 2);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
    await act(async () => done("fertig"));
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 · SG-NAV-09 while the page still loads its data no notice says the view does not exist, however long it takes; then the hold starts (issue 3221)", async () => {
    const client = new QueryClient();
    let done: (value: string) => void = () => undefined;
    void client.fetchQuery({
      queryKey: ["first"],
      queryFn: () => new Promise<string>((resolve) => (done = resolve)),
    });
    render(
      <QueryClientProvider client={client}>
        {page("/heute?sheet=gibt-es-nicht")}
      </QueryClientProvider>,
    );
    await wait(UNKNOWN_SHEET_CAP_MS * 3);
    expect(screen.queryByText(TITLE)).toBeNull();
    await act(async () => done("fertig"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 · SG-NAV-09 while the code of the page still loads no notice says the view does not exist, and its layer then opens (issue 3221)", async () => {
    type Module = { default: () => React.JSX.Element };
    let arrive: (module: Module) => void = () => undefined;
    const Late = lazyPage(() => new Promise<Module>((resolve) => (arrive = resolve)));
    render(
      page(
        "/heute?sheet=spaet",
        <Suspense fallback={<p>Lädt</p>}>
          <Late />
        </Suspense>,
      ),
    );
    await wait(UNKNOWN_SHEET_CAP_MS * 3);
    expect(screen.queryByText(TITLE)).toBeNull();
    await act(async () =>
      arrive({
        default: () => (
          <LayerSheet id="spaet" title="Später da">
            <p>Inhalt</p>
          </LayerSheet>
        ),
      }),
    );
    expect(await screen.findByRole("dialog", { name: "Später da" })).toBeTruthy();
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 code that is only fetched ahead of time does not hold the notice back: no page waits for it", async () => {
    const Ahead = lazyPage(() => new Promise<never>(() => undefined));
    void Ahead.load();
    render(page("/heute?sheet=gibt-es-nicht"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 · SG-NAV-09 a page that waits for the connection has not loaded, so it shows no notice (issue 3221)", async () => {
    onlineManager.setOnline(false);
    const client = new QueryClient();
    void client.fetchQuery({ queryKey: ["offline"], queryFn: () => Promise.resolve("da") });
    render(
      <QueryClientProvider client={client}>
        {page("/heute?sheet=gibt-es-nicht")}
      </QueryClientProvider>,
    );
    await wait(UNKNOWN_SHEET_CAP_MS * 3);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("US-QS-32 a page that never stops fetching the data it has does not hide the notice for good: it shows after the cap", async () => {
    const client = new QueryClient();
    client.setQueryData(["endless"], "da");
    void client.fetchQuery({
      queryKey: ["endless"],
      queryFn: () => new Promise<string>(() => undefined),
    });
    render(
      <QueryClientProvider client={client}>
        {page("/heute?sheet=gibt-es-nicht")}
      </QueryClientProvider>,
    );
    await wait(UNKNOWN_SHEET_CAP_MS - 100);
    expect(screen.queryByText(TITLE)).toBeNull();
    await wait(200);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 a request that starts while another part of the page renders does not update the frame during that render", () => {
    const errors = vi.spyOn(console, "error");
    function Fetcher() {
      const client = useQueryClient();
      const started = useRef(false);
      if (!started.current) {
        started.current = true;
        void client.fetchQuery({
          queryKey: ["probe"],
          queryFn: () => new Promise<never>(() => undefined),
        });
      }
      return null;
    }
    // The frame subscribes to the query cache after its first commit; a part that mounts later starts its request then.
    function Later() {
      const [mounted, setMounted] = useState(false);
      useEffect(() => setMounted(true), []);
      return mounted ? <Fetcher /> : null;
    }
    render(page("/heute", <Later />));
    const frameUpdates = errors.mock.calls.filter(([message]) =>
      String(message).includes("Cannot update a component"),
    );
    errors.mockRestore();
    expect(frameUpdates).toEqual([]);
  });

  it("US-QS-32 a new request that starts within the hold starts the hold again", async () => {
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        {page("/heute?sheet=gibt-es-nicht")}
      </QueryClientProvider>,
    );
    await wait(UNKNOWN_SHEET_HOLD_MS - 300);
    let done: (value: string) => void = () => undefined;
    void client.fetchQuery({
      queryKey: ["later"],
      queryFn: () => new Promise<string>((resolve) => (done = resolve)),
    });
    // The page sees the request before the hold would end (a fake clock runs all its timers before React renders).
    await wait(10);
    await wait(UNKNOWN_SHEET_HOLD_MS);
    expect(screen.queryByText(TITLE)).toBeNull();
    await act(async () => done("fertig"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 a layer that leaves the page while its address stays brings the notice back after the hold", async () => {
    function Leaving() {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setShown(false)}>
            Weg
          </button>
          {shown ? (
            <LayerSheet id="weg" title="Gleich weg">
              <p>Inhalt</p>
            </LayerSheet>
          ) : null}
        </>
      );
    }
    render(page("/heute?sheet=weg", <Leaving />));
    await wait(UNKNOWN_SHEET_HOLD_MS * 2);
    expect(screen.queryByText(TITLE)).toBeNull();
    // The open sheet hides the page behind it from the accessibility tree, so the control is found by its text.
    fireEvent.click(screen.getByText("Weg"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 a nested frame hands its layers to the frame around it, and only the outer frame shows the notice", async () => {
    render(
      <MemoryRouter initialEntries={["/konto?sheet=innen"]}>
        <LayerHost>
          <LayerHost>
            <LayerSheet id="innen" title="Innen">
              <p>Inhalt</p>
            </LayerSheet>
          </LayerHost>
        </LayerHost>
      </MemoryRouter>,
    );
    await wait(UNKNOWN_SHEET_HOLD_MS * 2);
    expect(screen.queryByText(TITLE)).toBeNull();
    cleanup();
    render(
      <MemoryRouter initialEntries={["/konto?sheet=nirgends"]}>
        <LayerHost>
          <LayerHost>
            <p>Innen</p>
          </LayerHost>
        </LayerHost>
      </MemoryRouter>,
    );
    await wait(UNKNOWN_SHEET_HOLD_MS * 2);
    expect(screen.getAllByRole("heading", { name: TITLE })).toHaveLength(1);
  });

  it("US-QS-32 a frame that is only the shape of a page while it loads shows no notice", async () => {
    render(
      <MemoryRouter initialEntries={["/heute?sheet=gibt-es-nicht"]}>
        <LayerHost placeholder>
          <p>Lädt</p>
        </LayerHost>
      </MemoryRouter>,
    );
    await wait(UNKNOWN_SHEET_HOLD_MS * 2);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("US-QS-32 an empty ?sheet= is unreadable too: it gets the same notice", async () => {
    render(page("/heute?sheet="));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 · SG-LIST-02 the notice is compact and flows in the page: no region of its own, the page scrolls for it (360 x 640, 200 % text)", async () => {
    const { container } = render(page("/heute?sheet=gibt-es-nicht"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    const notice = screen.getByRole("status");
    expect(notice.hasAttribute("data-scroll-region")).toBe(false);
    expect(notice.className).not.toContain("max-h-[40dvh]");
    expect(notice.className).not.toContain("overflow-y-auto");
    // No icon tile: a notice inside a page is one line and one action (SG-STATE-01).
    expect(container.querySelector(".rounded-tile")).toBeNull();
    expect(screen.getByRole("button", { name: "Schließen" })).toBeTruthy();
  });

  it("US-QS-32 the notice is marked as the answer of the frame to an address (`data-sheet-notice`), so a check finds it without its words", async () => {
    render(page("/heute?sheet=gibt-es-nicht"));
    expect(document.querySelector("[data-sheet-notice]")).toBeNull();
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(document.querySelector("[data-sheet-notice]")?.getAttribute("role")).toBe("status");
  });

  it("US-QS-32 the notice is said to assistive technology as a status, not as an alert", async () => {
    render(page("/heute?sheet=gibt-es-nicht"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain(TITLE);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-ONB-05 · US-QS-32 an address that the app knows as a locked function says so with its lock line and a link to its lock page (F-0103)", async () => {
    const lookup = (sheet: string) =>
      sheet === "anniversaries"
        ? {
            title: "Jahrestage: lege noch 3 Pflanzen an",
            description: "Zeigt die Jahrestage deiner Pflanzen.",
            action: { label: "Jetzt freischalten", to: "/unlock/anniversaries" },
          }
        : null;
    const at = (sheet: string) => (
      <SheetNoticeContext.Provider value={lookup}>
        {page(`/heute?sheet=${sheet}`)}
      </SheetNoticeContext.Provider>
    );
    render(at("anniversaries"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(
      screen.getByRole("heading", { name: "Jahrestage: lege noch 3 Pflanzen an" }),
    ).toBeTruthy();
    expect(screen.getByText("Zeigt die Jahrestage deiner Pflanzen.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Jetzt freischalten" }).getAttribute("href")).toBe(
      "/unlock/anniversaries",
    );
    expect(screen.getByRole("button", { name: "Schließen" })).toBeTruthy();
    expect(screen.queryByText(TITLE)).toBeNull();
    cleanup();
    render(at("gibt-es-nicht"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Jetzt freischalten" })).toBeNull();
  });
});
