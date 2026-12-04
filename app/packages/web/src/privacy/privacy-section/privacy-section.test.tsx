// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { PrivacySection } from "./privacy-section";

beforeAll(() => {
  // jsdom has no matchMedia; a wide screen shows the layers as panes (US-QS-15), a dialog would hide the rest.
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});

const token = async () => "tok";
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers }));

type Deletion = { requested: false } | { requested: true; requestedAt: string; dueAt: string };

function fakeServer(initial: Deletion = { requested: false }, missingPhotos = 0) {
  let state = initial;
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? "GET";
      calls.push(`${method} ${path}`);
      if (path === "/account/deletion" && method === "GET") return json(200, state);
      if (path === "/account/deletion" && method === "POST") {
        expect(JSON.parse(String(init?.body))).toEqual({ confirm: true });
        state = {
          requested: true,
          requestedAt: "2026-10-16T10:00:00Z",
          dueAt: "2026-10-23T10:00:00Z",
        };
        return json(200, state);
      }
      if (path === "/account/deletion" && method === "DELETE") {
        state = { requested: false };
        return json(200, state);
      }
      if (path === "/account/export")
        return Promise.resolve(
          new Response(new Blob(["zip"]), {
            status: 200,
            headers: { "x-missing-photos": String(missingPhotos) },
          }),
        );
      return json(404, {});
    }),
  );
  return calls;
}

const saved = vi.fn();
function stubDownload() {
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved(this.download);
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  saved.mockClear();
});

// The section sits in the frame of the account area (US-QS-15), so a layer opens in its pane.
const show = () =>
  render(
    <MemoryRouter>
      <LayerHost>
        <PrivacySection api="http://api" token={token} />
      </LayerHost>
    </MemoryRouter>,
  );
const exportRow = () => screen.findByRole("button", { name: /^Meine Daten herunterladen/ });
const deleteRow = () => screen.findByRole("button", { name: /^Konto löschen/ });

describe("US-QS-17 Meine Daten as two rows", () => {
  it("US-QS-17 · US-QS-15 shows two rows, each opens its own layer; nothing of the layers shows before", async () => {
    fakeServer();
    show();
    expect(await exportRow()).toBeTruthy();
    expect(await deleteRow()).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Daten herunterladen" })).toBeNull();
    expect(screen.queryByText("Das wird gelöscht:")).toBeNull();
  });

  it("US-QS-15 the two rows take their columns from the width of their container, not the window: a pane beside them keeps one column (issue 1640)", async () => {
    fakeServer();
    show();
    const grid = (await exportRow()).closest(".grid") as HTMLElement;
    expect(grid.parentElement?.className.split(" ")).toContain("@container");
    expect(grid.className.split(" ")).toContain("@lg:grid-cols-2");
    expect(grid.className.split(" ").filter((c) => /^(sm|md|lg|xl):/.test(c))).toEqual([]);
  });
});

describe("US-QS-32 · SG-BTN-03 the deletion is a red plain button below the export", () => {
  it("US-QS-32 · SG-BTN-03 the delete control of Meine Daten reads 'Konto löschen' without '?', is red and follows the export row", async () => {
    fakeServer();
    show();
    const remove = await deleteRow();
    expect(remove.textContent).toBe("Konto löschen");
    // The opener of the deletion layer: Back returns the focus here when the page remounts (issue 1363).
    expect(remove.id).toBe("delete-opener");
    expect(remove.className.split(/\s+/)).toContain("text-destructive");
    expect(remove.className.split(/\s+/).some((c) => /^bg-/.test(c))).toBe(false);
    const exportButton = await exportRow();
    expect(
      exportButton.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });
});

describe("US-QS-32 · P-08 a failed read of the deletion state", () => {
  it("US-QS-32 the row says Nicht geladen with its retry instead of unbekannt, and the retry reads the state again", async () => {
    fakeServer();
    let reads = 0;
    const real = vi.mocked(fetch).getMockImplementation();
    if (!real) throw new Error("fetch is not stubbed");
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (
        new URL(String(url)).pathname === "/account/deletion" &&
        (init?.method ?? "GET") === "GET"
      ) {
        reads += 1;
        if (reads === 1)
          return json(500, { error: { code: "system.database_unavailable", text: "x" } });
      }
      return real(url, init);
    });
    show();
    const remove = await deleteRow();
    expect(await screen.findByText("Nicht geladen")).toBeTruthy();
    expect(remove.parentElement?.textContent).not.toContain("unbekannt");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen: Konto löschen" }));
    expect(await screen.findByText("Noch nichts vorgemerkt")).toBeTruthy();
    expect(reads).toBe(2);
  });
});

