// @vitest-environment jsdom
// US-QS-32, SG-FORM-06, issue 3467: "Standort setzen" under the care phase of a plant switches its page to the tab
// "Standort". With a typed treatment on "Pflege" it asks first. The whole Sammlung, with the real treatment form and the
// real phase row, which only the app wires into the page of a plant.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  discardInput,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import "../../../collection/specimens/tests/plants-test-helpers";
import { CollectionArea } from "../../destinations/collection-area/collection-area";

const CARD: SpecimenCard = {
  id: "4",
  name: "Aloe",
  speciesId: "a1",
  marker: null,
  speciesName: "Aloe vera",
  status: "plant",
  location: null,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-10-03",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
};
/** A care phase without a location: its row offers "Standort setzen". */
const PHASE = {
  specimenId: "4",
  name: "Aloe",
  marker: null,
  speciesName: "Aloe vera",
  speciesId: "a1",
  phase: "dormancy",
  locationId: null,
  targetLocationId: null,
  nextChange: { date: "2027-03-16", phase: "growth", days: 74 },
  photo: null,
};

const answer = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const server = vi.fn<typeof fetch>(async (url) => {
  const u = new URL(String(url));
  const own = answerCardRead(u, [CARD]);
  if (own) return own;
  if (u.pathname === "/locations") return answer(200, { locations: [] });
  if (u.pathname === "/care-phases") return answer(200, { phases: [PHASE] });
  if (u.pathname === "/specimens/distribution") return answer(200, EMPTY_DISTRIBUTION);
  if (u.pathname.startsWith("/treatments")) return answer(200, { treatments: [] });
  if (u.pathname === "/specimens/archived") return answer(200, { archived: [] });
  return answer(404, {});
});

const CARE = "/collection/plant/4?tab=pflege";
const LOCATION = "/collection/plant/4?tab=standort";
const where = () => window.location.pathname + window.location.search;
const SLOW = { timeout: 10_000 };

/** The page of the plant on "Pflege", as a copied link opens it. */
async function openCare() {
  window.history.replaceState(null, "", CARE);
  render(
    <TransitionRouter>
      <AnnouncerProvider>
        <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
      </AnnouncerProvider>
    </TransitionRouter>,
  );
  await screen.findByRole("button", { name: "Behandlung planen" }, SLOW);
  return screen.findByRole("button", { name: "Standort setzen: Aloe" }, SLOW);
}

/** Opens "Behandlung planen" and types a reason. */
async function typeReason() {
  await userEvent.click(screen.getByRole("button", { name: "Behandlung planen" }));
  const reason = screen.getByRole<HTMLInputElement>("textbox", { name: "Grund" });
  await userEvent.type(reason, "Läuse");
  return reason;
}

beforeAll(async () => {
  Element.prototype.scrollIntoView ??= () => undefined;
  await Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../care/plant-detail/plant-care/plant-care"),
  ]);
}, 30_000);

beforeEach(() => {
  setViewportWidth(360);
  window.localStorage.clear();
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", server);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// The whole area with its lazy pages renders here, which takes longer than a part of it.
describe(
  "US-QS-32 · SG-FORM-06 'Standort setzen' under the care phase",
  { timeout: 20_000 },
  () => {
    it("US-QS-32 · issue 3467 asks with a typed treatment, keeps it, and opens 'Standort' after a discard", async () => {
      const locate = await openCare();
      const reason = await typeReason();
      await userEvent.click(locate);
      const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
      await userEvent.click(within(dialog).getByRole("button", { name: "Weiter bearbeiten" }));
      await waitFor(() => expect(question()).toBeNull());
      expect(where()).toBe(CARE);
      expect(reason.isConnected).toBe(true);
      expect(reason.value).toBe("Läuse");
      // The focus returns to the control that was used (WCAG 2.4.3).
      await waitFor(() => expect(document.activeElement).toBe(locate));
      await userEvent.click(locate);
      await discardInput();
      await waitFor(() => expect(where()).toBe(LOCATION));
    });

    it("US-QS-32 · issue 3467 asks nothing with no typed input", async () => {
      await userEvent.click(await openCare());
      await waitFor(() => expect(where()).toBe(LOCATION));
      expect(question()).toBeNull();
    });
  },
);
