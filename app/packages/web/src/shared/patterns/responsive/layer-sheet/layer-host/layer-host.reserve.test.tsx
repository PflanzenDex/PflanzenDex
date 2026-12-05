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
const reserve = () => document.querySelector("[data-pane-reserve]");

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

const frame = (at: string, props: { reservePane?: boolean } = {}, client?: QueryClient) => {
  const tree = (
    <MemoryRouter initialEntries={[at]}>
      <LayerHost {...props}>
        <h1>Sammlung</h1>
        <Late after={1000} />
      </LayerHost>
    </MemoryRouter>
  );
  return client ? <QueryClientProvider client={client}>{tree}</QueryClientProvider> : tree;
};

describe("US-QS-32 · DS-52 · QG-U8 the frame keeps the room of the pane for a layer that is on its way (reservePane)", () => {
  it("US-QS-32 an address that names a layer that is not there yet reserves the pane column, so the content keeps its width when the layer comes", async () => {
    render(frame("/sammlung?sheet=art", { reservePane: true }));
    const box = reserve();
    expect(box).not.toBeNull();
    expect(box?.className.split(" ")).toEqual(expect.arrayContaining(["w-96", "shrink-0"]));
    expect(box?.getAttribute("aria-hidden")).toBe("true");
    // The pane column is the one the layers use, and it is shown while it holds the reserve (it hides when empty).
    expect(box?.parentElement?.className).toContain("lg:flex");
    await wait(1100);
    expect(await screen.findByRole("complementary", { name: "Art" })).toBeTruthy();
  });

  it("US-QS-32 the reserve gives way to the pane in the same paint: it hides itself as soon as it is not the only child of the column, and it goes when the layer has registered", async () => {
    render(frame("/sammlung?sheet=art", { reservePane: true }));
    const box = reserve();
    expect(box?.className.split(" ")).toContain("not-only:hidden");
    const column = box?.parentElement;
    await wait(1100);
    const pane = await screen.findByRole("complementary", { name: "Art" });
    expect(pane.parentElement).toBe(column);
    expect(reserve()).toBeNull();
  });

  it("US-QS-32 no reserve without the prop, without a layer in the address, and below 1024 px the column is hidden anyway", async () => {
    render(frame("/sammlung?sheet=art"));
    expect(reserve()).toBeNull();
    cleanup();
    render(frame("/sammlung", { reservePane: true }));
    expect(reserve()).toBeNull();
  });

  it("US-QS-32 an address that names no layer gives the room back with the notice, after the hold", async () => {
    render(frame("/sammlung?sheet=gibt-es-nicht", { reservePane: true }));
    expect(reserve()).not.toBeNull();
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(screen.getByRole("heading", { name: "Diese Ansicht gibt es nicht" })).toBeTruthy();
    expect(reserve()).toBeNull();
  });

  it("US-QS-32 a loading shape keeps the room until its page replaces it, however long that takes", async () => {
    render(
      <MemoryRouter initialEntries={["/sammlung?sheet=art"]}>
        <LayerHost placeholder reservePane>
          <p>Lädt</p>
        </LayerHost>
      </MemoryRouter>,
    );
    await wait(UNKNOWN_SHEET_HOLD_MS * 3);
    expect(reserve()).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Diese Ansicht gibt es nicht" })).toBeNull();
  });

  it("US-QS-32 while the page still loads data the room stays reserved: a layer that is only slow does not move the content", async () => {
    const client = new QueryClient();
    let done: (value: string) => void = () => undefined;
    void client.fetchQuery({
      queryKey: ["slow"],
      queryFn: () => new Promise<string>((resolve) => (done = resolve)),
    });
    render(frame("/sammlung?sheet=gibt-es-nicht", { reservePane: true }, client));
    await wait(UNKNOWN_SHEET_HOLD_MS * 3);
    expect(reserve()).not.toBeNull();
    await act(async () => done("fertig"));
    await wait(UNKNOWN_SHEET_HOLD_MS + 50);
    expect(reserve()).toBeNull();
  });
});

describe("US-QS-32 · US-QS-15 the pane column takes at most half of its frame", () => {
  it("US-QS-32 at 200 % text the pane would be 768 px wide in a frame of 1024 px: the column and the pane stop at half, so the list beside it keeps its controls clear of the pane", async () => {
    render(
      <MemoryRouter initialEntries={["/?sheet=licht"]}>
        <LayerHost>
          <h1>Seite</h1>
          <LayerSheet id="licht" title="Lichtzonen">
            <p>Inhalt</p>
          </LayerSheet>
        </LayerHost>
      </MemoryRouter>,
    );
    const pane = await screen.findByRole("complementary", { name: "Lichtzonen" });
    const column = pane.parentElement as HTMLElement;
    expect(column.className.split(/\s+/)).toContain("lg:max-w-1/2");
    expect(pane.className.split(/\s+/)).toContain("max-w-full");
  });
});
