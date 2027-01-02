// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import { termSuggestions, useTermSuggestions } from "./term-suggestions";
import { TreatmentForm } from "./treatment-form";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const row = (reason: string, agent: string | null, dueAt: string, doneAt?: string) => ({
  reason,
  agent,
  dueAt,
  ...(doneAt ? { doneAt } : {}),
});

describe("US-BEH-01 the suggestions are the keeper's own earlier entries (Q-63)", () => {
  it("US-BEH-01 distinct, trimmed, the most recent first, and the latest spelling stays", () => {
    const got = termSuggestions([
      row("Wollläuse", "Neem", "2026-01-01", "2026-01-02"),
      row(" wollläuse ", null, "2026-05-01", "2026-05-01"),
      row("Spinnmilben", "Seife ", "2026-03-01", "2026-03-04"),
      row("Trauermücken", "  ", "2026-07-01"),
    ]);
    expect(got.reasons).toEqual(["Trauermücken", "wollläuse", "Spinnmilben"]);
    expect(got.agents).toEqual(["Seife", "Neem"]);
  });

  it("US-BEH-01 with no earlier entry there is nothing to suggest: no preset list (P-08)", () => {
    expect(termSuggestions([])).toEqual({ reasons: [], agents: [] });
  });
});

const answer = (treatments: unknown[]) => new Response(JSON.stringify({ treatments }));
const server = (open: () => Response, done: () => Response) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => (String(url).includes("/treatments/done") ? done() : open())),
  );

function Form() {
  const suggestions = useTermSuggestions("http://api", async () => "tok");
  return (
    <TreatmentForm specimens={[]} suggestions={suggestions} running={false} onSend={vi.fn()} />
  );
}
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Form />
    </QueryClientProvider>,
  );
const offered = (label: RegExp) => {
  const id = screen.getByLabelText(label).getAttribute("list");
  const list = id ? document.getElementById(id) : null;
  return [...(list?.querySelectorAll("option") ?? [])].map((o) => o.value);
};

describe("US-BEH-01 the form offers them and stays free to type (Q-63)", () => {
  it("US-BEH-01 Grund and Mittel offer the entries of the open and the done treatments", async () => {
    server(
      () => answer([row("Trauermücken", "Nematoden", "2026-07-01")]),
      () => answer([row("Wollläuse", "Neem", "2026-01-01", "2026-01-02")]),
    );
    show();
    await waitFor(() => expect(offered(/^Grund/)).toEqual(["Trauermücken", "Wollläuse"]));
    expect(offered(/^Mittel/)).toEqual(["Nematoden", "Neem"]);
    await userEvent.type(screen.getByLabelText(/^Grund/), "Etwas Neues");
    expect(screen.getByLabelText<HTMLInputElement>(/^Grund/).value).toBe("Etwas Neues");
  });

  it("US-BEH-01 a read that fails offers nothing and blocks nothing", async () => {
    const refused = () => new Response(JSON.stringify({ code: "x" }), { status: 500 });
    server(refused, refused);
    show();
    await userEvent.type(screen.getByLabelText(/^Grund/), "Läuse");
    expect(screen.getByLabelText<HTMLInputElement>(/^Grund/).value).toBe("Läuse");
    expect(screen.getByLabelText(/^Grund/).hasAttribute("list")).toBe(false);
    expect(screen.getByLabelText(/^Mittel/).hasAttribute("list")).toBe(false);
  });
});
