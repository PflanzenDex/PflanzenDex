// @vitest-environment jsdom
// US-KI-09 KI-R3 issue 3410: the inbox shows every value the keeper adopts, for each type of draft.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { jsonSchemaOf, speciesSchema, wishCreateSchema, zoneLabel } from "@pflanzendex/core";
import { afterEach, describe, expect, it } from "vitest";
import type { AiDraftRow } from "../api/connections-api";
import { DraftEntry } from "./drafts-section.entry";
import { details, profile } from "./drafts-section.details";
import { title } from "./drafts-section.titles";

afterEach(cleanup);

const row = (over: Partial<AiDraftRow>): AiDraftRow => ({
  id: "d1",
  clientName: "Claude",
  type: "wish",
  content: {},
  source: "https://example.test/q",
  status: "open",
  createdAt: "2026-10-10T08:00:00.000Z",
  ...over,
});
/**
 * The unit keeps to its number with a no-break space; a text of the client stands in its own isolate
 * (`drafts-section.client-text.test.tsx`), which reads as nothing.
 */
const read = (text: string) => text.replaceAll("\u00a0", " ").replace(/[\u2068\u2069]/g, "");
const plain = (lines: readonly string[]) => lines.map(read);
const fieldsOf = (schema: object) =>
  Object.keys((jsonSchemaOf(schema) as { properties: Record<string, unknown> }).properties);

const WISH = {
  name: "Hoya carnosa",
  german: "Wachsblume",
  targetZoneId: "z3",
  difficulty: 1,
  reasoning: "Passt ans Fenster.",
  imageUrl: "https://example.test/hoya.jpg",
  imageSource: "https://example.test/hoya",
  license: "CC BY-SA 4.0",
};
const SPECIES = {
  latinName: "Ficus lyrata",
  germanName: "Geigenfeige",
  englishName: "Fiddle-leaf fig",
  synonyms: ["Ficus pandurata", "Ficus vieja"],
  familyGerman: "Maulbeergewächse",
  familyLatin: "Moraceae",
  difficulty: 2,
  standardLevel: 3,
  lightDemandLux: 20000,
  softLeaf: false,
  dormancyFrom: "11-15",
  dormancyUntil: "02-28",
  locationHint: "Hell ohne Zug.",
  growthMeasure: "height",
  etiolationSigns: "Lange Abstände.",
  wateringHint: "Oben antrocknen lassen.",
  substrate: "Locker.",
  pruning: "Im Frühjahr.",
  growthHacks: "Drehen.",
  successCriteria: "Große Blätter.",
  botanicalStory: "Aus Westafrika.",
  source: "https://example.test/ficus",
};

describe("US-KI-05 KI-R3 issue 3410 a wish draft shows every value", () => {
  it("US-KI-05 names each field of the wish under the title", () => {
    const d = row({ content: WISH, lightZoneName: "Lampe 3" });
    expect(read(title(d))).toBe("Wunsch: „Hoya carnosa“");
    expect(plain(details(d))).toEqual([
      "Deutscher Name: „Wachsblume“",
      "Ziel-Lichtzone: Zone 3",
      "Schwierigkeit: Leicht",
      "Begründung: „Passt ans Fenster.“",
      "Bild-Adresse: „https://example.test/hoya.jpg“",
      "Bildquelle: „https://example.test/hoya“",
      "Lizenz: „CC BY-SA 4.0“",
    ]);
    expect(Object.keys(WISH).sort()).toEqual(fieldsOf(wishCreateSchema).sort());
  });

  it("US-KI-05 P-04 a zone of another account reads as unknown; what the draft leaves out is not named", () => {
    const content = { name: "Hoya", targetZoneId: "z9", german: null };
    expect(plain(details(row({ content, lightZoneName: null })))).toEqual([
      "Ziel-Lichtzone: unbekannte Lichtzone",
    ]);
  });
});

