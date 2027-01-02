// @vitest-environment jsdom
import { ERROR_TEXTS, type ReviewEntry } from "@pflanzendex/core";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { hasOwnBorder, isFilled, isPlain, isTinted } from "@/shared/ui/button.roles";
import { FIELD_LABELS } from "../../shared/proposal-fields";
import { ReviewPage } from "../review-page/review-page";
import {
  Address,
  NOW,
  address,
  decidedEntry,
  decidedList,
  entry,
  list,
  response,
  server,
  species,
  token,
} from "../review.test-helpers";
import { ReviewCasePage } from "./review-case";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

/** The case page at `/review/:caseId` beside the list it leads back to. */
const show = (at = "/review/c1", operator = false) =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route
          path="/review"
          element={<ReviewPage api="http://api" token={token} now={() => NOW} />}
        />
        <Route
          path="/review/:caseId"
          element={
            <ReviewCasePage api="http://api" token={token} operator={operator} now={() => NOW} />
          }
        />
      </Routes>
      <Address />
    </MemoryRouter>,
  );

const section = (name: string) => screen.getByRole("region", { name });
/** The value of a labelled fact of the case: the `dd` after the `dt` of its label. */
const valueOf = (label: string): string | null =>
  screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent ?? null;
const ALBICANS = "Echeveria elegans 'Albicans'";
const similar = [{ id: "t1", latinName: ALBICANS, matchedOn: "Echeveria elegans" }];
const mergeWith = `Mit „${ALBICANS}“ zusammenführen`;

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-10 the review case is one page", () => {
  it("US-BES-10 a case is one scrolling page: Angaben, Beschreibung and Entscheiden in this order, no tabs, one h1", async () => {
    server(list([entry()]));
    show();
    await screen.findByRole("region", { name: "Entscheiden" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Angaben",
      "Beschreibung",
      "Entscheiden",
    ]);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest(".bg-card")).toBeNull();
  });

  it("US-BES-10 the name of the species is the first line of the page, in italics", async () => {
    server(list([entry()]));
    show();
    const name = await screen.findByText("Echeveria elegans", { selector: "i" });
    expect(name.closest("p")).toBeTruthy();
  });

  it("US-BES-10 Freigeben is the one filled button and stands in Entscheiden next to Zurückweisen", async () => {
    server(list([entry()]));
    show();
    const decide = await screen.findByRole("region", { name: "Entscheiden" });
    expect(within(decide).getByRole("button", { name: "Freigeben" })).toBeTruthy();
    expect(within(decide).getByRole("button", { name: "Zurückweisen" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Freigeben" })).toHaveLength(1);
  });

  it("US-BES-10 every filled field of the proposal shows; an empty optional field does not", async () => {
    server(
      list([
        entry({}, "proposal", "c1", {
          germanName: "Echeverie",
          locationHint: "Hell, Südfenster",
          wateringHint: null,
          botanicalStory: "Aus Mexiko.",
          synonyms: ["Echeveria agavoides"],
        }),
      ]),
    );
    show();
    await screen.findByRole("region", { name: "Entscheiden" });
    const facts = section("Angaben");
    const texts = section("Beschreibung");
    expect(valueOf(FIELD_LABELS.germanName)).toBe("Echeverie");
    expect(within(facts).getByText(FIELD_LABELS.germanName, { selector: "dt" })).toBeTruthy();
    expect(within(texts).getByText(FIELD_LABELS.locationHint, { selector: "dt" })).toBeTruthy();
    expect(valueOf(FIELD_LABELS.locationHint)).toBe("Hell, Südfenster");
    expect(valueOf(FIELD_LABELS.botanicalStory)).toBe("Aus Mexiko.");
    expect(valueOf(FIELD_LABELS.synonyms)).toContain("Echeveria agavoides");
    expect(screen.queryByText(FIELD_LABELS.wateringHint, { selector: "dt" })).toBeNull();
    expect(screen.queryByText(FIELD_LABELS.englishName, { selector: "dt" })).toBeNull();
  });

  it("US-BES-10 · P-08 an empty required field shows its label with unbekannt", async () => {
    server(
      list([
        entry({}, "proposal", "c1", { lightDemandLux: null, etiolationSigns: "", source: null }),
      ]),
    );
    show();
    await screen.findByRole("region", { name: "Entscheiden" });
    expect(valueOf(FIELD_LABELS.lightDemandLux)).toBe("unbekannt");
    expect(valueOf(FIELD_LABELS.etiolationSigns)).toBe("unbekannt");
    expect(valueOf(FIELD_LABELS.source)).toBe("unbekannt");
    expect(within(section("Angaben")).getByText(FIELD_LABELS.lightDemandLux)).toBeTruthy();
  });

  it("US-BES-10 each fact shows once: a field is not repeated in another section (Q14)", async () => {
    server(list([entry({}, "proposal", "c1", { germanName: "Echeverie" })]));
    show();
    await screen.findByRole("region", { name: "Entscheiden" });
    expect(screen.getAllByText("Echeverie")).toHaveLength(1);
    expect(screen.getAllByText(FIELD_LABELS.etiolationSigns, { selector: "dt" })).toHaveLength(1);
  });

  it("US-BES-10 the case shows the kind, the age and the AI marking", async () => {
    server(list([entry({ aiCreated: true })]));
    show();
    expect(await screen.findByText(/Nutzervorschlag/)).toBeTruthy();
    expect(screen.getByText(/vor 3 Tagen/)).toBeTruthy();
    expect(screen.getByText(/KI-erstellt, noch nicht geprüft/)).toBeTruthy();
  });

  it("US-QS-32 · SG-COLOR-04 the AI marking is a neutral badge: it is no deviation (issue 2149)", async () => {
    server(list([entry({ aiCreated: true })]));
    show();
    const badge = await screen.findByText(/KI-erstellt, noch nicht geprüft/);
    expect(badge.className).not.toMatch(/warning|destructive/);
  });
});

describe("US-BES-10 readiness and approval", () => {
  it("US-BES-10 · Q-163 an unknown light demand blocks Freigeben and the readiness box names the missing value", async () => {
    server(
      list([
        entry({ issues: [{ field: "lightDemandLux", reason: "missing" }] }, "proposal", "c1", {
          lightDemandLux: null,
        }),
      ]),
    );
    show();
    const decide = await screen.findByRole("region", { name: "Entscheiden" });
    const approve = within(decide).getByRole("button", { name: "Freigeben" });
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    const box = document.getElementById(approve.getAttribute("aria-describedby") ?? "");
    expect(box?.textContent).toContain("Freigabe noch nicht möglich");
    expect(box?.textContent).toContain(`${FIELD_LABELS.lightDemandLux} fehlt`);
    expect(decide.contains(box)).toBe(true);
  });

  it("US-BES-10 each missing value is named, one line each (P-09)", async () => {
    server(
      list([
        entry(
          {
            issues: [
              { field: "etiolationSigns", reason: "missing" },
              { field: "growthMeasure", reason: "missing" },
              { field: "source", reason: "source_missing" },
            ],
          },
          "proposal",
          "c1",
          { etiolationSigns: "", growthMeasure: "", source: null },
        ),
      ]),
    );
    show();
    const decide = await screen.findByRole("region", { name: "Entscheiden" });
    const lines = within(decide)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(lines).toEqual([
      `${FIELD_LABELS.etiolationSigns} fehlt`,
      `${FIELD_LABELS.growthMeasure} fehlt`,
      "Quelle fehlt (Pflicht für Lichtbedarf und Ruhephase)",
    ]);
  });

  it("US-BES-10 a complete proposal says it is ready and Freigeben is enabled", async () => {
    server(list([entry()]));
    show();
    const decide = await screen.findByRole("region", { name: "Entscheiden" });
    const approve = within(decide).getByRole("button", { name: "Freigeben" });
    expect((approve as HTMLButtonElement).disabled).toBe(false);
    expect(within(decide).getByText(/Alle Pflichtangaben sind da/)).toBeTruthy();
  });

  it("US-BES-10 a name that is approved already blocks Freigeben and offers the merge in Entscheiden", async () => {
    server(list([entry({ issues: [{ field: "latinName", reason: "name_approved" }], similar })]));
    show();
    const decide = await screen.findByRole("region", { name: "Entscheiden" });
    const approve = within(decide).getByRole("button", { name: "Freigeben" });
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    expect(within(decide).getByText(/Name schon freigegeben/)).toBeTruthy();
    expect(within(decide).getByRole("button", { name: mergeWith })).toBeTruthy();
  });

  it("US-BES-10 a near spelling shows Ähnlich with the difference and offers the merge; Freigeben stays enabled", async () => {
    server(
      list([
        entry(
          { nearSpelling: [{ id: "n1", latinName: "Echeveria elegance", distance: 2 }] },
          "proposal",
          "c1",
        ),
      ]),
    );
    show();
    const decide = await screen.findByRole("region", { name: "Entscheiden" });
    const hint = within(decide).getByText(/^Ähnlich:/);
    expect(hint.textContent).toContain("Echeveria elegance");
    expect(hint.textContent).toMatch(/2\sZeichen anders/);
    expect(within(hint).getByText("ce").tagName).toBe("STRONG");
    expect(
      (within(decide).getByRole("button", { name: "Freigeben" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      within(decide).getByRole("button", { name: "Mit „Echeveria elegance“ zusammenführen" }),
    ).toBeTruthy();
  });

  it("US-BES-10 SG-BTN-01 the merge is tinted, Zurückweisen plain, Freigeben the one filled button", async () => {
    server(list([entry({ similar })]));
    show();
    const decide = await screen.findByRole("region", { name: "Entscheiden" });
    const merge = within(decide).getByRole("button", { name: mergeWith });
    const reject = within(decide).getByRole("button", { name: "Zurückweisen" });
    expect(isTinted(merge)).toBe(true);
    expect(hasOwnBorder(merge)).toBe(false);
    expect(isPlain(reject)).toBe(true);
    expect(hasOwnBorder(reject)).toBe(false);
    const filled = within(decide)
      .getAllByRole("button")
      .filter((b) => isFilled(b));
    expect(filled.map((b) => b.textContent)).toEqual(["Freigeben"]);
  });
});

describe("US-BES-10 the decisions of one page", () => {
  it("US-BES-10 approving sends one write with an Idempotency-Key and leads back to the list, which says where the case went", async () => {
    const { posts } = server(list([entry()]));
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Freigeben" }));
    expect(await screen.findByText(/Vorschlag freigegeben/)).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ path: "/review/c1/decide", body: { status: "reviewed" } });
    expect(posts[0]?.key).toBeTruthy();
    expect(address()).toBe("/review");
    expect(await screen.findByText("Keine offenen Vorschläge")).toBeTruthy();
  });

  it("US-BES-10 rejecting needs a reason and sends it", async () => {
    const { posts } = server(list([entry()]));
    const user = userEvent.setup();
    show();
    const reject = await screen.findByRole("button", { name: "Zurückweisen" });
    expect((reject as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText("Grund für die Zurückweisung"), "  Quelle fehlt ");
    await user.click(reject);
    expect(await screen.findByText(/Vorschlag zurückgewiesen/)).toBeTruthy();
    expect(posts[0]).toMatchObject({
      path: "/review/c1/decide",
      body: { status: "rejected", reason: "Quelle fehlt" },
    });
  });

  it("US-BES-10 a merge result names what moved and what was kept (P-10)", async () => {
    const { posts } = server(list([entry({ similar })]), () =>
      response(200, {
        reviewCase: {},
        moved: [
          { kind: "specimen", moved: 2, kept: 0 },
          { kind: "care_profile", moved: 0, kept: 1 },
        ],
      }),
    );
    const user = userEvent.setup();
    show();
    expect(await screen.findByText(/Mögliche Dublette/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: mergeWith }));
    const status = await screen.findByText(/Vorschlag zusammengeführt/);
    expect(status.textContent).toContain("zusammengeführt");
    expect(status.textContent).toContain("2 Pflanzen übernommen");
    expect(status.textContent).toContain("1 Pflegeprofil nicht übernommen");
    expect(posts[0]).toMatchObject({ path: "/review/c1/merge", body: { targetSpeciesId: "t1" } });
  });

  it("US-BES-10 · US-QS-32 · SG-STATE-03 a refusal stays on the page under the error mark with the German text of its code", async () => {
    server(list([entry()]), () =>
      response(409, { error: { code: "review.approval_incomplete", text: "Nicht vollständig." } }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Freigeben" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_TEXTS["review.approval_incomplete"]);
    expect(hasErrorMark(alert)).toBe(true);
    expect(address()).toBe("/review/c1");
  });
});

describe("US-BES-10 other states of the case page", () => {
  it("US-BES-10 an entry without content is named as such (P-08)", async () => {
    server(list([entry({ species: null })]));
    show();
    expect(await screen.findByText(/Inhalt dieses Vorschlags ist nicht verfügbar/)).toBeTruthy();
    expect(screen.getByText("Name unbekannt")).toBeTruthy();
  });

  it("US-BES-10 an operator batch shows its facts and texts in the same sections and no decision to a keeper", async () => {
    server(list([entry({}, "curated", "b1", { latinName: "Haworthia fasciata" })], 0));
    show("/review/b1");
    await screen.findByRole("region", { name: "Angaben" });
    expect(screen.getByText(/Betreiber-Charge/)).toBeTruthy();
    expect(within(section("Beschreibung")).getByText(FIELD_LABELS.etiolationSigns)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Entscheiden" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Freigeben" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Freigabe zurücknehmen" })).toBeNull();
  });

  it("US-BES-10 a case that does not exist says so and leads back to the list (P-09, P-10)", async () => {
    server(list([]), undefined, decidedList([]));
    const user = userEvent.setup();
    show("/review/none");
    expect(await screen.findByText("Prüffall nicht gefunden")).toBeTruthy();
    await user.click(screen.getByRole("link", { name: "Zur Prüfliste" }));
    expect(address()).toBe("/review");
  });

  it("US-BES-10 a plant keeper gets the server's refusal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response(403, { error: { code: "access.denied", text: "Darauf hast du keinen Zugriff." } }),
      ),
    );
    show();
    expect(await screen.findByText(/keinen Zugriff/)).toBeTruthy();
  });

  it("US-BES-10 the way back leads to the Prüfliste by name (SG-NAV-05)", async () => {
    server(list([entry()]));
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Zurück zur Prüfliste" }));
    expect(address()).toBe("/review");
  });
});

describe("US-BES-10 a decided case", () => {
  const approved = decidedEntry({ id: "d1", decision: "approved", latinName: "Aloe vera" });

  it("US-BES-10 shows the Latin name, the decision, its day and the reason; no decision buttons", async () => {
    server(
      list([], 0),
      undefined,
      decidedList([
        decidedEntry({
          id: "d2",
          decision: "rejected",
          latinName: "Aloe falsa",
          reason: "Quelle fehlt.",
        }),
      ]),
    );
    show("/review/d2");
    expect(await screen.findByText("Aloe falsa", { selector: "i" })).toBeTruthy();
    expect(screen.getByText(/Zurückgewiesen · 09\.10\.2026/)).toBeTruthy();
    expect(screen.getByText("Quelle fehlt.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Freigeben" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Freigabe zurücknehmen" })).toBeNull();
  });

  it("US-BES-10 a merged case names the species it went into", async () => {
    server(
      list([], 0),
      undefined,
      decidedList([
        decidedEntry({
          id: "d3",
          decision: "merged",
          latinName: "Aloe vera",
          mergedInto: "Aloe barbadensis",
        }),
      ]),
    );
    show("/review/d3");
    expect(
      await screen.findByText(/Zusammengeführt mit Aloe barbadensis · 09\.10\.2026/),
    ).toBeTruthy();
  });

  it("US-BES-10 a keeper's rejected case without a name says Name unbekannt (P-08)", async () => {
    server(
      list([], 0),
      undefined,
      decidedList([
        decidedEntry({ id: "d4", decision: "rejected", latinName: null, reason: "Doppelt." }),
      ]),
    );
    show("/review/d4");
    expect(await screen.findByText("Name unbekannt")).toBeTruthy();
  });

  it("US-BES-10 an operator takes an approval back with a reason", async () => {
    const { posts } = server(list([], 0), undefined, decidedList([approved]));
    const user = userEvent.setup();
    show("/review/d1", true);
    const back = await screen.findByRole("button", { name: "Freigabe zurücknehmen" });
    expect((back as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText("Grund für die Rücknahme"), "  Falsche Art ");
    expect(isPlain(back)).toBe(true);
    await user.click(back);
    expect(await screen.findByText(/Freigabe zurückgenommen/)).toBeTruthy();
    expect(posts[0]).toMatchObject({
      path: "/review/d1/take-back",
      body: { reason: "Falsche Art" },
    });
    expect(posts[0]?.key).toBeTruthy();
    expect(address()).toBe("/review");
  });

  it("US-BES-10 a keeper without the operator role is not offered the take-back", async () => {
    server(list([], 0), undefined, decidedList([approved]));
    show("/review/d1", false);
    await screen.findByText(/Freigegeben · 09\.10\.2026/);
    expect(screen.queryByRole("button", { name: "Freigabe zurücknehmen" })).toBeNull();
    expect(screen.queryByLabelText("Grund für die Rücknahme")).toBeNull();
  });

  it("US-BES-10 an operator batch is taken back on its case too", async () => {
    const { posts } = server(
      list([entry({}, "curated", "b1", { latinName: "Haworthia fasciata" })], 0),
    );
    const user = userEvent.setup();
    show("/review/b1", true);
    await user.type(await screen.findByLabelText("Grund für die Rücknahme"), "Falsche Charge");
    await user.click(screen.getByRole("button", { name: "Freigabe zurücknehmen" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ path: "/review/b1/take-back" });
  });

  it("US-BES-10 · Q-165 · US-QS-32 · SG-STATE-03 other keepers use the species: the error card says why with the count and offers no take-back", async () => {
    server(
      list([], 0),
      () =>
        response(409, {
          error: {
            code: "review.approval_in_use",
            text: "Andere Halter nutzen diese Art.",
            data: { specimens: 3, careProfiles: 0 },
          },
        }),
      decidedList([approved]),
    );
    const user = userEvent.setup();
    show("/review/d1", true);
    await user.type(await screen.findByLabelText("Grund für die Rücknahme"), "Falsche Art");
    await user.click(screen.getByRole("button", { name: "Freigabe zurücknehmen" }));
    expect(await screen.findByText(/3 Pflanzen anderer Halter nutzen diese Art\./)).toBeTruthy();
    expect(hasErrorMark(screen.getByRole("alert"))).toBe(true);
    expect(screen.getByText(/Die Freigabe bleibt bestehen; nichts wurde geändert/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Freigabe zurücknehmen" })).toBeNull();
    expect(address()).toBe("/review/d1");
  });

  it("US-BES-10 · Q-165 the count may come as a list of one object and names plants and care profiles", async () => {
    server(
      list([], 0),
      () =>
        response(409, {
          error: {
            code: "review.approval_in_use",
            text: "Andere Halter nutzen diese Art.",
            data: [{ specimens: 2, careProfiles: 1 }],
          },
        }),
      decidedList([approved]),
    );
    const user = userEvent.setup();
    show("/review/d1", true);
    await user.type(await screen.findByLabelText("Grund für die Rücknahme"), "Falsche Art");
    await user.click(screen.getByRole("button", { name: "Freigabe zurücknehmen" }));
    expect(
      await screen.findByText(/2 Pflanzen und 1 Pflegeprofil anderer Halter nutzen diese Art\./),
    ).toBeTruthy();
  });

  it("US-VAR-03 approved cultivars belong to the species: the error card says how many and offers no take-back", async () => {
    server(
      list([], 0),
      () =>
        response(409, {
          error: {
            code: "review.approval_linked",
            text: ERROR_TEXTS["review.approval_linked"],
            data: { cultivars: 2 },
          },
        }),
      decidedList([approved]),
    );
    const user = userEvent.setup();
    show("/review/d1", true);
    await user.type(await screen.findByLabelText("Grund für die Rücknahme"), "Falsche Art");
    await user.click(screen.getByRole("button", { name: "Freigabe zurücknehmen" }));
    expect(await screen.findByText("2 freigegebene Sorten gehören zu dieser Art.")).toBeTruthy();
    expect(hasErrorMark(screen.getByRole("alert"))).toBe(true);
    expect(screen.getByText(/Die Freigabe bleibt bestehen; nichts wurde geändert/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Freigabe zurücknehmen" })).toBeNull();
  });

  it("US-BES-10 · US-QS-32 · SG-STATE-03 when the server cannot count the use, the error card shows its text and changes nothing", async () => {
    server(
      list([], 0),
      () =>
        response(503, {
          error: {
            code: "review.take_back_unavailable",
            text: ERROR_TEXTS["review.take_back_unavailable"],
          },
        }),
      decidedList([approved]),
    );
    const user = userEvent.setup();
    show("/review/d1", true);
    await user.type(await screen.findByLabelText("Grund für die Rücknahme"), "Falsche Art");
    await user.click(screen.getByRole("button", { name: "Freigabe zurücknehmen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_TEXTS["review.take_back_unavailable"]);
    expect(hasErrorMark(alert)).toBe(true);
    expect(address()).toBe("/review/d1");
  });
});

describe("US-BES-10 · Q-166 the history of a proposal that was proposed again", () => {
  const rejected = {
    caseId: "c0",
    reason: "Quelle fehlt.\nBitte eine Quelle nennen.",
    decidedAt: "2026-10-09T10:00:00Z",
    previous: species({
      id: "s-c1",
      latinName: "Echeveria elegance",
      germanName: "Elegante Echeverie",
      source: null,
      etiolationSigns: "Alte Rosette streckt sich.",
    }),
    previousTradeNames: [],
  } as unknown as ReviewEntry["history"][number];
  const again = (content: Record<string, unknown> = {}) =>
    entry({ history: [rejected] }, "proposal", "c1", {
      latinName: "Echeveria elegans",
      source: "RHS",
      ...content,
    });

  it("US-BES-10 · Q-166 the earlier version shows its day, the reason and the rejected values, between Beschreibung and Entscheiden", async () => {
    server(list([again()]));
    show();
    await screen.findByRole("region", { name: "Entscheiden" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Angaben",
      "Beschreibung",
      "Frühere Fassung",
      "Entscheiden",
    ]);
    const earlier = section("Frühere Fassung");
    const value = (label: string) =>
      within(earlier).getByText(label, { selector: "dt" }).nextElementSibling?.textContent;
    expect(value("Erneut vorgeschlagen")).toBe("09.10.2026");
    expect(value("Grund der Zurückweisung")).toBe("Quelle fehlt.\nBitte eine Quelle nennen.");
    expect(value(FIELD_LABELS.latinName)).toBe("Echeveria elegance");
    // US-QS-32 · SG-TYPE-06: the scientific name of the earlier version stands in italics.
    expect(within(earlier).getByText("Echeveria elegance").tagName).toBe("I");
    expect(value(FIELD_LABELS.germanName)).toBe("Elegante Echeverie");
    expect(value(FIELD_LABELS.etiolationSigns)).toBe("Alte Rosette streckt sich.");
    // The rejected version had no source: it says so (P-08), while the current one names its source.
    expect(value(FIELD_LABELS.source)).toBe("unbekannt");
    expect(within(section("Angaben")).getByText("RHS")).toBeTruthy();
  });

  it("US-BES-10 · Q-166 the earlier version is neutral: no warning colour, no decider, no button", async () => {
    server(list([again()]));
    show();
    await screen.findByRole("region", { name: "Entscheiden" });
    const earlier = section("Frühere Fassung");
    expect(earlier.querySelector("[class*='warning']")).toBeNull();
    expect(earlier.querySelector("[class*='destructive']")).toBeNull();
    expect(within(earlier).queryByRole("button")).toBeNull();
    expect(earlier.textContent).not.toMatch(/geprüft von|Prüfer|entschieden von/i);
  });

  it("US-BES-10 · Q-166 a case that was never proposed again has no section of history", async () => {
    server(list([entry()]));
    show();
    await screen.findByRole("region", { name: "Entscheiden" });
    expect(screen.queryByRole("region", { name: /Frühere Fassung/ })).toBeNull();
  });

  it("US-BES-10 · Q-166 several earlier versions are numbered, the oldest first", async () => {
    const second = { ...rejected, reason: "Zweiter Grund.", decidedAt: "2026-10-10T08:00:00Z" };
    server(list([entry({ history: [rejected, second] }, "proposal", "c1")]));
    show();
    await screen.findByRole("region", { name: "Entscheiden" });
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      "Angaben",
      "Beschreibung",
      "Frühere Fassung 1 von 2",
      "Frühere Fassung 2 von 2",
      "Entscheiden",
    ]);
    expect(within(section("Frühere Fassung 2 von 2")).getByText("Zweiter Grund.")).toBeTruthy();
    expect(within(section("Frühere Fassung 1 von 2")).getByText(/Quelle fehlt/)).toBeTruthy();
  });
});
