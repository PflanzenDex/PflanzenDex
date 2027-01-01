import { describe, expect, it } from "vitest";
import { aiDrafts } from "../drafts";
import { InMemoryDrafts } from "../test-helpers";
import type { DecisionPreview } from "./decision-preview";

// US-KI-09 (issue 3450): the inbox carries what adopting each open Discover draft writes, from one call for all of them.
const now = new Date("2026-11-02T10:00:00Z");
const WISHED: DecisionPreview = { outcome: "already_wished" };
const GONE: DecisionPreview = { outcome: "not_suggested" };

async function world(contents: readonly { type: string; content: unknown }[]) {
  const drafts = new InMemoryDrafts();
  for (const [i, { type, content }] of contents.entries()) {
    const draft = { connectionId: "c1", type, reference: null, content, source: "x" };
    await drafts.create("anna", { ...draft, contentKey: `k${i}` }, now);
  }
  const asked: (readonly string[])[] = [];
  const discover = {
    previewDecisions: async (_userId: string, species: readonly string[]) => {
      asked.push(species);
      return species.map((name) => (name === "Aloe vera" ? WISHED : GONE));
    },
  };
  return { drafts, decisionPreviews: discover, asked };
}
const decision = (species: unknown, answer = "yes") => ({
  type: "discover_decision",
  content: { species, decision: answer, timeZone: "Europe/Berlin" },
});

describe("US-KI-09 KI-R3 the inbox shows what adopting a Discover draft writes", () => {
  it("US-KI-09 NFR-12 one call answers all open Discover drafts, each with its own preview", async () => {
    const w = await world([
      decision("Aloe vera"),
      { type: "wish", content: { name: "Hoya" } },
      decision("Ficus lyrata", "no"),
    ]);
    const rows = await aiDrafts(w, "anna", now);
    expect(w.asked).toHaveLength(1);
    expect([...(w.asked[0] ?? [])].sort()).toEqual(["Aloe vera", "Ficus lyrata"]);
    const of = (species: string) =>
      rows.find((r) => (r.content as { species?: string }).species === species)?.decisionPreview;
    expect(of("Aloe vera")).toEqual(WISHED);
    expect(of("Ficus lyrata")).toEqual(GONE);
    expect(rows.find((r) => r.type === "wish")).not.toHaveProperty("decisionPreview");
  });

  it("US-KI-09 a decided or unreadable Discover draft carries none and asks for none", async () => {
    const w = await world([decision(7), decision("Aloe vera", "later")]);
    const later = new Date("2026-12-24T08:00:00Z");
    const rows = [...(await aiDrafts(w, "anna", now))];
    await w.drafts.create(
      "anna",
      { connectionId: "c1", reference: null, source: "x", contentKey: "k9", ...decision("Hoya") },
      now,
    );
    rows.push(...(await aiDrafts(w, "anna", later)));
    for (const row of rows) expect(row).not.toHaveProperty("decisionPreview");
    expect(w.asked).toEqual([]);
  });
});
