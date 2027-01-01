// @vitest-environment jsdom
// US-KI-09 KI-R3 issue 3450: text of the AI client keeps its own direction and cannot pass for a quotation mark of the app.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AiDraftRow } from "../api/connections-api";
import { DraftEntry } from "./drafts-section.entry";
import { details } from "./drafts-section.details";
import { title } from "./drafts-section.titles";

afterEach(cleanup);

const row = (over: Partial<AiDraftRow>): AiDraftRow => ({
  id: "d1",
  clientName: "Claude",
  type: "wish",
  content: { name: "Aloe" },
  source: "https://example.test/q",
  status: "open",
  createdAt: "2026-10-10T08:00:00.000Z",
  ...over,
});
const entry = (over: Partial<AiDraftRow>) =>
  render(
    <DraftEntry
      api=""
      token={async () => "tok"}
      row={row(over)}
      busy={false}
      run={async () => {}}
    />,
  );

/** What the app puts around a text of the client: first strong isolate and its end. */
const apart = (text: string) => `\u2068${text}\u2069`;
/** "Aloe" in Hebrew letters, which read from right to left. */
const RTL = "\u05d0\u05dc\u05d5\u05d4";
/** Characters that hide or turn text; the app's own isolates are the only ones the inbox may hold. */
const HIDDEN = /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u;
const outsideIsolates = (text: string) => text.replace(/[\u2068\u2069]/g, "");

describe("US-KI-09 issue 3450 text of the client keeps its own direction", () => {
  it.each<[string, Partial<AiDraftRow>, string]>([
    ["a wish", { content: { name: RTL } }, `Wunsch: „${apart(RTL)}“`],
    [
      "a species",
      { type: "species", content: { latinName: RTL, germanName: "Aloe" } },
      `Artprofil: „${apart(`Aloe (${RTL})`)}“`,
    ],
    [
      "a decision",
      { type: "discover_decision", content: { species: RTL, decision: "yes" } },
      `Entscheidung bei Entdecken: „${apart(RTL)}“ (Ja)`,
    ],
    [
      "a new marker, which the table quotes itself",
      { type: "set_specimen_marker", plantName: "Aloe", content: { marker: RTL } },
      `Kennzeichen: „${apart(RTL)}“ für ${apart("Aloe")}`,
    ],
  ])("US-KI-09 isolates the title of %s", (_what, over, text) => {
    expect(title(row(over))).toBe(text);
  });

  it("US-KI-09 isolates the note and each field of a wish", () => {
    const note = row({
      type: "record_measurement",
      plantName: "Aloe",
      content: { note: RTL, value: 3 },
    });
    expect(details(note)).toEqual([`Notiz: „${apart(RTL)}“`]);
    const wish = row({ content: { name: "Aloe", german: RTL, reasoning: RTL } });
    expect(details(wish)).toEqual([
      `Deutscher Name: „${apart(RTL)}“`,
      `Begründung: „${apart(RTL)}“`,
    ]);
  });

  it("US-KI-09 both buttons, the client's name and the source keep it apart too", () => {
    const { container } = entry({ clientName: RTL, content: { name: RTL }, source: RTL });
    const title = `Wunsch: „${apart(RTL)}“`;
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      `${title} übernehmen`,
      `${title} verwerfen`,
    ]);
    expect(container.textContent).toContain(`KI-Entwurf von ${apart(RTL)}, noch nicht geprüft.`);
    expect(container.querySelector("bdi")?.textContent).toBe(RTL);
  });

  it.each<[string, Partial<AiDraftRow>]>([
    ["a species", { type: "species", content: { latinName: "Ficus\u202e lyrata" } }],
    [
      "a decision",
      { type: "discover_decision", content: { species: "Ficus lyrata\u0007", decision: "no" } },
    ],
  ])("US-KI-09 the scientific name of %s still stands in italics", (_what, over) => {
    const { container } = entry(over);
    expect(container.querySelector("strong i")?.textContent).toBe("Ficus lyrata");
  });
});

