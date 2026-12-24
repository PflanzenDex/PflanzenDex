// @vitest-environment jsdom
import { useEffect } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { createQueryClient } from "@/shared/request/query-client";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost, LayerSheet } from "../layer-sheet";
import { UNKNOWN_SHEET_CAP_MS, UNKNOWN_SHEET_HOLD_MS } from "./layer-host";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => {
  setViewportWidth(360);
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const TITLE = "Diese Ansicht gibt es nicht";
const DOWN = "Der Server ist gerade nicht erreichbar.";

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }), {
    advanceTimers: vi.advanceTimersByTime,
  });

/** A page whose layer "art" mounts with its data, as a page of the collection loads it through the data layer. */
function Loaded(props: { reachable: () => boolean }) {
  return (
    <LoadFrame
      queryKey={["arten"]}
      token={async () => "t"}
      load={async () =>
        props.reachable()
          ? { ok: true as const, value: "Monstera" }
          : { ok: false as const, error: { code: "network.not_reachable", text: DOWN } }
      }
      loadingText="Die Arten laden"
    >
      {(name: string) => (
        <LayerSheet id="art" title={name}>
          <p>Karte der Art</p>
        </LayerSheet>
      )}
    </LoadFrame>
  );
}

/** A frame around `page` at `at`, with the data layer of the app. */
function renderFrame(at: string, page: React.ReactNode) {
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[at]}>
        <LayerHost>
          <h1>Seite</h1>
          {page}
        </LayerHost>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

const renderLoading = (at: string, reachable: () => boolean) =>
  renderFrame(at, <Loaded reachable={reachable} />);

/** A second load of a page that fails and draws nothing, as a part that only adds to the page does. */
function Silent() {
  useQuery({ queryKey: ["extra"], queryFn: () => Promise.reject(new Error("down")), retry: false });
  return null;
}

describe("US-QS-32 · SG-NAV-09 an address that names a layer whose data did not load (issue 3188)", () => {
  it("US-QS-32 a failed load shows only the page's error with its retry, never the notice, not after the cap either", async () => {
    renderLoading("/sammlung?sheet=art", () => false);
    await screen.findByText(DOWN);
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.queryByText(TITLE)).toBeNull();
    await wait(UNKNOWN_SHEET_CAP_MS);
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });

  it("US-QS-32 when the retry succeeds the layer named in the address opens", async () => {
    let reachable = false;
    renderLoading("/sammlung?sheet=art", () => reachable);
    await screen.findByText(DOWN);
    await wait(UNKNOWN_SHEET_CAP_MS + 50);
    reachable = true;
    await press("Erneut versuchen");
    expect(await screen.findByRole("dialog", { name: "Monstera" })).toBeTruthy();
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("US-QS-32 a page that has loaded and has no layer of that id still says so", async () => {
    renderLoading("/sammlung?sheet=gibt-es-nicht", () => true);
    await wait(100);
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 a failed refetch that keeps the last data does not hold back the notice", async () => {
    let reachable = true;
    const client = renderLoading("/sammlung?sheet=gibt-es-nicht", () => reachable);
    await wait(100);
    reachable = false;
    await act(() => client.invalidateQueries());
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 a notice already there goes when the load fails and comes back once it has loaded", async () => {
    let reachable = true;
    const client = renderLoading("/sammlung?sheet=gibt-es-nicht", () => reachable);
    await wait(100);
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
    reachable = false;
    await act(() => client.resetQueries());
    await screen.findByText(DOWN);
    expect(screen.queryByText(TITLE)).toBeNull();
    reachable = true;
    await press("Erneut versuchen");
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });
});

describe("US-QS-32 · SG-NAV-09 only a failure that the page shows holds back the notice (issue 3188)", () => {
  it("US-QS-32 a secondary load fails and the page shows no error: an unknown address still gets the notice", async () => {
    const client = renderFrame(
      "/sammlung?sheet=gibt-es-nicht",
      <>
        <Loaded reachable={() => true} />
        <Silent />
      </>,
    );
    await wait(100);
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(client.getQueryState(["extra"])?.status).toBe("error");
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 a refusal in a Banner does not hold back the notice", async () => {
    renderFrame("/sammlung?sheet=gibt-es-nicht", <Banner variant="error">{DOWN}</Banner>);
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
  });

  it("US-QS-32 a failure shown in a frame within the frame holds back the notice of the outer one", async () => {
    renderFrame(
      "/sammlung?sheet=art",
      <LayerHost>
        <EmptyState variant="error" title={DOWN} />
      </LayerHost>,
    );
    await wait(UNKNOWN_SHEET_CAP_MS + 50);
    expect(screen.queryByText(TITLE)).toBeNull();
  });
});

describe("US-QS-32 · SG-SHAPE-07 the notice and the page below it (issue 3188)", () => {
  it("US-QS-32 keeps one section distance to the content and mounts the page once, notice or not", async () => {
    let mounts = 0;
    function Content() {
      useEffect(() => {
        mounts += 1;
      }, []);
      return <h1>Seite</h1>;
    }
    render(
      <MemoryRouter initialEntries={["/heute?sheet=gibt-es-nicht"]}>
        <LayerHost>
          <Content />
        </LayerHost>
      </MemoryRouter>,
    );
    const heading = screen.getByRole("heading", { name: "Seite" });
    const column = heading.parentElement as HTMLElement;
    // Without a notice the page is the frame's content alone, nothing stands around it or before it.
    expect(column.firstElementChild).toBe(heading);
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    const lead = screen.getByRole("status").parentElement as HTMLElement;
    expect(lead.parentElement).toBe(column);
    expect(lead.className.split(" ")).toContain("pb-6");
    await press("Schließen");
    expect(column.firstElementChild).toBe(heading);
    expect(mounts).toBe(1);
  });
});
