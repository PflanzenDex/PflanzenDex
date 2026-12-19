// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  expectTitleInBar,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { PotLabelPage } from "./pot-label-page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BACK = "Zurück zur Sammlung";

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const specimen = (over: Record<string, unknown> = {}) => ({
  id: "e1",
  speciesId: "s1",
  name: "Aloe vera",
  marker: null,
  locationId: null,
  status: "plant",
  caughtAt: null,
  createdAt: null,
  archivedAt: null,
  archivedReason: null,
  measurements: [],
  treatments: [],
  ...over,
});

/** The server of the label: the specimen answers as `reply` says, and the fertilizing line has nothing logged. */
function serve(reply: () => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      new URL(String(url)).pathname.endsWith("/fertilizing")
        ? answer(200, { lastFertilizedOn: null })
        : reply(),
    ),
  );
}

const notFound = () =>
  answer(404, { error: { code: "specimen.not_found", text: "Diese Pflanze gibt es nicht." } });

function Address() {
  const at = useLocation();
  return <p data-testid="address">{`${at.pathname}${at.search}`}</p>;
}

const label = (id: string) =>
  renderInTopBar(
    <Routes>
      <Route
        path="/label/:id"
        element={<PotLabelPage api="http://api" token={async () => "tok"} />}
      />
      <Route path="/collection" element={<Address />} />
    </Routes>,
    `/label/${id}`,
  );

describe("US-QS-32 · SG-HEAD-01 the pot label puts its title into the top bar", () => {
  it('US-QS-32 below lg a label without a plant has the one h1 "Etikett" in the bar, and the state\'s title is a section', async () => {
    serve(notFound);
    label("unbekannt");
    await screen.findByRole("heading", { level: 2, name: "Etikett ohne Pflanze" });
    expectTitleInBar("Etikett");
  });
});

describe("US-QS-32 · SG-HEAD-04 the pot label has the chevron back to the Sammlung in every state", () => {
  it("US-QS-32 a label without a plant has the chevron 'Zurück zur Sammlung' beside its title in the bar", async () => {
    serve(notFound);
    label("unbekannt");
    await screen.findByRole("heading", { level: 2, name: "Etikett ohne Pflanze" });
    expectTitleInBar("Etikett", BACK);
  });

  it("US-QS-32 the plant with its quick actions has the chevron beside the plant's name, and no other back control", async () => {
    serve(() => answer(200, specimen()));
    label("e1");
    await screen.findByRole("button", { name: "Gegossen" });
    expectTitleInBar("Aloe vera", BACK);
    expect(screen.getAllByRole("button", { name: BACK })).toHaveLength(1);
  });

  it("US-QS-32 an archived plant has the chevron beside its name", async () => {
    serve(() => answer(200, specimen({ status: "archived", archivedAt: "2026-10-01" })));
    label("e1");
    await screen.findByRole("button", { name: "Pflanze wiederherstellen" });
    expectTitleInBar("Aloe vera", BACK);
  });

  it("US-QS-32 a label that fails to load keeps the chevron next to its heading and the way to try again", async () => {
    serve(() => answer(500, { error: { code: "server.error", text: "x" } }));
    label("e1");
    await screen.findByRole("button", { name: "Erneut versuchen" });
    expectTitleInBar("Pflanze", BACK);
  });

  it("US-QS-32 a scanned label opens with no entry of the app below, so the chevron replaces it by the plants of the Sammlung", async () => {
    serve(() => answer(200, specimen()));
    label("e1");
    await userEvent.click(await screen.findByRole("button", { name: BACK }));
    expect((await screen.findByTestId("address")).textContent).toBe("/collection?view=plants");
  });
});
