import { describe, expect, it } from "vitest";
import type { VariegationEventRow, VariegationEventType } from "../types";
import { NO_KNOWN_STEP, WARNING_ADVICE } from "./advice";
import { GREEN_LEAVES_IN_A_ROW, variegationWarning, warningApplies } from "./rule";

const G = "reverted_green_leaf";
const W = "all_white_leaf";
const H = "half_moon_leaf";
const C = "cut_back_node";
const V = "variegated_leaf";

const event = (day: number, type: VariegationEventType, second = day): VariegationEventRow => ({
  id: `00000000-0000-4000-9000-${String(day * 100 + second).padStart(12, "0")}`,
  specimenId: "plant",
  date: `2026-10-${String(day).padStart(2, "0")}`,
  type,
  note: null,
  photo: null,
  createdAt: `2026-10-01T00:00:${String(second).padStart(2, "0")}.000Z`,
});
/** One event per day from the 1st on, the oldest first. */
const history = (...types: VariegationEventType[]) => types.map((t, i) => event(i + 1, t));
const kinds = (events: readonly VariegationEventRow[]) =>
  variegationWarning(events)?.risks.map((r) => r.kind) ?? [];

describe("US-VAR-08 the warning for green leaves", () => {
  it("US-VAR-08 starts with 3 green leaves in a row (starting value)", () => {
    expect(GREEN_LEAVES_IN_A_ROW).toBe(3);
    expect(variegationWarning(history(G, G))).toBeNull();
    expect(kinds(history(G, G, G))).toEqual(["green_leaves"]);
  });

  it("US-VAR-08 names the finding, the risk, the next step and the source of the step", () => {
    expect(variegationWarning(history(V, G, G, G, G))?.risks).toEqual([
      {
        kind: "green_leaves",
        finding: "4 ganz grüne Blätter in Folge.",
        risk: "Grün gewordene Triebe wachsen stärker und können mit der Zeit die Pflanze übernehmen.",
        step: "Schneide den grün gewordenen Trieb ganz heraus oder bis in Holz mit panaschierten Blättern zurück. Dieser Rat gilt allgemein für panaschierte Sträucher und Bäume, nicht speziell für diese Art.",
        sources: [
          {
            about: "Zu grünen Trieben",
            name: "Royal Horticultural Society (englisch)",
            url: "https://www.rhs.org.uk/problems/reversion",
            retrievedAt: "2026-12-31",
          },
        ],
      },
    ]);
  });

  it.each([H, W, V, C] as const)(
    "US-VAR-08 a %s among the newest events breaks the row",
    (other) => {
      expect(kinds(history(G, G, other, G))).not.toContain("green_leaves");
      expect(kinds(history(G, G, G, other))).not.toContain("green_leaves");
    },
  );

  it("US-VAR-08 orders by date, then by creation, then by id", () => {
    const sameDay = [event(5, H, 1), event(5, G, 2), event(5, G, 3), event(5, G, 4)];
    expect(kinds(sameDay)).toEqual(["green_leaves"]);
    expect(kinds([...sameDay].reverse())).toEqual(["green_leaves"]);
    // A date entered late still counts by its date: the variegated leaf of the 1st does not break the later row.
    expect(kinds([event(2, G), event(3, G), event(4, G), event(1, V, 59)])).toEqual([
      "green_leaves",
    ]);
    const twins = [
      { ...event(5, G, 1), id: "b" },
      { ...event(5, V, 1), id: "a" },
      event(3, G),
      event(4, G),
    ];
    expect(kinds(twins)).toEqual([]);
    expect(kinds([...twins].reverse())).toEqual([]);
  });
});

describe("US-VAR-08 the warning for an all-white leaf", () => {
  it("US-VAR-08 names the day, the risk and the next step, each claim with its own source", () => {
    const [risk] = variegationWarning(history(W))?.risks ?? [];
    expect(risk).toMatchObject({
      kind: "white_leaf",
      finding: "Ganz weißes Blatt am 01.10.2026.",
      risk: "Weiße Bereiche bilden kein Chlorophyll und brauchen die grünen Teile zum Überleben.",
      step: "Ein gesundes weißes Blatt kann bleiben. Bringt ein Trieb nur noch weiße Blätter, schneide ihn bis zu einem Knoten zurück, an dem er grün und weiß ist.",
    });
    expect(risk?.sources.map((s) => [s.about, s.name, s.url, s.retrievedAt])).toEqual([
      [
        "Zum Risiko weißer Blätter",
        "University of Florida, UF/IFAS (englisch)",
        "https://blogs.ifas.ufl.edu/charlotteco/2023/05/03/variegation-sensation-variegated-plants/",
        "2026-12-31",
      ],
      [
        "Zum Rat bei weißen Blättern",
        "Sammlerseite variegated.co (englisch)",
        "https://variegated.co/reversion/",
        "2026-12-31",
      ],
    ]);
  });

  it.each([V, C] as const)("US-VAR-08 a later %s ends it, an earlier one does not", (end) => {
    expect(kinds(history(W, end))).toEqual([]);
    expect(kinds(history(end, W))).toEqual(["white_leaf"]);
  });

  it("US-VAR-08 later green or half-moon leaves do not end it", () => {
    expect(kinds(history(W, G, H))).toEqual(["white_leaf"]);
  });

  it("US-VAR-08 with both risks the green one comes first, each once", () => {
    expect(kinds(history(W, W, G, G, G))).toEqual(["green_leaves", "white_leaf"]);
  });

  it("US-VAR-08 where no source names a next step it says so and invents none (P-08)", () => {
    const advice = { ...WARNING_ADVICE, whiteLeaf: { ...WARNING_ADVICE.whiteLeaf, step: null } };
    const [risk] = variegationWarning(history(W), advice)?.risks ?? [];
    expect(risk?.step).toBe(NO_KNOWN_STEP);
    expect(risk?.sources.map((s) => s.url)).toEqual([WARNING_ADVICE.whiteLeaf.risk.source.url]);
  });
});

describe("US-VAR-08 whether a plant gets a warning at all", () => {
  const plant = { keeperOff: false, archived: false, variegated: true };

  it("US-VAR-08 none with the switch off, for an archived plant or one that is no cultivar", () => {
    expect(warningApplies(plant)).toBe(true);
    expect(warningApplies({ ...plant, keeperOff: true })).toBe(false);
    expect(warningApplies({ ...plant, archived: true })).toBe(false);
    expect(warningApplies({ ...plant, variegated: false })).toBe(false);
  });

  it("US-VAR-08 no events, no warning", () => {
    expect(variegationWarning([])).toBeNull();
  });
});
