// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import {
  CountedRows,
  ExchangeRows,
  HelpRow,
  SharingRow,
  countMeta,
  newsMeta,
  requestsMeta,
} from "./friends-rows";
import type { RequestUndo } from "../use-request-undo";

afterEach(cleanup);

/** No result of the undo window is held: the rows show only their own lines. */
const NO_UNDO = {
  undo: { held: [] },
  withdraw: () => undefined,
  busy: false,
} as unknown as RequestUndo;

/** The text of a row as it reads: the no-break space of a count is a plain space. */
const read = (el: HTMLElement) =>
  (el.textContent ?? "").replace(/\s+/g, " ").replace(" , ", " ").trim();

function showRequests(requests: number | undefined, sent = 0, news: number | "unknown" = 0) {
  return render(
    <MemoryRouter>
      <CountedRows requests={requests} sent={sent} news={news} requestUndo={NO_UNDO} />
    </MemoryRouter>,
  );
}

describe("US-QS-20 the counted rows of Freunde say what the count counts (issue 2419, SG-LIST-05)", () => {
  it("US-QS-20 a row at zero reads as a quiet line, not as a number of work", () => {
    showRequests(0);
    expect(read(screen.getByRole("link", { name: /Anfragen/ }))).toBe(
      "Anfragen Nichts zu beantworten",
    );
  });

  it("US-QS-20 · P-10 a count above zero names its thing, in the singular for one", () => {
    showRequests(2);
    expect(read(screen.getByRole("link", { name: /Anfragen/ }))).toBe(
      "Anfragen 2 warten auf deine Antwort",
    );
    cleanup();
    showRequests(1);
    expect(read(screen.getByRole("link", { name: /Anfragen/ }))).toBe(
      "Anfragen 1 wartet auf deine Antwort",
    );
  });

  it("US-QS-20 the lines of the news: none, one plant, several plants; the number stays with its word", () => {
    expect(newsMeta(0)).toBe("Nichts Neues");
    expect(newsMeta(1)).toBe("1 neue Pflanze");
    expect(newsMeta(3)).toBe("3 neue Pflanzen");
    expect(requestsMeta(2)).toBe("2 warten auf deine Antwort");
  });

  it("US-QS-32 · F-0247 · P-10 calm mode shows no line, a count that failed reads unbekannt and never 0", () => {
    expect(countMeta(undefined, requestsMeta)).toBeUndefined();
    showRequests(undefined, 0, "unknown");
    expect(read(screen.getByRole("link", { name: /Anfragen/ }))).toBe("Anfragen");
    expect(read(screen.getByRole("link", { name: /Neu bei Freunden/ }))).toBe(
      "Neu bei Freunden unbekannt",
    );
  });
});

describe("US-QS-32 · F-0247 the rows of Freunde are grouped-list rows that open a page (SG-NAV-04, SG-TOUCH-02)", () => {
  it("US-QS-32 · F-0247 each counted row is a link to its page with a decorative chevron, not a tile and not a layer opener", () => {
    showRequests(2);
    const row = screen.getByRole("link", { name: /Anfragen/ });
    expect(row.getAttribute("href")).toBe("/friends/requests");
    expect(row.getAttribute("aria-haspopup")).toBeNull();
    const icon = row.querySelector("svg.lucide-chevron-right");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("link", { name: /Neu bei Freunden/ }).getAttribute("href")).toBe(
      "/friends/news",
    );
  });

  it("US-QS-32 · F-0247 the exchange rows count in words and lead to the exchange and to the matching offers", () => {
    render(
      <MemoryRouter>
        <ExchangeRows offers={3} matching={1} />
      </MemoryRouter>,
    );
    const offers = screen.getByRole("link", { name: /Tauschbörse/ });
    expect(read(offers)).toBe("Tauschbörse 3 Angebote");
    expect(offers.getAttribute("href")).toBe("/friends/exchange");
    const match = screen.getByRole("link", { name: /Passende Angebote/ });
    expect(read(match)).toBe("Passende Angebote 1 passendes Angebot");
    expect(match.getAttribute("href")).toBe("/friends/match");
  });

  it("US-QS-32 · F-0247 · P-10 an exchange count that failed reads unbekannt, a count of zero reads as none", () => {
    render(
      <MemoryRouter>
        <ExchangeRows offers="unknown" matching={0} />
      </MemoryRouter>,
    );
    expect(read(screen.getByRole("link", { name: /Tauschbörse/ }))).toBe("Tauschbörse unbekannt");
    expect(read(screen.getByRole("link", { name: /Passende Angebote/ }))).toBe(
      "Passende Angebote Keine passenden Angebote",
    );
  });

  it("US-ONB-05 · US-QS-32 · SG-STATE-04 while the exchange is locked the rows say what they do, then the condition, and no count", () => {
    const lock = { purpose: "Tausche Pflanzen.", condition: "Braucht noch 3 Pflanzen." };
    render(
      <MemoryRouter>
        <ExchangeRows offers={undefined} matching={undefined} lock={lock} />
      </MemoryRouter>,
    );
    const offers = screen.getByRole("link", { name: /Tauschbörse/ });
    expect(read(offers)).toBe("Tauschbörse Tausche Pflanzen. Braucht noch 3 Pflanzen.");
    expect(offers.getAttribute("href")).toBe("/friends/exchange");
    expect(read(screen.getByRole("link", { name: /Passende Angebote/ }))).toBe(
      "Passende Angebote Sieh die Angebote deiner Freunde, die zu deiner Wunschliste passen. Braucht noch 3 Pflanzen.",
    );
  });
});

describe("US-QS-32 · F-0249 · F-0373 the row Was Freunde sehen shows the count in every state", () => {
  it('US-QS-32 · F-0249 the row names the count, "0 von 2 Pflanzen geteilt" included, and leads to its page', () => {
    render(
      <MemoryRouter>
        <SharingRow choice="0 von 2 Pflanzen geteilt" everythingPrivate={false} />
      </MemoryRouter>,
    );
    const row = screen.getByRole("link", { name: /Was Freunde sehen/ });
    expect(read(row)).toBe("Was Freunde sehen 0 von 2 Pflanzen geteilt");
    expect(row.getAttribute("href")).toBe("/friends/sharing");
  });

  it("US-QS-32 · F-0373 Alles privat shows only while the switch is on, and the count stays as paused", () => {
    render(
      <MemoryRouter>
        <SharingRow choice="1 von 2 Pflanzen geteilt" everythingPrivate />
      </MemoryRouter>,
    );
    expect(read(screen.getByRole("link", { name: /Was Freunde sehen/ }))).toBe(
      "Was Freunde sehen Alles privat · 1 von 2 Pflanzen geteilt · pausiert",
    );
  });
});

describe("US-QS-20 · US-QS-32 the one line of help leads to its own page (DS-61, HIG: a read topic is a page)", () => {
  it("US-QS-32 the row Freunde und Freigaben is a link to the help page, under the one line of help", () => {
    render(
      <MemoryRouter>
        <HelpRow />
      </MemoryRouter>,
    );
    expect(screen.getByText("Ohne deine Freigabe sieht niemand etwas.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Freunde und Freigaben" }).getAttribute("href")).toBe(
      "/friends/help",
    );
  });
});
