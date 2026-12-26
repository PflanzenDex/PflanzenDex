// @vitest-environment jsdom
import { useState, type ReactNode } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient, type QueryClient } from "@/shared/data";
import { HintNote } from "..";
import { ContextHint, prefetchHints } from "../context-hint/context-hint";
import { hintsKey } from "../hint-api";

const APPLICABLE = ["first_plant_saved", "first_measurement"];
const token = async () => "tok";
const note = () => screen.queryByRole("status", { name: "Hinweis" });

/** The hint state of the account: `due` is the occasion the server picks; `held` keeps the answer back until it resolves. */
function server(due: string | null, held: Promise<unknown> = Promise.resolve()) {
  const writes: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const { pathname } = new URL(String(url));
      if (init?.method === "PUT") writes.push(pathname);
      else await held;
      return new Response(JSON.stringify({ hint: due, guideEnded: false }));
    }),
  );
  return writes;
}

/** A view with two tabs, each with the place of one occasion, as the page of a plant has them. */
function Tabs(props: { note: (occasion: string) => ReactNode }) {
  const [course, setCourse] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setCourse((c) => !c)}>
        Reiter wechseln
      </button>
      <div>{props.note(course ? "first_measurement" : "first_plant_saved")}</div>
    </>
  );
}

const view = (client: QueryClient) => (
  <QueryClientProvider client={client}>
    <MemoryRouter>
      <ContextHint api="http://api" token={token} applicable={APPLICABLE}>
        {(n) => <Tabs note={n} />}
      </ContextHint>
    </MemoryRouter>
  </QueryClientProvider>
);

const switchTab = () => userEvent.click(screen.getByRole("button", { name: "Reiter wechseln" }));

/** The answer is in the data layer and the view had the time to draw it. */
async function answered(client: QueryClient) {
  await waitFor(() => expect(client.getQueryData(hintsKey(APPLICABLE))).toBeDefined());
  await act(() => new Promise<void>((done) => setTimeout(done, 20)));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("US-ONB-07 · SG-STATE-02 a note shows only if its answer and its code are there when its place is first drawn (issue 3275)", () => {
  // The first test of the file: nothing has loaded the code of the note yet.
  it("US-ONB-07 the code arrives after the place was drawn: the note does not pop in, is not stored as shown, and shows from the next draw", async () => {
    const writes = server("first_plant_saved");
    const client = createQueryClient();
    client.setQueryData(hintsKey(APPLICABLE), { hint: "first_plant_saved", guideEnded: false });
    expect(HintNote.loaded()).toBeNull();
    const first = render(view(client));
    expect(note()).toBeNull();
    await act(() => HintNote.load());
    expect(note()).toBeNull();
    // The same view draws the place again: still the decision of its first draw.
    await switchTab();
    await switchTab();
    expect(note()).toBeNull();
    expect(writes).toEqual([]);
    first.unmount();
    render(view(client));
    expect(note()).not.toBeNull();
    await waitFor(() => expect(writes).toEqual(["/onboarding/hints/first_plant_saved"]));
  });

  it("US-ONB-07 the answer arrives after the place was drawn: the note does not pop in, is not stored as shown, and shows from the next draw", async () => {
    await HintNote.load();
    let release: () => void = () => undefined;
    const writes = server("first_plant_saved", new Promise<void>((r) => (release = r)));
    const client = createQueryClient();
    const first = render(view(client));
    release();
    await answered(client);
    expect(note()).toBeNull();
    await switchTab();
    await switchTab();
    expect(note()).toBeNull();
    expect(writes).toEqual([]);
    first.unmount();
    render(view(client));
    expect(note()).not.toBeNull();
  });

  it("US-ONB-07 a place that is drawn after answer and code arrived shows its note, also in a view that opened without them", async () => {
    await HintNote.load();
    server("first_measurement");
    const client = createQueryClient();
    render(view(client));
    await answered(client);
    expect(note()).toBeNull();
    await switchTab();
    expect(note()).not.toBeNull();
  });

  it("US-ONB-07 the code is requested together with the answer, also when the answer names no note", async () => {
    const load = vi.spyOn(HintNote, "load");
    let release: () => void = () => undefined;
    server(null, new Promise<void>((r) => (release = r)));
    render(view(createQueryClient()));
    await waitFor(() => expect(load).toHaveBeenCalled());
    load.mockClear();
    const early = prefetchHints(createQueryClient(), "http://api", token, APPLICABLE);
    expect(load).toHaveBeenCalled();
    release();
    await early;
  });
});
