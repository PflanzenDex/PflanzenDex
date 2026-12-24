// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { UNKNOWN_SHEET_HOLD_MS } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-host";
import { UnlocksProvider } from "../model/unlocks/unlocks";
import { LockNotices } from "./lock-pages";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const entry = (id: string, state: "open" | "locked") => ({
  id,
  state,
  announced: true,
  reasons: state === "locked" ? [{ kind: "specimens", needed: 5, have: 2 }] : [],
  ways: state === "locked" ? [{ kind: "add_specimens", missing: 3 }] : [],
  mayUnlockNow: state === "locked",
});

/** A destination with a frame and no layer at all, under the lock states of the account, at the address `at`. */
function renderAt(at: string, functions: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => response(200, { functions })),
  );
  return render(
    <MemoryRouter initialEntries={[at]}>
      <UnlocksProvider api="http://api.test" token={async () => "tok"}>
        <LockNotices>
          <LayerHost>
            <h1>Heute</h1>
          </LayerHost>
        </LockNotices>
      </UnlocksProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-ONB-05 · US-QS-32 the layer address of a locked function shows its lock line (F-0103, SG-STATE-04)", () => {
  it("US-ONB-05 · US-QS-32 ?sheet=swapping of a locked function says what it does, what opens it, and leads to its lock page", async () => {
    renderAt("/today?sheet=swapping", [entry("swapping", "locked")]);
    const link = await screen.findByRole(
      "link",
      { name: "Jetzt freischalten" },
      { timeout: UNKNOWN_SHEET_HOLD_MS + 3000 },
    );
    expect(link.getAttribute("href")).toBe("/unlock/swapping");
    expect(
      screen.getByRole("heading", { name: "Tauschbörse: lege noch 3 Pflanzen an" }),
    ).toBeTruthy();
    expect(screen.getByText("Tausche Pflanzen und Stecklinge mit deinen Freunden.")).toBeTruthy();
    expect(screen.queryByText("Diese Ansicht gibt es nicht")).toBeNull();
  }, 15_000);

  it("US-ONB-05 · US-QS-32 ?sheet=news (Neu bei Freunden) while Freunde is locked shows the lock line of Freunde and leads to its lock page (F-0103)", async () => {
    renderAt("/today?sheet=news", [entry("friends", "locked")]);
    const link = await screen.findByRole(
      "link",
      { name: "Jetzt freischalten" },
      { timeout: UNKNOWN_SHEET_HOLD_MS + 3000 },
    );
    expect(link.getAttribute("href")).toBe("/unlock/friends");
    expect(screen.getByRole("heading", { name: "Freunde: lege noch 3 Pflanzen an" })).toBeTruthy();
    expect(
      screen.getByText("Lade Freunde ein und sieh, was sie dir freigegeben haben."),
    ).toBeTruthy();
    expect(screen.queryByText("Diese Ansicht gibt es nicht")).toBeNull();
  }, 15_000);

  it("US-ONB-05 · US-QS-32 ?sheet=news once Freunde is open is an unknown address with the plain notice", async () => {
    renderAt("/today?sheet=news", [entry("friends", "open")]);
    expect(
      await screen.findByRole(
        "heading",
        { name: "Diese Ansicht gibt es nicht" },
        { timeout: UNKNOWN_SHEET_HOLD_MS + 3000 },
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Jetzt freischalten" })).toBeNull();
  }, 15_000);

  it("US-ONB-05 · FR-ONB-04 the address of a usable part shows no lock line while the registry stages it (F-0099)", async () => {
    renderAt("/today?sheet=anniversaries", [entry("anniversaries", "locked")]);
    expect(
      await screen.findByRole(
        "heading",
        { name: "Diese Ansicht gibt es nicht" },
        { timeout: UNKNOWN_SHEET_HOLD_MS + 3000 },
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Jetzt freischalten" })).toBeNull();
  }, 15_000);

  it("US-ONB-05 · US-QS-32 the same address of an open function is an unknown address with the plain notice", async () => {
    renderAt("/today?sheet=swapping", [entry("swapping", "open")]);
    expect(
      await screen.findByRole(
        "heading",
        { name: "Diese Ansicht gibt es nicht" },
        { timeout: UNKNOWN_SHEET_HOLD_MS + 3000 },
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Jetzt freischalten" })).toBeNull();
  }, 15_000);
});

/** The address the router shows and the state of its entry. */
let shown: { pathname: string; state: unknown } | null = null;
function Entry() {
  const { pathname, state } = useLocation();
  shown = { pathname, state: state as unknown };
  return null;
}

describe("US-QS-32 the way from a lock line to the lock page (issue 1949, Q-161)", () => {
  it("US-QS-32 the link to the lock page names the address it was opened from, the layer included", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, { functions: [entry("swapping", "locked")] })),
    );
    render(
      <MemoryRouter initialEntries={["/today?sheet=swapping"]}>
        <Entry />
        <UnlocksProvider api="http://api.test" token={async () => "tok"}>
          <LockNotices>
            <LayerHost>
              <h1>Heute</h1>
            </LayerHost>
          </LockNotices>
        </UnlocksProvider>
      </MemoryRouter>,
    );
    const link = await screen.findByRole(
      "link",
      { name: "Jetzt freischalten" },
      { timeout: UNKNOWN_SHEET_HOLD_MS + 3000 },
    );
    fireEvent.click(link);
    expect(shown?.pathname).toBe("/unlock/swapping");
    expect(shown?.state).toEqual({ pagePushed: true, lockOrigin: "/today?sheet=swapping" });
  }, 15_000);
});
