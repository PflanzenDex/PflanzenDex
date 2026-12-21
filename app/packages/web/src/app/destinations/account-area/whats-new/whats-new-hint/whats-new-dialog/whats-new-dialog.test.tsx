// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { NewsEntry } from "../../news-lines.mjs";
import { WhatsNewDialog } from "./whats-new-dialog";

afterEach(cleanup);

const entry = (line: string, title?: string): NewsEntry => ({
  ...(title === undefined ? {} : { title }),
  line,
  area: "Heute",
  kind: "feature",
  highlight: false,
  heading: null,
});

function renderDialog(lines: readonly NewsEntry[]) {
  return render(
    <MemoryRouter>
      <WhatsNewDialog
        open
        onOpenChange={() => undefined}
        lines={lines}
        version="1.2.3"
        opener={{ current: null }}
      />
    </MemoryRouter>,
  );
}

describe("US-QS-27 · issue 2015 the dialog of Heute shows the title of a titled line above its sentence", () => {
  it("US-QS-27 a line with a title shows the title, then the sentence", () => {
    renderDialog([entry("Ohne Verbindung warten deine Eingaben.", "Offline-Hinweis")]);
    const dialog = screen.getByRole("dialog", { name: "Neu in PflanzenDéx" });
    const item = within(dialog).getByRole("listitem");
    expect(item.textContent).toBe("Offline-HinweisOhne Verbindung warten deine Eingaben.");
    expect(item.querySelector("p")?.textContent).toBe("Ohne Verbindung warten deine Eingaben.");
  });

  it("US-QS-27 a line without a title shows its text alone, as before", () => {
    renderDialog([entry("Eine ältere Zeile.")]);
    const item = within(screen.getByRole("dialog")).getByRole("listitem");
    expect(item.textContent).toBe("Eine ältere Zeile.");
  });

  it("US-QS-27 the link to the page stays: Alle Neuerungen", () => {
    renderDialog([entry("Ohne Verbindung warten deine Eingaben.", "Offline-Hinweis")]);
    expect(
      within(screen.getByRole("dialog"))
        .getByRole("link", { name: "Alle Neuerungen" })
        .getAttribute("href"),
    ).toBe("/account/news");
  });
});