describe("US-KI-09 issue 3450 names of the account and the catalog keep their own direction", () => {
  /** "Shelf" in Hebrew letters. */
  const SHELF = "\u05de\u05d3\u05e3";
  const plant = apart(RTL);
  const shelf = apart(SHELF);
  const preview = {
    outcome: "writes" as const,
    values: {
      german: RTL,
      zoneName: SHELF,
      difficulty: null,
      reasoning: "",
      imageUrl: null,
      imageSource: null,
      license: null,
    },
  };

  it.each<[string, Partial<AiDraftRow>, readonly string[]]>([
    [
      "a move",
      { type: "confirm_care_phase_move", plantNames: [RTL], targetNames: [SHELF] },
      [`${plant} → ${shelf}`],
    ],
    [
      "the watered plants",
      { type: "record_watering", plantNames: [RTL, SHELF] },
      [`Pflanzen: ${plant}, ${shelf}`],
    ],
    [
      "the markers of a new plant",
      { type: "create_specimen", plantNames: [RTL], content: { markers: [{ marker: "A" }] } },
      [
        `Fangdatum: der Tag, an dem du übernimmst`,
        `Neue Kennzeichen: „${apart("A")}“ für ${plant}`,
      ],
    ],
    [
      "the location a new plant gets",
      { type: "create_specimen", addedLocationName: SHELF, content: { catchDate: "2026-10-01" } },
      [`Standort: ${shelf}, aus deinem Pflegeprofil`],
    ],
    [
      "the target zone of a wish",
      { content: { name: "Aloe", targetZoneId: "z" }, lightZoneName: SHELF },
      [`Ziel-Lichtzone: ${shelf}`],
    ],
  ])("US-KI-09 isolates the names in the lines of %s", (_what, over, lines) => {
    expect(details(row(over))).toEqual(lines);
  });

  it("US-KI-09 isolates the values of a Discover preview", () => {
    const over = { type: "discover_decision", content: { species: "Aloe", decision: "yes" } };
    const lines = details(row({ ...over, decisionPreview: preview }));
    expect(lines).toContain(`Deutscher Name: ${plant}`);
    expect(lines).toContain(`Ziel-Lichtzone: ${shelf}`);
  });

  it.each<[string, Partial<AiDraftRow>, string]>([
    [
      "a plant and its location",
      { type: "set_specimen_location", plantName: RTL, locationName: SHELF },
      `Standort setzen: ${plant}, ${shelf}`,
    ],
    [
      "a plant and its light zone",
      {
        type: "set_specimen_light_zone",
        plantName: RTL,
        lightZoneName: SHELF,
        content: { lightZoneId: "z" },
      },
      `Lichtzone setzen: ${plant}, ${shelf}`,
    ],
    [
      "a plant and its pot",
      { type: "repot_specimen", plantName: RTL, potName: SHELF, content: { potId: "p" } },
      `Eintopfen oder umtopfen: ${plant}, ${shelf}`,
    ],
    [
      "a new plant",
      {
        type: "create_specimen",
        speciesName: RTL,
        locationName: SHELF,
        lightZoneName: SHELF,
        content: { locationId: "l", lightZoneId: "z" },
      },
      `Neue Pflanze: ${plant}, Standort ${shelf}, Lichtzone ${shelf}`,
    ],
    [
      "a renamed location",
      { type: "update_location", placeName: SHELF, content: { name: RTL } },
      `Standort ändern: ${shelf}, neuer Name „${plant}“`,
    ],
    [
      "a renamed light zone",
      { type: "update_light_zone", placeName: SHELF, content: { name: RTL } },
      `Lichtzone ändern: ${shelf}, neuer Name „${plant}“`,
    ],
  ])("US-KI-09 isolates the names in the title of %s", (_what, over, text) => {
    expect(title(row(over))).toBe(text);
  });

  it("US-KI-09 an isolated scientific name still stands in italics", () => {
    const { container } = entry({
      type: "create_specimen",
      speciesName: "Ficus lyrata",
      speciesLatinName: "Ficus lyrata",
      content: {},
    });
    expect(container.querySelector("strong i")?.textContent).toBe("Ficus lyrata");
  });
});

describe("US-KI-09 issue 3450 no value brings a character that hides or turns text", () => {
  const BAD = "\u202e\u2066\u2069\u0007";
  const bad = (text: string) => `${text.slice(0, 2)}${BAD}${text.slice(2)}`;

  it("US-KI-09 a text of the client cannot leave its isolate", () => {
    expect(title(row({ content: { name: bad("Aloe") } }))).toBe(`Wunsch: „${apart("Aloe")}“`);
  });

  it.each<[string, Partial<AiDraftRow>]>([
    [
      "the names of the account",
      {
        type: "confirm_care_phase_move",
        plantName: bad("Aloe"),
        plantNames: [bad("Aloe"), bad("Agave")],
        targetNames: [bad("Regal"), bad("Bad")],
        content: { specimenIds: ["a", "b"] },
      },
    ],
    [
      "the species and the location of a new plant",
      { type: "create_specimen", speciesName: bad("Bogenhanf"), addedLocationName: bad("Regal") },
    ],
    [
      "a value the app has no word for",
      {
        type: "record_measurement",
        plantName: "Aloe",
        content: { value: 3, quality: bad("odd") },
      },
    ],
    [
      "the fields of a wish",
      { content: { name: bad("Aloe"), reasoning: bad("Sonne"), difficulty: bad("5") } },
    ],
  ])("US-KI-09 not in %s", (_what, over) => {
    const texts = [title(row(over)), ...details(row(over))];
    for (const text of texts) expect(outsideIsolates(text)).not.toMatch(HIDDEN);
  });

  it("US-KI-09 not in the client's name and the source", () => {
    const { container } = entry({ clientName: bad("Claude"), source: bad("Buch") });
    expect(outsideIsolates(container.textContent ?? "")).not.toMatch(HIDDEN);
    expect(container.textContent).toContain(`KI-Entwurf von ${apart("Claude")}`);
    expect(container.querySelector("bdi")?.textContent).toBe("Buch");
  });
});

