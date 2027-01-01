// @vitest-environment jsdom
// US-BEH-01, SG-FORM-06, issue 3476: "Planen abbrechen" on the tab "Pflege" of a plant closes the inline treatment form. With
// typed input it asks "Eingabe verwerfen?" first. The whole Sammlung, so the real guard of the plant page (the walk) and the
// real form of "Pflege" are in place, which only the app wires into the page of a plant.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  discardInput,
  keepEditing,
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
const PLANNED = {
  id: "t1",
  specimenId: "4",
  specimenName: "Aloe",
  reason: "Läuse",
  agent: null,
  date: "2026-12-01",
  doneAt: null,
};

const answer = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const server = vi.fn<typeof fetch>(async (url, init) => {
  const u = new URL(String(url));
  const own = answerCardRead(u, [CARD]);
  if (own) return own;
  if (u.pathname === "/locations") return answer(200, { locations: [] });
  if (u.pathname === "/care-phases") return answer(200, { phases: [] });
  if (u.pathname === "/specimens/distribution") return answer(200, EMPTY_DISTRIBUTION);
  if (u.pathname === "/treatments" && init?.method === "POST")
    return answer(201, { treatments: [PLANNED] });
  if (u.pathname.startsWith("/treatments")) return answer(200, { treatments: [] });
  if (u.pathname === "/specimens/archived") return answer(200, { archived: [] });
  return answer(404, {});
});

const SLOW = { timeout: 10_000 };

/** The page of the plant on "Pflege", as a copied link opens it. */
async function openCare() {
  window.history.replaceState(null, "", "/collection/plant/4?tab=pflege");
  render(
    <TransitionRouter>
      <AnnouncerProvider>
        <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
      </AnnouncerProvider>
    </TransitionRouter>,
  );
  await screen.findByRole("button", { name: "Behandlung planen" }, SLOW);
}

const toggle = (name: "Behandlung planen" | "Planen abbrechen") =>
  screen.getByRole("button", { name });
const reasonField = () => screen.queryByRole<HTMLInputElement>("textbox", { name: "Grund" });

/** Opens "Behandlung planen" and types a reason. */
async function typeReason() {
  await userEvent.click(toggle("Behandlung planen"));
  const reason = screen.getByRole<HTMLInputElement>("textbox", { name: "Grund" });
  await userEvent.type(reason, "Läuse");
  return reason;
}

/** The form is gone, the button offers to plan again and holds the focus (WCAG 2.4.3). */
async function expectClosed() {
  await waitFor(() => expect(reasonField()).toBeNull());
  const button = toggle("Behandlung planen");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await waitFor(() => expect(document.activeElement).toBe(button));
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
describe("US-BEH-01 · SG-FORM-06 'Planen abbrechen' on the plant page", { timeout: 20_000 }, () => {
  it("US-BEH-01 · SG-FORM-06 closes an untouched form at once, with no question", async () => {
    await openCare();
    await userEvent.click(toggle("Behandlung planen"));
    await userEvent.click(toggle("Planen abbrechen"));
    expect(question()).toBeNull();
    await expectClosed();
  });

  it("US-BEH-01 · SG-FORM-06 asks with a typed reason, and 'Weiter bearbeiten' keeps input and focus", async () => {
    await openCare();
    const reason = await typeReason();
    await userEvent.click(toggle("Planen abbrechen"));
    await keepEditing(reason, "Läuse");
    expect(toggle("Planen abbrechen").getAttribute("aria-expanded")).toBe("true");
    // By keyboard the focus was on the button, so it goes back there.
    toggle("Planen abbrechen").focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(question()).not.toBeNull());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(question()).toBeNull());
    expect(reason.value).toBe("Läuse");
    await waitFor(() => expect(document.activeElement).toBe(toggle("Planen abbrechen")));
  });

  it("US-BEH-01 · SG-FORM-06 'Eingabe verwerfen' closes the form and leaves the focus on the button", async () => {
    await openCare();
    await typeReason();
    await userEvent.click(toggle("Planen abbrechen"));
    await discardInput();
    await expectClosed();
    // The reason is gone for good: the form opens empty and closes without a question.
    await userEvent.click(toggle("Behandlung planen"));
    expect(reasonField()?.value).toBe("");
    await userEvent.click(toggle("Planen abbrechen"));
    expect(question()).toBeNull();
    await expectClosed();
  });

  it("US-BEH-01 · SG-FORM-06 asks nothing after a successful save", async () => {
    await openCare();
    await typeReason();
    await userEvent.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    await waitFor(() => expect(reasonField()).toBeNull());
    expect(question()).toBeNull();
    await userEvent.click(toggle("Behandlung planen"));
    await userEvent.click(toggle("Planen abbrechen"));
    expect(question()).toBeNull();
    await expectClosed();
  });
});
