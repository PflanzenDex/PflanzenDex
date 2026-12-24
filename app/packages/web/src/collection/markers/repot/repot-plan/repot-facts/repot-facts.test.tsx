// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CARD, PLAN } from "../repot-test-helpers/repot-test-helpers";
import { RepotFacts } from "./repot-facts";

// US-QS-32 · US-QS-23 · US-BES-19 (issue 3109, owner decision 2026-12-22): the two facts stand with their labels from the first
// paint and only their values arrive, so no row of "Überblick" moves.

afterEach(() => {
  cleanup();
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
  render(<RepotFacts card={{ ...CARD, status }} access={access} />);

/** The two lines as a keeper reads them; their count never changes between the states. */
const lines = (container: HTMLElement) =>
  [...container.querySelectorAll("p")].map((p) => p.textContent);

describe("US-QS-32 · US-BES-19 the repot facts stand from the first paint (issue 3109)", () => {
  it("US-QS-32 · US-BES-19 while the plan is on its way both labels stand with an empty value", () => {
    server();
    const { container } = show();
    expect(lines(container)).toEqual(["Zuletzt umgetopft:", "Topf:"]);
  });

  it("US-QS-32 · US-BES-19 · SG-STATE-06 the answered plan fills in the values, in the same two lines", async () => {
    server(planAnswer({ currentPot: { id: "p1", name: "Terrakotta", diameterCm: 14 } }));
    const { container } = show();
    await screen.findByText("Zuletzt umgetopft: 05.03.2026");
    expect(lines(container)).toEqual([
      "Zuletzt umgetopft: 05.03.2026",
      "Topf: Terrakotta, 14\u00a0cm Durchmesser",
    ]);
  });

  it("US-QS-32 · SG-TYPE-02 (#1868) the two facts are body text, not the secondary size", async () => {
    server(planAnswer());
    const { container } = show();
    await screen.findByText("Zuletzt umgetopft: 05.03.2026");
    const facts = (container.firstElementChild as HTMLElement).className.split(" ");
    expect(facts).toContain("text-base");
    expect(facts).not.toContain("text-sm");
  });

  it("US-QS-32 · US-BES-19 · SG-STATE-06 what was never recorded reads 'unbekannt' once the read has answered", async () => {
    server(planAnswer({ lastRepot: null }));
    const { container } = show();
    await screen.findByText("Zuletzt umgetopft: unbekannt");
    expect(lines(container)).toEqual(["Zuletzt umgetopft: unbekannt", "Topf: unbekannt"]);
  });

  it("US-QS-32 · US-BES-19 · P-10 a failed read says 'nicht geladen', never 'unbekannt'", async () => {
    server(() =>
      Response.json({ error: { code: "system.unexpected", text: "raw" } }, { status: 500 }),
    );
    const { container } = show();
    await screen.findByText("Zuletzt umgetopft: nicht geladen");
    expect(lines(container)).toEqual(["Zuletzt umgetopft: nicht geladen", "Topf: nicht geladen"]);
    expect(container.textContent).not.toContain("unbekannt");
  });

  it("US-QS-32 · US-BES-04 a cutting has no repot facts, from the first paint on, and reads no plan", () => {
    const fetchFn = server(planAnswer());
    const { container } = show("cutting");
    expect(container.childElementCount).toBe(0);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