describe("US-ACC-04 download of all own data", () => {
  it("US-ACC-04 one tap fetches the archive, saves it and says what it holds", async () => {
    stubDownload();
    fakeServer();
    show();
    await userEvent.click(await exportRow());
    await userEvent.click(await screen.findByRole("button", { name: "Daten herunterladen" }));
    expect(await screen.findByText(/Alle deine Fotos sind dabei/)).toBeTruthy();
    expect(saved).toHaveBeenCalledWith("pflanzendex-export.zip");
  });

  it("US-ACC-04 names photos that are missing from the store instead of hiding them (P-10)", async () => {
    stubDownload();
    fakeServer({ requested: false }, 2);
    show();
    await userEvent.click(await exportRow());
    await userEvent.click(await screen.findByRole("button", { name: "Daten herunterladen" }));
    expect(await screen.findByText(/2 Fotos fehlen im Speicher/)).toBeTruthy();
  });

  it("US-ACC-04 a failing download shows the error and saves nothing", async () => {
    stubDownload();
    fakeServer();
    vi.mocked(fetch).mockImplementation(async (url) =>
      new URL(String(url)).pathname === "/account/export"
        ? json(502, { error: { code: "media.storage_unavailable", text: "x" } })
        : json(200, { requested: false }),
    );
    show();
    await userEvent.click(await exportRow());
    await userEvent.click(await screen.findByRole("button", { name: "Daten herunterladen" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Bild|Speicher/i);
    expect(saved).not.toHaveBeenCalled();
  });
});

describe("US-ACC-04 deleting the account", () => {
  it("US-QS-17 · US-QS-15 step one names the next step in one line, the lists sit behind Mehr erfahren", async () => {
    fakeServer();
    show();
    await userEvent.click(await deleteRow());
    expect(await screen.findByText(/steht hinter „Mehr erfahren“/)).toBeTruthy();
    expect(screen.getByText("Mehr erfahren")).toBeTruthy();
    expect(screen.getByText("Das wird gelöscht:")).toBeTruthy();
  });

  it("US-ACC-04 names what is removed and what stays before anything can be confirmed", async () => {
    fakeServer();
    show();
    await userEvent.click(await deleteRow());
    expect(await screen.findByText("Das wird gelöscht:")).toBeTruthy();
    expect(screen.getByText("Das bleibt:")).toBeTruthy();
    expect(screen.getByText(/abgeschlossene Tausche beim Tauschpartner/)).toBeTruthy();
    expect(screen.queryByLabelText("Zur Bestätigung LÖSCHEN eingeben")).toBeNull();
  });

  it("US-ACC-04 asks for the typed confirmation word in a second step and only then requests the deletion", async () => {
    const calls = fakeServer();
    show();
    await userEvent.click(await deleteRow());
    await userEvent.click(await screen.findByRole("button", { name: "Weiter" }));
    const confirm = await screen.findByRole("button", { name: "Konto in 7 Tagen löschen" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(screen.getByLabelText("Zur Bestätigung LÖSCHEN eingeben"), "löschen");
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(calls).not.toContain("POST /account/deletion");
    await userEvent.clear(screen.getByLabelText("Zur Bestätigung LÖSCHEN eingeben"));
    await userEvent.type(screen.getByLabelText("Zur Bestätigung LÖSCHEN eingeben"), "LÖSCHEN");
    await userEvent.click(confirm);
    await waitFor(() => expect(calls).toContain("POST /account/deletion"));
    expect(await screen.findByText(/werden am/)).toBeTruthy();
    expect(screen.getAllByText(/23\. Oktober 2026/).length).toBeGreaterThan(0);
  });

  it("US-QS-32 · SG-SHEET-04 the actions of the deletion are in the bar: Abbrechen leads, Weiter then the red action trails; Zurück is a plain button under the field (issue 2024)", async () => {
    fakeServer();
    show();
    await userEvent.click(await deleteRow());
    const next = await screen.findByRole("button", { name: "Weiter" });
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(cancel.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // One top bar holds both: Abbrechen in its leading cell, the confirming action in its trailing cell (SG-SHEET-04).
    expect(cancel.closest("[data-top-bar]")).not.toBeNull();
    expect(cancel.closest("[data-top-bar]")).toBe(next.closest("[data-top-bar]"));
    expect(document.querySelector("[class*='sticky'][class*='bottom-0']")).toBeNull();
    await userEvent.click(next);
    // "7 Tagen" is joined by a no-break space (SG-TYPE-07).
    const confirm = await screen.findByRole("button", { name: /^Konto in 7\sTagen löschen$/ });
    expect(confirm.className.split(/\s+/)).toContain("bg-destructive");
    expect(cancel.closest("[data-top-bar]")).toBe(confirm.closest("[data-top-bar]"));
    const back = screen.getByRole("button", { name: "Zurück" });
    expect(back.closest("[data-top-bar]")).toBeNull();
    await userEvent.click(back);
    expect(await screen.findByRole("button", { name: "Weiter" })).toBeTruthy();
  });

  it("US-QS-32 · SG-SHEET-04 Abbrechen of the deletion bar closes the layer and requests nothing", async () => {
    const calls = fakeServer();
    show();
    await userEvent.click(await deleteRow());
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull());
    expect(calls).not.toContain("POST /account/deletion");
  });

  it("US-ACC-04 shows the deadline of a requested deletion in its row and takes it back on request", async () => {
    const calls = fakeServer({
      requested: true,
      requestedAt: "2026-10-16T10:00:00Z",
      dueAt: "2026-10-23T10:00:00Z",
    });
    show();
    expect(await screen.findByText(/Löschung vorgemerkt für 23\. Oktober 2026/)).toBeTruthy();
    await userEvent.click(await deleteRow());
    await userEvent.click(await screen.findByRole("button", { name: "Löschung zurücknehmen" }));
    expect(await screen.findByText(/Die Löschung ist zurückgenommen/)).toBeTruthy();
    expect(calls).toContain("DELETE /account/deletion");
    expect(await screen.findByText(/Noch nichts vorgemerkt/)).toBeTruthy();
  });

  it("US-ACC-04 a refusal of the server stays visible and nothing is shown as done (P-10)", async () => {
    fakeServer();
    show();
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      init?.method === "POST"
        ? json(400, { error: { code: "input.invalid", text: "x" } })
        : json(200, { requested: false }),
    );
    await userEvent.click(await deleteRow());
    await userEvent.click(await screen.findByRole("button", { name: "Weiter" }));
    await userEvent.type(
      await screen.findByLabelText("Zur Bestätigung LÖSCHEN eingeben"),
      "LÖSCHEN",
    );
    await userEvent.click(screen.getByRole("button", { name: "Konto in 7 Tagen löschen" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Eingabe/);
    expect(screen.queryByText(/Die Löschung ist vorgemerkt/)).toBeNull();
  });
});
