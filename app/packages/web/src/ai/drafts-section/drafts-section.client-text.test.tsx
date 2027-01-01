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
      `Kennzeichen: „${apart(RTL)}“ für Aloe`,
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
  ])("US-KI-09 apostrophes in a row (%s) show as one", (run, one) => {
    expect(shown(`Aloe${run} Zone 3`)).toBe(expected(`Aloe${one} Zone 3`));
  });

  it.each([",,", "\u201a\u201a", ",\u201a", ",\u200b,"])(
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
  ])(
    "US-KI-09 a further mark that looks like a double quote (%s) shows as a single one",
    (mark) => {
      expect(shown(`Aloe${mark} Zone 3`)).toBe(expected("Aloe' Zone 3"));
    },
  );

  it("US-KI-09 single apostrophes, primes and commas stay as the client wrote them", () => {
    const name = "Hooker's \u2018Pink\u2019, 5\u2032 hoch, O\u02bbahu ' '";
    expect(shown(name)).toBe(expected(name));
  });
});
