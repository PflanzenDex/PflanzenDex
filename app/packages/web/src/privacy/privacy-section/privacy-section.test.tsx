// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AccountIdProvider } from "@/shared/data";
import {
  readRecentSearches,
  writeRecentSearches,
} from "@/shared/platform/browser/recent-searches/recent-searches";
import { restockKey } from "@/shared/platform/browser/restock-lines/restock-lines";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { PrivacySection } from "./privacy-section";
import { hasErrorMark } from "@/shared/testing/refusal-mark";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";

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

function fakeServer(initial: Deletion = { requested: false }, missingPhotos = 0, photos = 0) {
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
            headers: { "x-missing-photos": String(missingPhotos), "x-photo-count": String(photos) },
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
const sevenDays = () =>
  new Date(Date.now() + 7 * 86_400_000).toLocaleDateString("de-DE", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

describe("US-QS-32 · Q-151 one page Daten und Datenschutz", () => {
  it("US-QS-32 · Q-151 names the five facts as rows of one grouped list, then the rows to download, delete and the privacy settings", async () => {
    fakeServer();
    show();
    expect(await exportRow()).toBeTruthy();
    for (const fact of [
      "Nutzungsanalyse: keine",
      "Letzte Aktivität",
      "Fotos",
      "Was Freunde nie sehen",
      "Bilder von Wikipedia",
    ])
      expect(screen.getByText(fact)).toBeTruthy();
    const facts = screen.getByText("Nutzungsanalyse: keine").closest("ul") as HTMLElement;
    expect(facts.querySelectorAll("li")).toHaveLength(5);
    const privacy = screen.getByRole("link", { name: /^Datenschutz und Empfehlungen/ });
    expect(privacy.getAttribute("href")).toBe("/account/settings/privacy");
    const download = await exportRow();
    const remove = await deleteRow();
    const follows = (a: Node, b: Node) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(follows(download, remove)).not.toBe(0);
    expect(follows(remove, privacy)).not.toBe(0);
    expect(screen.queryByText("Das wird gelöscht:")).toBeNull();
  });

  it("US-QS-32 · SG-BTN-03 the delete row reads 'Konto löschen' without '?', is red, has no chevron and follows the export row", async () => {
    fakeServer();
    show();
    const remove = await deleteRow();
    expect(remove.textContent).toContain("Konto löschen");
    expect(remove.textContent).not.toContain("?");
    expect(remove.className.split(/\s+/)).toContain("text-destructive");
    expect(remove.className.split(/\s+/).some((c) => /^bg-/.test(c))).toBe(false);
    expect(remove.querySelector("svg.lucide-chevron-right")).toBeNull();
    const exportButton = await exportRow();
    expect(
      exportButton.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });
});

describe("US-QS-15 · SG-SHAPE-07 the distances of the page", () => {
  const column = (child: Element) => child.parentElement as HTMLElement;
  const has = (element: Element, cls: string) => element.className.split(/\s+/).includes(cls);

  it("US-QS-15 · the sections stand 24 px apart and take the width of the page, the download layer 12 px apart", async () => {
    fakeServer();
    show();
    const facts = (await screen.findByText("Nutzungsanalyse: keine")).closest("section");
    const page = column(facts as HTMLElement);
    for (const cls of ["flex", "min-w-0", "flex-col", "gap-6"]) expect(has(page, cls)).toBe(true);
    expect(page.className).not.toContain("max-w-");
    await userEvent.click(await exportRow());
    const line = await screen.findByText(/^Ein ZIP-Archiv mit allen deinen Daten, deine Fotos/);
    const layer = column(line.closest("div") as HTMLElement);
    expect(has(layer, "gap-3")).toBe(true);
  });

  it("US-QS-15 · the explanation of the deletion keeps its lines 8 px apart in the small type", async () => {
    fakeServer();
    show();
    await userEvent.click(await deleteRow());
    const goes = await screen.findByText("Das wird gelöscht:");
    const list = column(goes);
    expect(has(list, "gap-2")).toBe(true);
    expect(goes.closest(".text-sm")).not.toBeNull();
  });
});

describe("US-QS-32 · Q-153 · P-08 a failed read of the deletion state", () => {
  it("US-QS-32 · #2800 the row shows no value and no retry under it; the page says it and reads the state again on 'Erneut versuchen'", async () => {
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
    const retry = await screen.findByRole("button", { name: "Erneut versuchen" });
    // The row is one target: no value (not "unbekannt", not "Nicht geladen") and no control beside it.
    expect(remove.textContent).toBe("Konto löschen");
    expect(remove.closest("li")?.querySelector("button:not(:first-child)")).toBeNull();
    expect(screen.queryByText("unbekannt")).toBeNull();
    await userEvent.click(retry);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Erneut versuchen" })).toBeNull(),
    );
    expect(reads).toBe(2);
  });
});

describe("US-ACC-04 download of all own data", () => {
  it("US-ACC-04 · Q-155 one tap fetches the archive, saves it and names the photo count; no second download is offered", async () => {
    stubDownload();
    fakeServer({ requested: false }, 0, 23);
    show();
    await userEvent.click(await exportRow());
    await userEvent.click(await screen.findByRole("button", { name: "Daten herunterladen" }));
    expect(await screen.findByText("Das Archiv ist geladen. Fotos: 23.")).toBeTruthy();
    expect(saved).toHaveBeenCalledWith("pflanzendex-export.zip");
    expect(screen.queryByRole("button", { name: "Daten herunterladen" })).toBeNull();
  });

  it("US-ACC-04 · Q-155 an account without photos reads 'Fotos: keine.'", async () => {
    stubDownload();
    fakeServer();
    show();
    await userEvent.click(await exportRow());
    await userEvent.click(await screen.findByRole("button", { name: "Daten herunterladen" }));
    expect(await screen.findByText("Das Archiv ist geladen. Fotos: keine.")).toBeTruthy();
  });

  it("US-ACC-04 names photos that are missing from the store instead of hiding them (P-10)", async () => {
    stubDownload();
    fakeServer({ requested: false }, 2, 5);
    show();
    await userEvent.click(await exportRow());
    await userEvent.click(await screen.findByRole("button", { name: "Daten herunterladen" }));
    expect(await screen.findByText(/Fotos: 5/)).toBeTruthy();
    expect(screen.getByText(/2 Fotos fehlen im Speicher/)).toBeTruthy();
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

describe("US-ACC-04 · Q-153 deleting the account in one alert", () => {
  it("US-ACC-04 · SG-SHEET-05 one tap on the row opens one alert: 'Abbrechen' has the focus, one line says what happens, no word is typed", async () => {
    fakeServer();
    show();
    await userEvent.click(await deleteRow());
    const alert = await screen.findByRole("alertdialog", { name: "Konto löschen?" });
    expect(alert.textContent).toContain(
      `Dein Konto und alle Daten werden am ${sevenDays()} gelöscht. Bis dahin kannst du es zurücknehmen.`,
    );
    const cancel = within(alert).getByRole("button", { name: "Abbrechen" });
    expect(document.activeElement).toBe(cancel);
    expect(within(alert).queryByRole("textbox")).toBeNull();
    expect(within(alert).queryByRole("button", { name: "Weiter" })).toBeNull();
    const confirm = within(alert).getByRole("button", { name: /^Konto in 7\sTagen löschen$/ });
    expect(confirm.className.split(/\s+/)).toContain("text-destructive");
    expect(confirm.className.split(/\s+/).some((c) => /^bg-/.test(c))).toBe(false);
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
  });

  it("US-ACC-04 · Q14 names what is removed and what stays once, behind 'Mehr erfahren'; the sentence about seven days passes once at most", async () => {
    fakeServer();
    show();
    await userEvent.click(await deleteRow());
    const alert = await screen.findByRole("alertdialog");
    expect(within(alert).getByText("Mehr erfahren")).toBeTruthy();
    expect(within(alert).getByText("Das wird gelöscht:")).toBeTruthy();
    expect(within(alert).getByText("Das bleibt:")).toBeTruthy();
    expect(within(alert).getByText(/abgeschlossene Tausche beim Tauschpartner/)).toBeTruthy();
    expect(alert.textContent).not.toMatch(/Nach der Bestätigung passiert/);
  });

  it("US-ACC-04 the red action requests the deletion once, the alert closes and the row offers 'Löschung zurücknehmen' with the date", async () => {
    const calls = fakeServer();
    show();
    await userEvent.click(await deleteRow());
    await userEvent.click(
      await screen.findByRole("button", { name: /^Konto in 7\sTagen löschen$/ }),
    );
    await waitFor(() => expect(calls).toContain("POST /account/deletion"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    const withdraw = await screen.findByRole("button", { name: /^Löschung zurücknehmen/ });
    expect(withdraw.textContent).toContain("23. Oktober 2026");
    expect(calls.filter((c) => c === "POST /account/deletion")).toHaveLength(1);
  });

  it("US-ACC-04 · SG-SHEET-05 'Abbrechen' and Escape close the alert and request nothing", async () => {
    const calls = fakeServer();
    show();
    await userEvent.click(await deleteRow());
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await userEvent.click(await deleteRow());
    await screen.findByRole("alertdialog");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(calls).not.toContain("POST /account/deletion");
  });

  it("US-ACC-04 a requested deletion shows its date in the row and takes it back in one tap, the row shows the result", async () => {
    const calls = fakeServer({
      requested: true,
      requestedAt: "2026-10-16T10:00:00Z",
      dueAt: "2026-10-23T10:00:00Z",
    });
    show();
    const withdraw = await screen.findByRole("button", { name: /^Löschung zurücknehmen/ });
    expect(withdraw.textContent).toContain("Dein Konto wird am 23. Oktober 2026 gelöscht.");
    await userEvent.click(withdraw);
    expect(await screen.findByText(/Die Löschung ist zurückgenommen/)).toBeTruthy();
    expect(calls).toContain("DELETE /account/deletion");
    expect((await deleteRow()).textContent).toContain("Konto löschen");
  });

  it("US-ACC-04 a refusal of the server stays visible in the alert and nothing is shown as done (P-10)", async () => {
    fakeServer();
    show();
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      init?.method === "POST"
        ? json(400, { error: { code: "input.invalid", text: "x" } })
        : json(200, { requested: false }),
    );
    await userEvent.click(await deleteRow());
    await userEvent.click(
      await screen.findByRole("button", { name: /^Konto in 7\sTagen löschen$/ }),
    );
    expect((await screen.findByRole("alert")).textContent).toMatch(/Eingabe/);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Löschung zurücknehmen/ })).toBeNull();
  });
});

describe("US-ENT-13 the recent searches and the account deletion", () => {
  const confirmDeletion = async () => {
    await userEvent.click(await deleteRow());
    await userEvent.click(
      await screen.findByRole("button", { name: /^Konto in 7\sTagen löschen$/ }),
    );
  };
  const inAccount = () => {
    writeRecentSearches("acc-1", ["Aloe"]);
    writeRecentSearches("acc-2", ["Hoya"]);
    render(
      <MemoryRouter>
        <LayerHost>
          <AccountIdProvider account="acc-1">
            <PrivacySection api="http://api" token={token} />
          </AccountIdProvider>
        </LayerHost>
      </MemoryRouter>,
    );
  };
  afterEach(() => window.localStorage.clear());

  it("US-ENT-13 an accepted request drops the list of this account at once; taking it back does not restore it", async () => {
    fakeServer();
    inAccount();
    await confirmDeletion();
    const withdraw = await screen.findByRole("button", { name: /^Löschung zurücknehmen/ });
    expect(readRecentSearches("acc-1")).toEqual([]);
    expect(readRecentSearches("acc-2")).toEqual(["Hoya"]);
    await userEvent.click(withdraw);
    expect(await screen.findByText(/Die Löschung ist zurückgenommen/)).toBeTruthy();
    expect(readRecentSearches("acc-1")).toEqual([]);
  });

  it("US-WUN-02 an accepted request drops the restock lines of this account only", async () => {
    fakeServer();
    inAccount();
    window.localStorage.setItem(restockKey("acc-1"), "[]");
    window.localStorage.setItem(restockKey("acc-2"), "[]");
    await confirmDeletion();
    await screen.findByRole("button", { name: /^Löschung zurücknehmen/ });
    expect(window.localStorage.getItem(restockKey("acc-1"))).toBeNull();
    expect(window.localStorage.getItem(restockKey("acc-2"))).toBe("[]");
  });

  it("US-ENT-13 a failed request keeps the list", async () => {
    fakeServer();
    inAccount();
    await deleteRow();
    vi.mocked(fetch).mockImplementation(async (_url, init) =>
      init?.method === "POST"
        ? json(400, { error: { code: "input.invalid", text: "x" } })
        : json(200, { requested: false }),
    );
    await confirmDeletion();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(readRecentSearches("acc-1")).toEqual(["Aloe"]);
  });
});

describe("US-QS-32 · SG-STATE-03 a refusal in the privacy sheets", () => {
  it("US-QS-32 · SG-STATE-03 a refused download is the error notice with its mark", async () => {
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
    expect(hasErrorMark(await screen.findByRole("alert"))).toBe(true);
  });

  it("US-ACC-04 · P-10 a refused withdrawal from the row is the error notice with its mark, and the date stays", async () => {
    fakeServer();
    vi.mocked(fetch).mockImplementation(async (_url, init) =>
      init?.method === "DELETE"
        ? json(400, { error: { code: "input.invalid", text: "x" } })
        : json(200, {
            requested: true,
            requestedAt: "2026-10-16T10:00:00Z",
            dueAt: "2026-10-23T10:00:00Z",
          }),
    );
    show();
    await userEvent.click(await screen.findByRole("button", { name: /^Löschung zurücknehmen/ }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Eingabe/);
    expect(hasErrorMark(alert)).toBe(true);
    expect(screen.queryByText(/Die Löschung ist zurückgenommen/)).toBeNull();
    const row = screen.getByRole("button", { name: /^Löschung zurücknehmen/ });
    expect(row.textContent).toContain("Dein Konto wird am 23. Oktober 2026 gelöscht.");
  });

  it("US-QS-32 · SG-STATE-03 a refused deletion is the error notice with its mark, inside the alert", async () => {
    fakeServer();
    show();
    vi.mocked(fetch).mockImplementation(async (_url, init) =>
      init?.method === "POST"
        ? json(400, { error: { code: "input.invalid", text: "x" } })
        : json(200, { requested: false }),
    );
    await userEvent.click(await deleteRow());
    await userEvent.click(
      await screen.findByRole("button", { name: /^Konto in 7\sTagen löschen$/ }),
    );
    const alert = await screen.findByRole("alert");
    expect(hasErrorMark(alert)).toBe(true);
    expect(screen.getByRole("alertdialog").contains(alert)).toBe(true);
  });
});

describe("US-QS-30 the row that takes a deletion back needs a connection (US-ACC-04)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline 'Löschung zurücknehmen' says why and sends nothing", async () => {
    const calls = fakeServer({
      requested: true,
      requestedAt: "2026-10-16T10:00:00Z",
      dueAt: "2026-10-23T10:00:00Z",
    });
    show();
    const withdraw = await screen.findByRole("button", { name: /^Löschung zurücknehmen/ });
    goOffline();
    expectInactiveOffline(withdraw);
    await userEvent.click(withdraw);
    expect(calls).not.toContain("DELETE /account/deletion");
  });
});