describe("US-KI-03 KI-R3 issue 3410 a species draft shows the whole profile", () => {
  const draft = row({ type: "species", content: SPECIES });

  it("US-KI-03 the title and the profile together name each field of the species", () => {
    expect(read(title(draft))).toBe("Artprofil: „Geigenfeige (Ficus lyrata)“");
    expect(plain(profile(draft))).toEqual([
      "Englischer Name: „Fiddle-leaf fig“",
      "Synonyme: „Ficus pandurata“, „Ficus vieja“",
      "Familie (deutsch): „Maulbeergewächse“",
      "Familie (lateinisch): „Moraceae“",
      "Schwierigkeit: Mittel",
      "Standard-Lichtzone: Zone 3",
      "Lichtbedarf: 20.000 Lux",
      "Weichblättrige C3-Pflanze (sonnenliebend): Nein",
      "Ruhephase von: 15.11.",
      "Ruhephase bis: 28.02.",
      "Wachstumsmaß: Höhe",
      "Vergeilungsanzeichen: „Lange Abstände.“",
      "Erfolgskriterien: „Große Blätter.“",
      "Standort-Hinweis: „Hell ohne Zug.“",
      "Gießhinweis: „Oben antrocknen lassen.“",
      "Substrat: „Locker.“",
      "Rückschnitt: „Im Frühjahr.“",
      "Wuchs-Hacks: „Drehen.“",
      "Botanische Story: „Aus Westafrika.“",
      "Quelle: „https://example.test/ficus“",
    ]);
    // A new field of the species fails here until the inbox shows it.
    expect(Object.keys(SPECIES).sort()).toEqual(fieldsOf(speciesSchema).sort());
  });

  it("US-KI-03 the profile opens under its own control before the two decisions", async () => {
    render(
      <DraftEntry api="" token={async () => "tok"} row={draft} busy={false} run={async () => {}} />,
    );
    const summary = screen.getByText("Alle Angaben ansehen");
    const box = summary.closest("details") as HTMLDetailsElement;
    expect(box.open).toBe(false);
    await userEvent.click(summary);
    expect(box.open).toBe(true);
    expect(read(box.textContent ?? "")).toContain("Substrat: „Locker.“");
    const adopt = screen.getByRole("button", { name: /übernehmen$/ });
    expect(box.compareDocumentPosition(adopt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-KI-03 a draft of another type and an empty profile have none", () => {
    expect(profile(row({ content: SPECIES }))).toEqual([]);
    expect(
      profile(row({ type: "species", content: { latinName: "Ficus", synonyms: [] } })),
    ).toEqual([]);
  });
});

describe("US-KI-04 KI-R3 issue 3410 a photo assessment names its plant and measurement", () => {
  const content = { measurementId: "m1", quality: "etiolated" };
  const draft = (over: Partial<AiDraftRow>) => row({ type: "photo_assessment", content, ...over });
  it.each([
    [
      { plantName: "Aloe – rot", measurement: { date: "2026-10-01", value: 12.5 } },
      "Fotobeurteilung: Aloe – rot, Messung 12,5 cm vom 01.10.2026, vergeilt",
    ],
    [
      { plantName: null, measurement: null },
      "Fotobeurteilung: unbekannte Pflanze, unbekannte Messung, vergeilt",
    ],
  ])("US-KI-04 P-04 %o", (named, text) => {
    expect(plain([title(draft(named))])).toEqual([text]);
  });
});

describe("US-KI-09 KI-R3 issue 3410 values that only adopting adds are announced", () => {
  const plant = { type: "create_specimen", speciesName: "Bogenhanf" };
  const CATCH = "Fangdatum: der Tag, an dem du übernimmst";
  const DAY = "Datum: der Tag, an dem du übernimmst";
  const repot = { type: "repot_specimen", plantName: "Aloe – rot" };
  it.each<[string, Partial<AiDraftRow>, string[]]>([
    [
      "the catch date and the location of a new plant",
      { ...plant, addedLocationName: "Regal 2" },
      [CATCH, "Standort: Regal 2, aus deinem Pflegeprofil"],
    ],
    [
      "that the location stays unknown",
      { ...plant, addedLocationName: null },
      [CATCH, "Standort: unbekannt"],
    ],
    [
      "nothing when the new plant brings both",
      { ...plant, locationName: "Bad", content: { catchDate: "2026-10-01", locationId: "l1" } },
      [],
    ],
    ["nothing for a decided new plant", { ...plant, status: "adopted" }, []],
    ["the day of a repot", { ...repot, content: { timeZone: "Europe/Berlin" } }, [DAY]],
    ["that the day of a repot stays unknown", { ...repot, content: {} }, ["Datum: unbekannt"]],
    [
      "nothing for a repot with its day",
      { ...repot, content: { timeZone: "Europe/Berlin", date: "2026-10-01" } },
      [],
    ],
    [
      "nothing for a decided repot",
      { ...repot, status: "discarded", content: { timeZone: "Europe/Berlin" } },
      [],
    ],
  ])("US-KI-09 names %s", (_what, over, lines) => {
    expect(plain(details(row(over)))).toEqual(lines);
  });
});

describe("US-KI-09 KI-R3 issue 3450 the inbox lists what adopting a Discover draft writes", () => {
  const values = {
    german: "Wachsblume",
    zoneName: "Vollsonne / Kunstlicht",
    difficulty: 2,
    reasoning: "Leicht zu pflegen.",
    imageUrl: "https://example.test/hoya.jpg",
    imageSource: "https://example.test/hoya",
    license: null,
  };
  const draft = (decision: string, preview: AiDraftRow["decisionPreview"]) =>
    row({
      type: "discover_decision",
      content: { species: "Hoya carnosa", decision },
      ...(preview ? { decisionPreview: preview } : {}),
    });

  it("US-KI-09 P-08 names every value of a Yes, and an unknown one as unknown", () => {
    expect(plain(details(draft("yes", { outcome: "writes", values })))).toEqual([
      "Die Art kommt mit diesen Angaben aus „Entdecken“ auf deine Wunschliste.",
      "Deutscher Name: Wachsblume",
      `Ziel-Lichtzone: ${zoneLabel("Vollsonne / Kunstlicht")}`,
      "Schwierigkeit: Mittel",
      "Begründung: Leicht zu pflegen.",
      "Bild-Adresse: https://example.test/hoya.jpg",
      "Bildquelle: https://example.test/hoya",
      "Lizenz: unbekannt",
    ]);
  });

  it("US-KI-09 P-08 a No is kept as discarded, with unknown values named", () => {
    const empty = { german: null, zoneName: null, difficulty: null, reasoning: "" };
    const none = { ...values, ...empty, imageUrl: null, imageSource: null };
    expect(details(draft("no", { outcome: "writes", values: none }))).toEqual([
      "Die Art wird mit diesen Angaben auf deiner Wunschliste als verworfen gemerkt.",
      "Deutscher Name: unbekannt",
      "Ziel-Lichtzone: unbekannt",
      "Schwierigkeit: unbekannt",
      "Begründung: unbekannt",
      "Bild-Adresse: unbekannt",
      "Bildquelle: unbekannt",
      "Lizenz: unbekannt",
    ]);
  });

  it.each([
    [
      "already_wished",
      "Zu dieser Art hast du schon einen Wunsch. Beim Übernehmen wird nichts gespeichert.",
    ],
    [
      "not_suggested",
      "Diese Art wird dir nicht mehr vorgeschlagen. Übernehmen geht nicht, du kannst den Entwurf verwerfen.",
    ],
  ] as const)("US-KI-09 tells the truth where adopting is %s", (outcome, line) => {
    expect(details(draft("yes", { outcome }))).toEqual([line]);
  });

  it("US-KI-09 says nothing where the server sends no preview", () => {
    expect(details(draft("yes", undefined))).toEqual([]);
  });
});

describe("US-KI-09 KI-R3 issue 3410 text of the client cannot end its quotation", () => {
  it.each([
    "\u2033",
    "\u2036",
    "\uff02",
    "\u275d",
    "\u275e",
    "\u301d",
    "\u301e",
    "\u301f",
    "\u02ba",
    "\u2e42",
  ])("US-KI-09 a mark that looks like a double quote (%s) shows as a single one", (mark) => {
    const content = { name: `Aloe${mark}, Zone 3` };
    expect(read(title(row({ content })))).toBe("Wunsch: „Aloe', Zone 3“");
  });
});
