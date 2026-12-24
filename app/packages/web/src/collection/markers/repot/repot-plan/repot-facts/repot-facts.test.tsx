// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FactGrid } from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { factRows } from "@/shared/testing/fact-rows";
import { CARD, PLAN } from "../repot-test-helpers/repot-test-helpers";
import { RepotFacts } from "./repot-facts";

// US-QS-32 · US-QS-23 · US-BES-19 (issue 3109, owner decision 2026-12-22): the two facts stand with their labels from the first
// paint and only their values arrive, so no row of "Überblick" moves. They are two rows of the group of the overview (#2200).

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const access = { api: "http://api", token: async () => "tok" };

/** The server of the plan read: `answer` is what it says, or never, while the read is on its way. */
const server = (answer?: () => Response) => {
  const fetchFn = vi.fn<typeof fetch>(async () =>
    answer ? answer() : new Promise<Response>(() => undefined),
  );
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
};

const planAnswer =
  (plan: Partial<typeof PLAN> = {}) =>
  () =>
    Response.json({ ...PLAN, ...plan });

const show = (status: "plant" | "cutting" = "plant") =>
  render(
    <RepotFacts card={{ ...CARD, status }} access={access}>
      {(facts) => <FactGrid facts={facts} unknownRows />}
    </RepotFacts>,
  );

describe("US-QS-32 · US-BES-19 the repot facts stand from the first paint (issue 3109)", () => {
  it("US-QS-32 · US-BES-19 while the plan is on its way both labels stand with an empty value", () => {
    server();
    const { container } = show();
    expect(factRows(container)).toEqual([
      ["Zuletzt umgetopft", ""],
      ["Topf", ""],
    ]);
  });

  it("US-QS-32 · US-BES-19 · SG-STATE-06 the answered plan fills in the values, in the same two rows", async () => {
    server(planAnswer({ currentPot: { id: "p1", name: "Terrakotta", diameterCm: 14 } }));
    const { container } = show();
    await screen.findByText("05.03.2026");
    // The label says "Topf", so the value is the pot and its size alone: it stays on one line at 360 px (issue 3109).
    expect(factRows(container)).toEqual([
      ["Zuletzt umgetopft", "05.03.2026"],
      ["Topf", "Terrakotta, 14 cm"],
    ]);
  });

  it("US-QS-32 · US-BES-19 · P-08 a pot without a recorded size says so", async () => {
    server(planAnswer({ currentPot: { id: "p1", name: "Kunststoff", diameterCm: null } }));
    const { container } = show();
    await screen.findByText("05.03.2026");
    expect(factRows(container)[1]).toEqual(["Topf", "Kunststoff, Größe unbekannt"]);
  });

  it("US-QS-32 · US-BES-19 · SG-STATE-06 what was never recorded reads 'unbekannt' once the read has answered", async () => {
    server(planAnswer({ lastRepot: null }));
    const { container } = show();
    await screen.findAllByText("unbekannt");
    expect(factRows(container)).toEqual([
      ["Zuletzt umgetopft", "unbekannt"],
      ["Topf", "unbekannt"],
    ]);
  });

  it("US-QS-32 · US-BES-19 · P-10 a failed read says 'nicht geladen', never 'unbekannt'", async () => {
    server(() =>
      Response.json({ error: { code: "system.unexpected", text: "raw" } }, { status: 500 }),
    );
    const { container } = show();
    await screen.findAllByText("nicht geladen");
    expect(factRows(container)).toEqual([
      ["Zuletzt umgetopft", "nicht geladen"],
      ["Topf", "nicht geladen"],
    ]);
    expect(container.textContent).not.toContain("unbekannt");
  });

  it("US-QS-32 · SG-FMT-01 · #2151 a last repot within 7 days reads relative, an older one as TT.MM.JJJJ", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-04T10:00:00"));
    server(planAnswer({ lastRepot: "2026-11-01" }));
    const { container } = show();
    await screen.findByText("vor 3 Tagen");
    expect(factRows(container)[0]).toEqual(["Zuletzt umgetopft", "vor 3 Tagen"]);
    expect(container.textContent).not.toContain("01.11.2026");
  });

  it("US-QS-32 · US-BES-04 a cutting has no repot facts, from the first paint on, and reads no plan", () => {
    const fetchFn = server(planAnswer());
    const { container } = show("cutting");
    expect(factRows(container)).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