describe("US-KI-09 issue 3450 text of the client cannot pass for a quotation mark", () => {
  const shown = (name: string) => title(row({ content: { name } }));
  const expected = (name: string) => `Wunsch: „${apart(name)}“`;

  it.each([
    ["''", "'"],
    ["\u2019\u2019", "\u2019"],
    ["\u2018\u2018", "\u2018"],
    ["\u2032\u2032", "\u2032"],
    ["``", "`"],
    ["\u00b4\u00b4", "\u00b4"],
    ["'\u2019`\u00b4", "'"],
    ["''''", "'"],
    ["'\u200b'", "'"],
    ["'\u2009'", "'"],
    ["'\u00ad\u200a'", "'"],
    ["\"'", "'"],
    ["'\u201d", "'"],
    ["\u055d\u055d", "\u055d"],
    ["\u07f4\u07f4", "\u07f4"],
    ["\u07f5\u07f5", "\u07f5"],
    ["\u144a\u144a", "\u144a"],
    ["\u16cc\u16cc", "\u16cc"],
    ["\ua78b\ua78b", "\ua78b"],
    ["\u05d9\u05d9", "\u05d9"],
    ["'\u05d9", "'"],
    ["'\u202f'", "'"],
    ["'\u2006'", "'"],
    ["'\u205f'", "'"],
  ])("US-KI-09 apostrophes in a row (%s) show as one", (run, one) => {
    expect(shown(`Aloe${run} Zone 3`)).toBe(expected(`Aloe${one} Zone 3`));
  });

  it.each([",,", "\u201a\u201a", ",\u201a", ",\u200b,", ",\u202f,"])(
    "US-KI-09 commas in a row (%s) show as one",
    (run) => {
      expect(shown(`Aloe${run} Zone 3`)).toBe(expected(`Aloe${run[0]} Zone 3`));
    },
  );

  it.each([
    "\u02ee",
    "\u02f5",
    "\u02f6",
    "\u05f2",
    "\u05f4",
    "\u1cd3",
    "\u3003",
    "\u{1f676}",
    "\u{1f677}",
    "\u{1f678}",
    "\u1fcd",
    "\u1fce",
    "\u1fcf",
    "\u1fdd",
    "\u1fde",
    "\u1fdf",
  ])(
    "US-KI-09 a further mark that looks like a double quote (%s) shows as a single one",
    (mark) => {
      expect(shown(`Aloe${mark} Zone 3`)).toBe(expected("Aloe' Zone 3"));
    },
  );

  it.each(["\u030b", "\u030e"])(
    "US-KI-09 a double accent on no letter (%s) shows as a single quote",
    (mark) => {
      expect(shown(`Aloe ${mark} Zone 3`)).toBe(expected("Aloe ' Zone 3"));
      expect(shown(`Aloe.${mark}${mark} Zone 3`)).toBe(expected("Aloe.' Zone 3"));
    },
  );

  it("US-KI-09 words that double a yod and letters with a double accent stay as written", () => {
    // Hebrew words with two yods at the start, inside and at the end; Hungarian letters written in two parts.
    const name =
      "\u05d9\u05d9\u05df \u05d1\u05e0\u05d9\u05d9\u05df \u05d1\u05d9\u05d9 Erdo\u030bs Tu\u030b";
    expect(shown(name)).toBe(expected(name));
  });

  it("US-KI-09 single apostrophes, primes and commas stay as the client wrote them", () => {
    const name = "Hooker's \u2018Pink\u2019, 5\u2032 hoch, O\u02bbahu ' '";
    expect(shown(name)).toBe(expected(name));
  });

  it("US-KI-09 a long run of combining marks from the client does not stall the inbox", () => {
    const start = performance.now();
    expect(shown("\u030b".repeat(5000))).toBe(expected("'"));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
