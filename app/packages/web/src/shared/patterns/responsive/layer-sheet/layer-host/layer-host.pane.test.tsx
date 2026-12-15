// @vitest-environment jsdom
import { useEffect, useState } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost, LayerSheet } from "../layer-sheet";
import { UNKNOWN_SHEET_HOLD_MS } from "./layer-host";

beforeEach(() => {
  setViewportWidth(1280);
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const column = () => document.querySelector("[data-layer-host]")?.lastElementChild as HTMLElement;

/** A layer that mounts once its data is there, as the species layer of the Sammlung does. */
function Late(props: { after: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), props.after);
    return () => clearTimeout(timer);
  }, [props.after]);
  return ready ? (
    <LayerSheet id="art" title="Art">
      <p>Inhalt</p>
    </LayerSheet>
  ) : null;
}

const frame = (at: string, client?: QueryClient) => {
  const tree = (
    <MemoryRouter initialEntries={[at]}>
      <LayerHost>
        <h1>Sammlung</h1>
        <Late after={1000} />
      </LayerHost>
    </MemoryRouter>
  );
  return client ? <QueryClientProvider client={client}>{tree}</QueryClientProvider> : tree;
};

describe("US-QS-32 · DS-59 the side pane of a frame holds pushed pages only, never a layer", () => {
  it.each([1024, 1280, 1920])(
    "US-QS-32 at %i px an address that names a layer that is not there yet keeps no room in the pane column; the layer then comes as a dialog and the column stays empty",
    async (width) => {
      setViewportWidth(width);
      render(frame("/sammlung?sheet=art"));
      expect(document.querySelector("[data-pane-reserve]")).toBeNull();
      expect(column().childElementCount).toBe(0);
      await wait(1100);
      expect(await screen.findByRole("dialog", { name: "Art" })).toBeTruthy();
      expect(screen.queryByRole("complementary")).toBeNull();
      expect(column().childElementCount).toBe(0);
    },
  );

  it("US-QS-32 an address that names no layer shows the notice in the content column and still reserves nothing in the pane column", async () => {
    render(frame("/sammlung?sheet=gibt-es-nicht"));
    expect(column().childElementCount).toBe(0);
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: "Diese Ansicht gibt es nicht" })).toBeTruthy();
    expect(column().childElementCount).toBe(0);
  });

  it("US-QS-32 a loading shape of a frame reserves no pane column either: its page decides what stands beside the list", async () => {
    render(
      <MemoryRouter initialEntries={["/sammlung?sheet=art"]}>
        <LayerHost placeholder>
          <p>Lädt</p>
        </LayerHost>
      </MemoryRouter>,
    );
    await wait(UNKNOWN_SHEET_HOLD_MS * 3);
    expect(column().childElementCount).toBe(0);
    expect(screen.queryByRole("heading", { name: "Diese Ansicht gibt es nicht" })).toBeNull();
  });

  it("US-QS-32 while the page still loads data the pane column stays empty: a layer that is only slow does not move the content", async () => {
    const client = new QueryClient();
    let done: (value: string) => void = () => undefined;
    void client.fetchQuery({
      queryKey: ["slow"],
      queryFn: () => new Promise<string>((resolve) => (done = resolve)),
    });
    render(frame("/sammlung?sheet=gibt-es-nicht", client));
    await wait(UNKNOWN_SHEET_HOLD_MS * 3);
    expect(column().childElementCount).toBe(0);
    await act(async () => done("fertig"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(column().childElementCount).toBe(0);
  });
});

describe("US-QS-32 · US-QS-15 the pane column takes at most half of its frame", () => {
  it("US-QS-32 at 200 % text the pane would be 768 px wide in a frame of 1024 px: the column and the page in it stop at half, so the list beside it keeps its controls clear of the pane", async () => {
    render(
      <MemoryRouter initialEntries={["/?sheet=licht"]}>
        <LayerHost page={<p>Seite</p>}>
          <h1>Liste</h1>
          <LayerSheet id="licht" title="Lichtzonen">
            <p>Inhalt</p>
          </LayerSheet>
        </LayerHost>
      </MemoryRouter>,
    );
    const page = document.querySelector("[data-page-pane]") as HTMLElement;
    expect(page.parentElement).toBe(column());
    expect(column().className.split(/\s+/)).toContain("lg:max-w-1/2");
    expect(page.className.split(/\s+/)).toContain("max-w-full");
    // The layer that is open is a dialog beside the page, not in the column.
    expect(await screen.findByRole("dialog", { name: "Lichtzonen" })).toBeTruthy();
    expect(column().childElementCount).toBe(1);
  });
});
