import { describe, expect, it } from "vitest";
import { growthFigures } from "./growth";

// US-ACH-05: the figure of the plant cards, from the same derivation as the growth moments (fakes, no database).
const row = (date: string, value: number, quality = "healthy") => ({
  id: `m-${date}`,
  specimenId: "e1",
  date,
  value,
  quality,
  note: null,
  ratedBy: "keeper",
  photo: null,
});
/** The rows per plant, newest first, as the database answers them. */
const sources = (rows: Record<string, ReturnType<typeof row>[]>, calmMode = false) => {
  const reads: (readonly string[])[] = [];
  const src = {
    settings: { find: async () => (calmMode ? { calmMode: true } : null) },
    measurements: {
      listMany: async (_userId: string, ids: readonly string[]) => {
        reads.push(ids);
        return new Map(
          ids.filter((id) => rows[id]).map((id) => [id, [...(rows[id] ?? [])].reverse()]),
        );
      },
    },
  } as unknown as Parameters<typeof growthFigures>[0];
  return { port: growthFigures(src), reads };
};
const GROWN = [row("2026-01-02", 22), row("2026-05-01", 23), row("2026-09-01", 25)];

describe("US-ACH-05 the growth figure of the plant cards", () => {
  it("US-ACH-05 answers the growth since the first reading for the plants with a growth moment, from one read", async () => {
    const { port, reads } = sources({
      e1: GROWN,
      short: [row("2026-09-01", 25), row("2026-10-01", 26)],
      thin: [row("2025-01-01", 10), row("2026-01-01", 60, "etiolated")],
      slower: [
        row("2025-01-01", 10),
        row("2025-04-01", 30),
        row("2025-07-01", 50),
        row("2026-01-01", 52),
      ],
      one: [row("2026-09-01", 25)],
    });
    const ids = ["e1", "short", "thin", "slower", "one", "bare"];
    expect([...(await port.forSpecimens("anna", ids))]).toEqual([
      ["e1", { since: "2026-01-02", growth: 3 }],
    ]);
    expect(reads).toEqual([ids]);
  });

  // The fixtures are in recording order; `sources` hands them over newest first, as the store does.
  it("US-ACH-05 two readings of one day: the card figure counts the one recorded last (10 cm, then 12 and 15 cm today: 5 cm)", async () => {
    const { port } = sources({
      twice: [
        { ...row("2026-01-01", 10), id: "m-first" },
        { ...row("2026-05-01", 12), id: "m-noon" },
        { ...row("2026-05-01", 15), id: "m-last" },
      ],
    });
    expect([...(await port.forSpecimens("anna", ["twice"]))]).toEqual([
      ["twice", { since: "2026-01-01", growth: 5 }],
    ]);
  });

  it("US-ACH-05 two readings of the first day: the card figure starts at the one recorded first", async () => {
    const { port } = sources({
      twice: [
        { ...row("2026-01-01", 10), id: "m-first" },
        { ...row("2026-01-01", 12), id: "m-second" },
        { ...row("2026-06-01", 15), id: "m-last" },
      ],
    });
    expect([...(await port.forSpecimens("anna", ["twice"]))]).toEqual([
      ["twice", { since: "2026-01-01", growth: 5 }],
    ]);
  });

  it("US-ACH-05 · US-ACH-08 in calm mode no plant has a figure and no measurement is read", async () => {
    const { port, reads } = sources({ e1: GROWN }, true);
    expect([...(await port.forSpecimens("anna", ["e1"]))]).toEqual([]);
    expect(reads).toEqual([]);
  });

  it("US-ACH-05 without plants nothing is read", async () => {
    const { port, reads } = sources({ e1: GROWN });
    expect([...(await port.forSpecimens("anna", []))]).toEqual([]);
    expect(reads).toEqual([]);
  });
});
