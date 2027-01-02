// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { VariegationView, VariegationWarning } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import {
  SourceLinkContext,
  type OutsideSourceLink,
} from "@/shared/patterns/elements/source-links/source-link-context";
import { VariegationWarningGate } from "./variegation-warning";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TOKEN = async () => "tok";

const Link: OutsideSourceLink = ({ href, name }) => <a href={href}>{name}</a>;

const warning: VariegationWarning = {
  risks: [
    {
      kind: "green_leaves",
      finding: "3 ganz grüne Blätter in Folge.",
      risk: "Grün gewordene Triebe wachsen stärker.",
      step: "Schneide den grün gewordenen Trieb ganz heraus.",
      sources: [
        {
          about: "Grüne Triebe",
          name: "Royal Horticultural Society (englisch)",
          url: "https://www.rhs.org.uk/problems/reversion",
          retrievedAt: "2026-12-31",
        },
      ],
    },
    {
      kind: "white_leaf",
      finding: "Ganz weißes Blatt am 02.10.2026.",
      risk: "Weiße Bereiche bilden kein Chlorophyll.",
      step: "Ein gesundes weißes Blatt kann bleiben.",
      sources: [
        {
          about: "Weiße Blätter, Schritt",
          name: "Sammlerseite variegated.co (englisch)",
          url: "https://variegated.co/reversion/",
          retrievedAt: "2026-12-31",
        },
      ],
    },
  ],
};

const view = (w: VariegationWarning | null): VariegationView => ({
  specimenId: "e1",
  variegated: true,
  keeperOff: false,
  events: [],
  warning: w,
});

const answers = (...list: Response[]) => {
  const fetchMock = vi.fn<typeof fetch>(async () => list.shift() ?? new Response(null));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const show = (on = true) =>
  render(
    <SourceLinkContext.Provider value={Link}>
      <FeaturesProvider features={{ variegation: on }}>
        <VariegationWarningGate api="http://api" token={TOKEN} specimenId="e1">
          <p>Inhalt der Pflanze</p>
        </VariegationWarningGate>
      </FeaturesProvider>
    </SourceLinkContext.Provider>,
  );

describe("US-VAR-08 the warning on the page of a plant", () => {
  it("US-VAR-08 shows every risk with its next step and sources once, above the content", async () => {
    answers(Response.json(view(warning)));
    show();
    const content = await screen.findByText("Inhalt der Pflanze");
    const banner = screen.getByRole("status");
    expect(banner.textContent).toContain("Panaschierung prüfen");
    expect(banner.textContent).toContain(
      "3 ganz grüne Blätter in Folge. Grün gewordene Triebe wachsen stärker.",
    );
    expect(banner.textContent).toContain("Ganz weißes Blatt am 02.10.2026.");
    expect(banner.textContent).toContain("Ein gesundes weißes Blatt kann bleiben.");
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(banner.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/abgerufen am 31\.12\.2026/)).toHaveLength(2);
  });

  it("US-VAR-08 holds the content back until the read has answered, so nothing jumps", async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise((resolve) => (answer = resolve))),
    );
    show();
    expect(screen.queryByText("Inhalt der Pflanze")).toBeNull();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    answer(Response.json(view(null)));
    expect(await screen.findByText("Inhalt der Pflanze")).toBeTruthy();
  });

  it("US-VAR-08 shows the content alone without a warning", async () => {
    answers(Response.json(view(null)));
    show();
    await screen.findByText("Inhalt der Pflanze");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-VAR-08 says that the warnings were not read and keeps the content; the retry reads again", async () => {
    answers(
      Response.json({ error: { code: "internal.error", text: "x" } }, { status: 500 }),
      Response.json(view(warning)),
    );
    show();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Panaschierung nicht geprüft");
    expect(screen.getByText("Inhalt der Pflanze")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByText(/3 ganz grüne Blätter/)).toBeTruthy();
  });

  it("US-VAR-08 reads nothing with the function switched off", () => {
    const fetchMock = answers();
    show(false);
    expect(screen.getByText("Inhalt der Pflanze")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
