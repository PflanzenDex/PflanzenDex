// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { RESUME_PLACE } from "@/shared/platform/routing/scroll-memory/tab-places";
import type { LightLocation } from "../../shared/light-api/light-api";
import { LightView, type LightActions } from "./light-view";

const nothing = async () => null;
const actions: LightActions = {
  zoneCreate: nothing,
  zoneUpdate: nothing,
  zoneDelete: nothing,
  zoneRestore: nothing,
  defaults: nothing,
  locationCreate: nothing,
  locationUpdate: nothing,
  locationDelete: nothing,
  locationRestore: nothing,
  locationUsers: async () => ({ ok: true, value: [] }),
  zoneUsers: async () => ({ ok: true, value: [] }),
  zoneDerive: async () => ({ ok: true, value: { kind: "unknown", reason: "no_need" } }),
};
const zone = {
  id: "z1",
  name: "Zone 2",
  luxCeiling: 15000,
  ppfd: 300,
  sortOrder: 2,
  daylight: false,
};
const balcony: LightLocation = { id: "s1", name: "Balkon", lightZoneId: "z1", kind: "outdoor" };

const PLAIN = "/collection?view=plants&manage=locations";
const AT_LOCATIONS = `${PLAIN}&list=locations`;

/** A start page with a way to the management, and one way to new data, as a refetch brings it. */
function App({ to, state }: { to: string; state: object | undefined }) {
  const [locations, setLocations] = useState([balcony]);
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => void navigate(to, { state })}>
        go
      </button>
      <button type="button" onClick={() => void navigate("/start")}>
        leave
      </button>
      <button type="button" onClick={() => void navigate(-1)}>
        back
      </button>
      <button
        type="button"
        onClick={() => setLocations((now) => [...now, { ...balcony, id: "s2", name: "Bad" }])}
      >
        new data
      </button>
      <LayerHost>
        <Routes>
          <Route path="/start" element={<p>start</p>} />
          <Route
            path="/collection"
            element={<LightView data={{ zones: [zone], locations }} actions={actions} />}
          />
        </Routes>
      </LayerHost>
    </>
  );
}

const open = (entry: string, to = AT_LOCATIONS, state?: object) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <App to={to} state={state} />
    </MemoryRouter>,
  );

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const frame = () => new Promise((done) => requestAnimationFrame(() => done(undefined)));
const heading = (name: RegExp) => screen.getByRole("heading", { level: 2, name });
const locationsSection = () => screen.getByRole("region", { name: /^Standorte/ });

const scrolled = vi.fn();

beforeEach(() => {
  // jsdom does not scroll: the stub records which element was scrolled into view.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled(this);
  };
});

afterEach(() => {
  cleanup();
  scrolled.mockClear();
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

describe("US-QS-19 · US-QS-14 the address with list=locations opens the page at the section Standorte (issue 2212)", () => {
  it("US-QS-19 a way inside the app arrives at the section and its heading has the focus", async () => {
    open("/start");
    await press("go");
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith(locationsSection()));
    await waitFor(() => expect(document.activeElement).toBe(heading(/^Standorte/)));
  });

  it("US-QS-19 without the parameter the page starts at the top and no heading takes the focus", async () => {
    open("/start", PLAIN);
    await press("go");
    await frame();
    expect(scrolled).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(heading(/^Standorte/));
  });

  it("US-QS-19 an address opened directly scrolls to the section and leaves the focus alone (US-QS-08)", async () => {
    open(AT_LOCATIONS);
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith(locationsSection()));
    expect(document.activeElement).toBe(document.body);
  });

  it("US-QS-19 · US-QS-14 new data, a closed sheet and Back do not move the page again", async () => {
    open("/start");
    await press("go");
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));

    await press("new data");
    expect(within(locationsSection()).getByRole("button", { name: /^Bad/ })).toBeTruthy();
    await press("Standort anlegen");
    const dialog = await screen.findByRole("dialog", { name: "Neuer Standort" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await press("leave");
    await press("back");
    await frame();

    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(locationsSection()).toBeTruthy();
  });

  it("US-QS-19 · US-QS-14 a return to the tab keeps the place it left, it does not jump to the section", async () => {
    open("/start", AT_LOCATIONS, { [RESUME_PLACE]: true });
    await press("go");
    await frame();
    expect(scrolled).not.toHaveBeenCalled();
  });
});
