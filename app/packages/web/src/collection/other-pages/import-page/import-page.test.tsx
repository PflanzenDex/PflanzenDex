// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ERROR_TEXTS, IMPORT_LIMITS, type PreviewRow } from "@pflanzendex/core";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider, forgetRepeatKeys } from "@/shared/data";
import { GENERIC_ERROR_TEXT } from "@/shared/lib/error-text";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { ImportPage } from "./import-page";
import { ImportWaiting } from "./import-page.waiting";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { TEMPLATE_HEADER } from "./import-api";
import { hasErrorMark } from "@/shared/testing/refusal-mark";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";

// US-BES-18 (FR-BES-26): the import page through what the keeper sees. A fake server answers the preview the way the API
// does with the fixes it is sent, and the confirmation with what the test chose.
const API = "http://api";
const TOKEN = async () => "tok";
const MON = "11111111-1111-4111-8111-111111111111";
const FICUS = "22222222-2222-4222-8222-222222222222";
const HEADER = "Art;Kennzeichen;Standort;Fangdatum;Notizen";
const CSV = [
  HEADER,
  "Monstera;Lulu;;;",
  "Ficus lyrata;Pit;Balkon;2026-03-01;",
  "Ficus lyrata;;;;",
  "Kaktus;;;;",
].join("\n");

type Override = { line: number; speciesId?: string; marker?: string; skip?: boolean };
type Body = {
  csv?: string;
  overrides?: Override[];
  markers?: { specimenId: string; marker: string }[];
  rows?: { line: number }[];
};
type Sent = { path: string; body: Body; key: string | null };

const row = (over: Partial<PreviewRow> & { line: number }): PreviewRow => ({
  state: "ready",
  species: { name: "", id: null, candidates: [], more: false },
  nickname: null,
  marker: null,
  specimenName: null,
  location: null,
  catchDate: null,
  notes: null,
  reasons: [],
  ...over,
});

/** The rows of the file before any fix: a partial name, a ready row, a row without a marker, an unknown species. */
const FILE_ROWS: PreviewRow[] = [
  row({
    line: 2,
    state: "flagged",
    species: {
      name: "Monstera",
      id: null,
      candidates: [{ id: MON, name: "Fensterblatt" }],
      more: false,
    },
    nickname: "Lulu",
    reasons: [{ code: "import.species_candidates", field: "species", value: "Monstera" }],
  }),
  row({
    line: 3,
    species: { name: "Ficus lyrata", id: FICUS, candidates: [], more: false },
    nickname: "Pit",
    marker: "Pit",
    specimenName: "Geigenfeige – Pit",
    location: { id: null, name: "Balkon", isNew: true },
    catchDate: "2026-03-01",
  }),
  row({
    line: 4,
    state: "flagged",
    species: { name: "Ficus lyrata", id: FICUS, candidates: [], more: false },
    specimenName: "Geigenfeige",
    reasons: [{ code: "specimen.marker_required", field: "nickname" }],
  }),
  row({
    line: 5,
    state: "flagged",
    species: { name: "Kaktus", id: null, candidates: [], more: false },
    reasons: [{ code: "import.species_not_found", field: "species", value: "Kaktus" }],
  }),
];

/** One fix applied the way the server applies it: a chosen species, a marker, a skip (US-BES-18). */
function fixed(r: PreviewRow, fix: Override | undefined): PreviewRow {
  if (!fix) return r;
  if (fix.skip === true)
    return row({ line: r.line, state: "skipped", species: { ...r.species, candidates: [] } });
  if (fix.speciesId === MON && r.line === 2)
    return row({
      line: 2,
      species: { name: "Monstera", id: MON, candidates: [], more: false },
      nickname: "Lulu",
      specimenName: "Fensterblatt – Lulu",
      location: null,
    });
  if (fix.marker && r.line === 4)
    return row({
      ...r,
      state: "ready",
      marker: fix.marker,
      specimenName: `Geigenfeige – ${fix.marker}`,
      reasons: [],
    });
  return r;
}

interface Opts {
  rows?: PreviewRow[];
  /** A marker the file needs for an existing specimen (US-BES-03), until it is answered. */
  missing?: { id: string; name: string };
  /** The preview refuses every request that carries an answer, as the API does for a specimen that is gone (`specimen.not_found`). */
  refuseMarkers?: boolean;
  previewFails?: number;
  /** The preview answers after this promise settles, from the second request on (the first shows the page). */
  holdFixes?: Promise<void>;
  confirmFails?: number;
  /** Answers of the confirmation that are `idempotency.key_conflict` (the key came back with another body, US-QS-03). */
  confirmConflicts?: number;
  /** Rows the confirmation says were there already, and rows it refuses (P-10). */
  skipOnConfirm?: number[];
  refuseOnConfirm?: number[];
}

/** The fake API of the import: the preview answers the fixes, the confirmation answers the rows it got. */
function server(opts: Opts = {}) {
  const sent: Sent[] = [];
  let previewFails = opts.previewFails ?? 0;
  let confirmFails = opts.confirmFails ?? 0;
  let confirmConflicts = opts.confirmConflicts ?? 0;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? (JSON.parse(String(init.body)) as Body) : {};
      const key = new Headers(init?.headers).get("Idempotency-Key");
      sent.push({ path, body, key });
      if (path === "/specimens/import/preview") {
        if (previewFails-- > 0) return Promise.reject(new TypeError("Failed to fetch"));
        if (opts.refuseMarkers && (body.markers ?? []).length > 0)
          return json(404, { error: { code: "specimen.not_found", text: "x" } });
        if (opts.holdFixes && (body.overrides ?? []).length > 0) await opts.holdFixes;
        return json(200, previewAnswer(body, opts));
      }
      if (path === "/specimens/import") {
        if (confirmFails-- > 0) return Promise.reject(new TypeError("Failed to fetch"));
        if (confirmConflicts-- > 0)
          return json(409, { error: { code: "idempotency.key_conflict", text: "x" } });
        return json(200, confirmAnswer(body, opts));
      }
      return json(404, { error: { code: "system.not_found", text: "x" } });
    }),
  );
  return sent;
}

const json = (status: number, value: unknown) => Response.json(value, { status });

function previewAnswer(body: Body, opts: Opts) {
  const fixes = new Map((body.overrides ?? []).map((o) => [o.line, o] as const));
  const rows = (opts.rows ?? FILE_ROWS).map((r) => fixed(r, fixes.get(r.line)));
  const answered = new Set((body.markers ?? []).map((m) => m.specimenId));
  const markers =
    opts.missing && !answered.has(opts.missing.id)
      ? [{ speciesId: FICUS, speciesName: "Geigenfeige", missing: [opts.missing] }]
      : [];
  const count = (state: string) => rows.filter((r) => r.state === state).length;
  return {
    rows,
    counts: {
      ready: count("ready"),
      flagged: count("flagged"),
      alreadyThere: count("already_there"),
      skipped: count("skipped"),
    },
    newLocations: rows.some((r) => r.location?.isNew && r.state !== "skipped") ? ["Balkon"] : [],
    markers,
  };
}

function confirmAnswer(body: Body, opts: Opts) {
  const lines = (body.rows ?? []).map((r) => r.line);
  const refused = (opts.refuseOnConfirm ?? []).filter((l) => lines.includes(l));
  const skipped = (opts.skipOnConfirm ?? []).filter((l) => lines.includes(l));
  const created = lines
    .filter((l) => !refused.includes(l) && !skipped.includes(l))
    .map((line) => ({ line, id: `new-${line}`, name: `Pflanze ${line}` }));
  return {
    created,
    skipped: skipped.map((line) => ({ line })),
    refused: refused.map((line) => ({ line, code: "location.not_found" })),
    locationsCreated: ["Balkon"],
    unusedMarkers: [],
  };
}

function Address() {
  const at = useLocation();
  return <p data-testid="address">{`${at.pathname}${at.search}`}</p>;
}

function show(features: Record<string, boolean> = { csv_import: true }) {
  return render(
    <MemoryRouter initialEntries={["/collection/import"]}>
      <FeaturesProvider features={features}>
        <AnnouncerProvider>
          <Routes>
            <Route path="/collection/import" element={<ImportPage api={API} token={TOKEN} />} />
            <Route path="/collection" element={<Address />} />
          </Routes>
        </AnnouncerProvider>
      </FeaturesProvider>
    </MemoryRouter>,
  );
}

const user = () => userEvent.setup();
const isDisabled = (el: HTMLElement) => (el as HTMLButtonElement).disabled;
const fileOf = (text: string, name = "pflanzen.csv") =>
  new File([text], name, { type: "text/csv" });
const reviewButton = () => screen.getByRole("button", { name: "Vorschau ansehen" });
const rowOf = (line: number): HTMLElement => {
  const el = document.getElementById(`import-row-${line}`);
  if (!el) throw new Error(`row ${line} is not on the page`);
  return el;
};
/** The bytes of a Blob (jsdom's Blob has no `arrayBuffer`): the byte order mark shows only here, `text()` reads it away. */
const bytesOf = (blob: Blob | undefined): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob ?? new Blob());
  });
const sentTo = (sent: Sent[], path: string) => sent.filter((s) => s.path === path);

/** Picks the file and asks for the preview; returns once the preview is on the screen. */
async function previewOfCsv(text = CSV) {
  const u = user();
  await u.upload(screen.getByLabelText("Datei wählen"), fileOf(text));
  await waitFor(() => expect(isDisabled(reviewButton())).toBe(false));
  await u.click(reviewButton());
  await screen.findByRole("heading", { name: "Vorschau" });
  return u;
}

beforeEach(() => {
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  // The held key of a confirmation lives in the registry, not in the page (US-QS-03): leave it empty for the next test.
  forgetRepeatKeys();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (URL as { createObjectURL?: unknown }).createObjectURL;
  delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
});

describe("US-BES-18 the import page follows its keeper switch and offers the template", () => {
  it("US-BES-18 with the keeper switch csv_import off the address leads to the collection", () => {
    server();
    show({ csv_import: false });
    expect(screen.getByTestId("address").textContent).toBe("/collection");
  });

  it("US-QS-32 the CSV field is a group named 'CSV-Datei' whose input is named by its face 'Datei wählen' (issue 1981)", () => {
    server();
    show();
    const group = screen.getByRole("group", { name: "CSV-Datei" });
    expect(within(group).getByLabelText("Datei wählen").getAttribute("type")).toBe("file");
  });

  it("US-BES-18 the template is generated in the browser and holds only the header line", async () => {
    const created: Blob[] = [];
    const names: string[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => (created.push(blob), "blob:template"));
    URL.revokeObjectURL = vi.fn();
    vi.mocked(HTMLAnchorElement.prototype.click).mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    server();
    show();
    await user().click(screen.getByRole("button", { name: "Vorlage herunterladen" }));
    expect(created).toHaveLength(1);
    expect(await created[0]?.text()).toBe(`${TEMPLATE_HEADER}\n`);
    expect(TEMPLATE_HEADER).toBe(HEADER);
    expect(names).toEqual(["pflanzen-vorlage.csv"]);
  });

  it("US-BES-18 the first step shows one line of help; the columns and limits open behind Mehr erfahren (US-QS-15)", () => {
    server();
    show();
    expect(screen.getByText("Nur die Spalte „Art“ ist Pflicht.")).toBeTruthy();
    const details = screen.getByText("Mehr erfahren").closest("details");
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain("Art (Pflichtfeld)");
    expect(details?.textContent).toContain("höchstens 500 Pflanzen");
  });

  it("US-BES-18 the help names the columns in the words of the app and says that the older words still count (issue 1948)", () => {
    server();
    show();
    const text = screen.getByText("Mehr erfahren").closest("details")?.textContent ?? "";
    expect(text).toContain(
      "Kennzeichen: zum Beispiel eine Farbe. Leer lassen, wenn die Pflanze keins braucht.",
    );
    expect(text).toContain(
      "Fangdatum: seit wann du die Pflanze hast, als TT.MM.JJJJ oder JJJJ-MM-TT. Leer heißt heute.",
    );
    expect(text).not.toContain("Spitzname:");
    expect(text).not.toContain("Kaufdatum:");
    // The note about the older words stands after the list of columns and before the limits.
    const older = text.indexOf("Auch „Spitzname“ und „Kaufdatum“ gelten weiter.");
    expect(older).toBeGreaterThan(text.indexOf("Notizen: freier Text"));
    expect(older).toBeLessThan(text.indexOf("höchstens 500 Pflanzen"));
  });

  it("US-BES-18 a file over 1 MB is refused in the browser with the server's text, and nothing is sent", async () => {
    const sent = server();
    show();
    const big = new File([new Uint8Array(IMPORT_LIMITS.bytes + 1)], "gross.csv", {
      type: "text/csv",
    });
    await user().upload(screen.getByLabelText("Datei wählen"), big);
    expect(await screen.findByText(ERROR_TEXTS["import.too_large"])).toBeTruthy();
    expect(isDisabled(reviewButton())).toBe(true);
    expect(sent).toHaveLength(0);
    // The message belongs to the file field and stands under it (US-QS-32 · SG-FORM-05).
    const stack = screen.getByRole("alert").parentElement;
    expect(stack?.contains(screen.getByLabelText("Datei wählen"))).toBe(true);
  });

  it("US-BES-18 a file the browser cannot read says so in the choice with the general text, and nothing is sent", async () => {
    const sent = server();
    show();
    const unreadable = Object.assign(fileOf(CSV), {
      text: () => Promise.reject(new Error("unreadable")),
    });
    await user().upload(screen.getByLabelText("Datei wählen"), unreadable);
    expect(await screen.findByText(GENERIC_ERROR_TEXT)).toBeTruthy();
    expect(isDisabled(reviewButton())).toBe(true);
    expect(sent).toHaveLength(0);
  });

  it("US-BES-18 choosing no file again drops the chosen file, and the review waits for a new one", async () => {
    server();
    show();
    const input = screen.getByLabelText("Datei wählen");
    await user().upload(input, fileOf(CSV));
    await waitFor(() => expect(isDisabled(reviewButton())).toBe(false));
    fireEvent.change(input, { target: { files: [] } });
    await waitFor(() => expect(isDisabled(reviewButton())).toBe(true));
  });
});

describe("US-BES-18 the preview shows counts, new locations and reasons in German", () => {
  it("US-BES-18 the preview says what is ready, faulty and new, and each reason by its text with the cell, never by its code", async () => {
    server();
    show();
    await previewOfCsv();
    expect(screen.getByText("1 bereit")).toBeTruthy();
    expect(screen.getByText("3 fehlerhaft")).toBeTruthy();
    expect(screen.queryByText(/markiert/)).toBeNull();
    expect(screen.getByText("0 übersprungen")).toBeTruthy();
    expect(screen.getByText("„Balkon“ wird neu angelegt, ohne Lichtzone.")).toBeTruthy();
    expect(
      screen.getByText("Art „Kaktus“ steht nicht im Katalog. Berichtige den Namen in der Datei."),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Art „Monstera“ ist nicht eindeutig. Wähle eine der Arten oder schreibe den Namen in der Datei genauer.",
      ),
    ).toBeTruthy();
    expect(screen.getByText(ERROR_TEXTS["specimen.marker_required"])).toBeTruthy();
    expect(
      screen.queryByText(/import\.species_not_found|specimen\.marker_required|\{value\}/),
    ).toBeNull();
  });

  it("US-BES-18 a faulty row has its own mark: the word fehlerhaft with a hidden circle-alert icon in the destructive colour (SG-STATE-03)", async () => {
    server();
    show();
    await previewOfCsv();
    for (const line of [2, 4, 5]) {
      const word = within(rowOf(line)).getByText("fehlerhaft");
      const icon = word.parentElement?.querySelector("svg");
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
      expect(icon?.getAttribute("class")).toContain("text-destructive");
    }
    // A ready row has the word and no error mark.
    const ready = within(rowOf(3)).getByText("bereit");
    expect(ready.parentElement?.querySelector("svg")).toBeNull();
  });

  it("US-BES-18 the faulty rows come first, each group in file order", async () => {
    server();
    show();
    await previewOfCsv();
    const order = [...document.querySelectorAll('[id^="import-row-"]')].map((el) => el.id);
    expect(order).toEqual(["import-row-2", "import-row-4", "import-row-5", "import-row-3"]);
  });

  it("US-BES-18 a faulty row offers only what exists on it: its candidates and a marker field, no skip; a ready row can be skipped", async () => {
    server();
    show();
    await previewOfCsv();
    const skip = (line: number) =>
      within(rowOf(line)).queryByRole("button", { name: "Zeile überspringen" });
    for (const line of [2, 4, 5]) expect(skip(line)).toBeNull();
    expect(skip(3)).toBeTruthy();
    expect(
      within(rowOf(2)).getByRole("button", { name: "Diese Art wählen: Fensterblatt" }),
    ).toBeTruthy();
    expect(within(rowOf(4)).getByLabelText("Kennzeichen")).toBeTruthy();
    expect(within(rowOf(5)).queryByRole("button")).toBeNull();
  });

  it("US-BES-18 the preview moves the focus to its heading on arrival", async () => {
    server();
    show();
    await previewOfCsv();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Vorschau" }));
  });

  it("US-BES-18 the faulty rows are said not to be imported, before the keeper confirms", async () => {
    server();
    show();
    await previewOfCsv();
    expect(screen.getByText("3 fehlerhafte Zeilen werden nicht importiert.")).toBeTruthy();
    expect(isDisabled(screen.getByRole("button", { name: "1 Pflanze importieren" }))).toBe(false);
  });

  it("US-BES-18 one faulty row says so in the singular", async () => {
    server({ rows: FILE_ROWS.filter((r) => r.line === 2 || r.line === 3) });
    show();
    await previewOfCsv();
    expect(screen.getByText("1 fehlerhaft")).toBeTruthy();
    expect(screen.getByText("1 fehlerhafte Zeile wird nicht importiert.")).toBeTruthy();
  });

  it("US-BES-18 'Andere Datei wählen' leaves the preview: the file stays chosen, and reviewing it again asks the server anew", async () => {
    const sent = server();
    show();
    await previewOfCsv();
    await user().click(screen.getByRole("button", { name: "Andere Datei wählen" }));
    expect(screen.queryByRole("heading", { name: "Vorschau" })).toBeNull();
    expect(isDisabled(reviewButton())).toBe(false);
    await user().click(reviewButton());
    await screen.findByRole("heading", { name: "Vorschau" });
    expect(sentTo(sent, "/specimens/import/preview")).toHaveLength(2);
  });
});

describe("US-BES-18 each fix sends the file again and shows the new answer", () => {
  it("US-BES-18 a chosen candidate is sent as the species of its row, and the row is ready", async () => {
    const sent = server();
    show();
    await previewOfCsv();
    await user().click(
      within(rowOf(2)).getByRole("button", { name: "Diese Art wählen: Fensterblatt" }),
    );
    await waitFor(() => expect(screen.getByText("2 bereit")).toBeTruthy());
    const last = sentTo(sent, "/specimens/import/preview").at(-1);
    expect(last?.body.overrides).toContainEqual({ line: 2, speciesId: MON });
    expect(within(rowOf(2)).getByText("bereit")).toBeTruthy();
  });

  it("US-BES-18 a fixed row that changes its place keeps the focus: the browser drops it on a move, so it returns to the row with the answer (US-QS-10)", async () => {
    let release = () => {};
    const holdFixes = new Promise<void>((resolve) => (release = resolve));
    server({ holdFixes });
    show();
    await previewOfCsv();
    await user().click(
      within(rowOf(2)).getByRole("button", { name: "Diese Art wählen: Fensterblatt" }),
    );
    // While the answer is on its way the row moves in a real browser, and the browser drops the focus of a moved element.
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    release();
    await waitFor(() => expect(screen.getByText("2 bereit")).toBeTruthy());
    expect(document.activeElement).toBe(rowOf(2));
    const order = [...document.querySelectorAll('[id^="import-row-"]')].map((el) => el.id);
    expect(order).toEqual(["import-row-4", "import-row-5", "import-row-2", "import-row-3"]);
  });

  it("US-BES-18 a marker given to a row without one is sent as its marker, and the reason is gone", async () => {
    const sent = server();
    show();
    await previewOfCsv();
    const u = user();
    await u.type(within(rowOf(4)).getByLabelText("Kennzeichen"), "Rot");
    await u.click(within(rowOf(4)).getByRole("button", { name: "Kennzeichen übernehmen" }));
    await waitFor(() => expect(screen.getByText("2 bereit")).toBeTruthy());
    const last = sentTo(sent, "/specimens/import/preview").at(-1);
    expect(last?.body.overrides).toContainEqual({ line: 4, marker: "Rot" });
    expect(screen.queryByText(ERROR_TEXTS["specimen.marker_required"])).toBeNull();
  });

  it("US-BES-18 a ready row is sent as skipped, shows as skipped, and can be taken back", async () => {
    const sent = server();
    show();
    await previewOfCsv();
    const u = user();
    await u.click(within(rowOf(3)).getByRole("button", { name: "Zeile überspringen" }));
    await waitFor(() => expect(screen.getByText("1 übersprungen")).toBeTruthy());
    expect(sentTo(sent, "/specimens/import/preview").at(-1)?.body.overrides).toContainEqual({
      line: 3,
      skip: true,
    });
    expect(within(rowOf(3)).getByText("übersprungen, wird nicht importiert")).toBeTruthy();
    await u.click(within(rowOf(3)).getByRole("button", { name: "Zeile doch aufnehmen" }));
    await waitFor(() => expect(screen.getByText("0 übersprungen")).toBeTruthy());
    expect(sentTo(sent, "/specimens/import/preview").at(-1)?.body.overrides).toContainEqual({
      line: 3,
      skip: false,
    });
  });

  it("US-BES-18 a marker the file needs for an existing specimen is asked for in a field and sent as an answer", async () => {
    const sent = server({
      missing: { id: "99999999-9999-4999-8999-999999999999", name: "Geigenfeige – Alt" },
    });
    show();
    await previewOfCsv();
    const u = user();
    const field = screen.getByLabelText("Kennzeichen für Geigenfeige – Alt");
    await u.type(field, "Neu");
    await u.click(
      within(field.closest("form") as HTMLElement).getByRole("button", {
        name: "Kennzeichen übernehmen",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByLabelText("Kennzeichen für Geigenfeige – Alt")).toBeNull(),
    );
    const last = sentTo(sent, "/specimens/import/preview").at(-1);
    expect(last?.body.markers).toEqual([
      { specimenId: "99999999-9999-4999-8999-999999999999", marker: "Neu" },
    ]);
  });

  it("US-BES-18 an answer the server no longer takes is sent once more without it, and the file is judged again so the marker is asked again", async () => {
    const specimenId = "99999999-9999-4999-8999-999999999999";
    const sent = server({
      missing: { id: specimenId, name: "Geigenfeige – Alt" },
      refuseMarkers: true,
    });
    show();
    await previewOfCsv();
    const u = user();
    const field = screen.getByLabelText("Kennzeichen für Geigenfeige – Alt");
    await u.type(field, "Neu");
    await u.click(
      within(field.closest("form") as HTMLElement).getByRole("button", {
        name: "Kennzeichen übernehmen",
      }),
    );
    // The retry without the answer succeeds, so the field for the marker is shown again.
    expect(await screen.findByLabelText("Kennzeichen für Geigenfeige – Alt")).toBeTruthy();
    const previews = sentTo(sent, "/specimens/import/preview");
    expect(previews.at(-2)?.body.markers).toEqual([{ specimenId, marker: "Neu" }]);
    expect(previews.at(-1)?.body.markers).toEqual([]);
  });

  it("US-BES-18 · P-10 #3185 the note that the answers no longer fit stays on the preview after the file is judged again", async () => {
    const specimenId = "99999999-9999-4999-8999-999999999999";
    const sent = server({
      missing: { id: specimenId, name: "Geigenfeige – Alt" },
      refuseMarkers: true,
    });
    show();
    await previewOfCsv();
    const u = user();
    const field = screen.getByLabelText("Kennzeichen für Geigenfeige – Alt");
    await u.type(field, "Neu");
    await u.click(
      within(field.closest("form") as HTMLElement).getByRole("button", {
        name: "Kennzeichen übernehmen",
      }),
    );
    // The first preview, the refused one with the answer, and the one without it.
    await waitFor(() => expect(sentTo(sent, "/specimens/import/preview")).toHaveLength(3));
    await waitFor(() =>
      expect(isDisabled(screen.getByRole("button", { name: /importieren/ }))).toBe(false),
    );
    expect(screen.getByRole("heading", { name: "Vorschau" })).toBeTruthy();
    expect(
      screen.getByText("Die Kennzeichen-Antworten passen nicht mehr zur Datei. Gib sie neu ein."),
    ).toBeTruthy();
  });

  it("US-BES-18 an answer goes with the import when its species has a ready row: the import sends it with the rows", async () => {
    const specimenId = "99999999-9999-4999-8999-999999999999";
    const sent = server({ missing: { id: specimenId, name: "Geigenfeige – Alt" } });
    show();
    await previewOfCsv();
    const u = user();
    const field = screen.getByLabelText("Kennzeichen für Geigenfeige – Alt");
    await u.type(field, "Neu");
    await u.click(
      within(field.closest("form") as HTMLElement).getByRole("button", {
        name: "Kennzeichen übernehmen",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByLabelText("Kennzeichen für Geigenfeige – Alt")).toBeNull(),
    );
    await u.click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    const [confirm] = sentTo(sent, "/specimens/import");
    expect(confirm?.body.rows?.map((r) => r.line)).toEqual([3]);
    expect(confirm?.body.markers).toEqual([{ specimenId, marker: "Neu" }]);
  });
});

describe("US-BES-18 the import is one filled action that says what is missing", () => {
  it("US-BES-18 the filled action is disabled while nothing is ready, and the page says why", async () => {
    server({ rows: FILE_ROWS.filter((r) => r.state === "flagged") });
    show();
    await previewOfCsv();
    const action = screen.getByRole("button", { name: "0 Pflanzen importieren" });
    expect(isDisabled(action)).toBe(true);
    expect(
      screen.getByText("Keine Zeile ist bereit. Behebe einen Fehler, dann kannst du importieren."),
    ).toBeTruthy();
  });

  it("US-BES-18 the missing markers of existing specimens say that the rows of these species stay faulty until they are given", async () => {
    server({ missing: { id: "99999999-9999-4999-8999-999999999999", name: "Geigenfeige – Alt" } });
    show();
    await previewOfCsv();
    expect(
      screen.getByText(
        "Es fehlen noch Kennzeichen. Die Zeilen dieser Arten bleiben fehlerhaft, bis du sie vergibst.",
      ),
    ).toBeTruthy();
  });

  it("US-BES-18 the import sends only the ready rows with the Idempotency-Key", async () => {
    const sent = server({ skipOnConfirm: [3], refuseOnConfirm: [4] });
    show();
    await previewOfCsv();
    const u = user();
    await u.click(within(rowOf(2)).getByRole("button", { name: "Diese Art wählen: Fensterblatt" }));
    await u.type(within(rowOf(4)).getByLabelText("Kennzeichen"), "Rot");
    await u.click(within(rowOf(4)).getByRole("button", { name: "Kennzeichen übernehmen" }));
    await u.click(await screen.findByRole("button", { name: "3 Pflanzen importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    const [confirm] = sentTo(sent, "/specimens/import");
    expect(confirm?.body.rows?.map((r) => r.line)).toEqual([2, 3, 4]);
    expect(confirm?.body.rows).toContainEqual(expect.objectContaining({ line: 2, speciesId: MON }));
    expect(confirm?.body.rows).toContainEqual(
      expect.objectContaining({ line: 3, speciesId: FICUS, newLocation: "Balkon" }),
    );
    expect(confirm?.key).toBeTruthy();
  });

  it("US-BES-18 the result counts every row of the file in the words of the preview and lists the faulty rows first with their fact (issue 1948)", async () => {
    server({ skipOnConfirm: [3], refuseOnConfirm: [4] });
    show();
    await previewOfCsv();
    const u = user();
    await u.click(within(rowOf(2)).getByRole("button", { name: "Diese Art wählen: Fensterblatt" }));
    await u.type(within(rowOf(4)).getByLabelText("Kennzeichen"), "Rot");
    await u.click(within(rowOf(4)).getByRole("button", { name: "Kennzeichen übernehmen" }));
    await u.click(await screen.findByRole("button", { name: "3 Pflanzen importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    // Row 2 is created, row 3 is there already (the server says so), row 4 is refused at the write, row 5 stayed faulty.
    const counts = "Angelegt: 1 · Schon vorhanden: 1 · Übersprungen: 0 · Fehlerhaft: 2";
    expect(
      screen.getByText((_, el) => plain(el?.textContent) === counts && el?.tagName === "P"),
    ).toBeTruthy();
    // The counts break between them and not inside one (US-QS-15, SG-TYPE-05, issue 2675).
    expectWholeParts(screen.getByText("Angelegt: 1 ·").parentElement as HTMLElement, [
      "Angelegt: 1 ·",
      "Schon vorhanden: 1 ·",
      "Übersprungen: 0 ·",
      "Fehlerhaft: 2",
    ]);
    expect(screen.queryByText(/Abgelehnt/)).toBeNull();
    const list = screen.getByRole("grid", { name: "Ergebnis je Zeile" });
    const lines = within(list)
      .getAllByRole("row")
      .map((el) => plain(el.textContent));
    expect(lines).toEqual([
      "Zeile 4: Diesen Standort gibt es nicht.",
      "Zeile 5: Art „Kaktus“ steht nicht im Katalog.",
      "Zeile 2: Pflanze 2 ist angelegt.",
      "Zeile 3: schon vorhanden, übersprungen.",
    ]);
    // The list names the fact only; what to do stays in the preview and in the lead of the section.
    expect(screen.queryByText(/Berichtige den Namen in der Datei\./)).toBeNull();
  });

  it("US-BES-18 a row the keeper skipped and a row that was there already are counted in the result, every row is accounted for", async () => {
    server({
      rows: [
        row({ line: 2, state: "skipped" }),
        row({ line: 3, state: "already_there", specimenName: "Geigenfeige – Pit" }),
        row({
          line: 4,
          species: { name: "Ficus lyrata", id: FICUS, candidates: [], more: false },
          marker: "Pit",
        }),
        row({
          line: 5,
          state: "flagged",
          species: { name: "Kaktus", id: null, candidates: [], more: false },
          reasons: [{ code: "import.species_not_found", field: "species", value: "Kaktus" }],
        }),
      ],
    });
    show();
    await previewOfCsv();
    await user().click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    expect(
      screen.getByText(
        (_, el) =>
          plain(el?.textContent) ===
            "Angelegt: 1 · Schon vorhanden: 1 · Übersprungen: 1 · Fehlerhaft: 1" &&
          el?.tagName === "P",
      ),
    ).toBeTruthy();
  });

  it("US-BES-18 the faulty rows are a section of the result with a lead and a button that downloads them as a file to correct (issue 1948)", async () => {
    const created: Blob[] = [];
    const names: string[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => (created.push(blob), "blob:faulty"));
    URL.revokeObjectURL = vi.fn();
    vi.mocked(HTMLAnchorElement.prototype.click).mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    server({ refuseOnConfirm: [3] });
    show();
    await previewOfCsv();
    await user().click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    expect(screen.getByRole("heading", { name: "Fehlerhafte Zeilen" })).toBeTruthy();
    expect(
      screen.getByText(
        "Diese Zeilen wurden nicht importiert. Berichtige sie und importiere die Datei erneut.",
      ),
    ).toBeTruthy();
    await user().click(screen.getByRole("button", { name: "Fehlerhafte Zeilen herunterladen" }));
    expect(names).toEqual(["pflanzen-fehlerhafte-zeilen.csv"]);
    expect(created).toHaveLength(1);
    // Row 3 was refused at the write, rows 2, 4 and 5 were faulty: the header and their original cells, quoted.
    const bytes = await bytesOf(created[0]);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes.slice(3));
    expect(text).toBe(
      [
        '"Art";"Kennzeichen";"Standort";"Fangdatum";"Notizen"',
        '"Monstera";"Lulu";"";"";""',
        '"Ficus lyrata";"Pit";"Balkon";"2026-03-01";""',
        '"Ficus lyrata";"";"";"";""',
        '"Kaktus";"";"";"";""',
      ].join("\n"),
    );
  });

  it("US-BES-18 a result without a faulty row has no section for them and no download", async () => {
    server({ rows: FILE_ROWS.filter((r) => r.state === "ready") });
    show();
    await previewOfCsv();
    await user().click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    expect(screen.queryByRole("heading", { name: "Fehlerhafte Zeilen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fehlerhafte Zeilen herunterladen" })).toBeNull();
    expect(
      screen.getByText(
        (_, el) =>
          plain(el?.textContent) ===
            "Angelegt: 1 · Schon vorhanden: 0 · Übersprungen: 0 · Fehlerhaft: 0" &&
          el?.tagName === "P",
      ),
    ).toBeTruthy();
  });

  it("US-BES-18 the preview and the result are announced with the words of the page: fehlerhaft, schon vorhanden, übersprungen (SG-FEED-04)", async () => {
    server({ refuseOnConfirm: [3] });
    show();
    const live = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";
    await previewOfCsv();
    expect(plain(live())).toBe(
      "Vorschau: 1 bereit, 3 fehlerhaft, 0 schon vorhanden, 0 übersprungen.",
    );
    await user().click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    expect(plain(live())).toBe(
      "Import abgeschlossen: 0 angelegt, 0 schon vorhanden, 0 übersprungen, 4 fehlerhaft.",
    );
  });

  it("US-BES-18 the result says which locations lack a light zone, and links to the hints", async () => {
    server();
    show();
    await previewOfCsv();
    await user().click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    expect(screen.getByText(/Neue Standorte ohne Lichtzone: Balkon/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Hinweise" }).getAttribute("href")).toBe(
      "/today/hints",
    );
    expect(screen.getByRole("link", { name: "Zur Sammlung" }).getAttribute("href")).toBe(
      "/collection",
    );
  });
});

describe("US-BES-18 a failed request keeps the state and offers a retry", () => {
  it("US-BES-18 · US-QS-32 · SG-STATE-03 a failed preview keeps the file and its error card offers a retry that shows the preview", async () => {
    const sent = server({ previewFails: 1 });
    show();
    const u = user();
    await u.upload(screen.getByLabelText("Datei wählen"), fileOf(CSV));
    await waitFor(() => expect(isDisabled(reviewButton())).toBe(false));
    await u.click(reviewButton());
    expect(hasErrorMark(await screen.findByRole("alert"))).toBe(true);
    expect(screen.getByText(/Es wurde nichts gespeichert/)).toBeTruthy();
    expect(isDisabled(reviewButton())).toBe(false);
    await u.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await screen.findByRole("heading", { name: "Vorschau" });
    expect(sentTo(sent, "/specimens/import/preview")).toHaveLength(2);
  });

  it("US-BES-18 a failed confirmation keeps the preview, and the retry sends the same Idempotency-Key", async () => {
    const sent = server({ confirmFails: 1 });
    show();
    await previewOfCsv();
    const u = user();
    await u.click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("1 bereit")).toBeTruthy();
    await u.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    const keys = sentTo(sent, "/specimens/import").map((s) => s.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("US-QS-03 the key of a confirmation whose answer was lost is held by the registry: forgetRepeatKeys (sign-out) frees it, the retry sends a new key", async () => {
    const sent = server({ confirmFails: 1 });
    show();
    await previewOfCsv();
    const u = user();
    await u.click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    forgetRepeatKeys();
    await u.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    const keys = sentTo(sent, "/specimens/import").map((s) => s.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("US-QS-03 a confirmation that was answered frees its key: the next import of the page sends a new key", async () => {
    const sent = server();
    show();
    await previewOfCsv();
    const u = user();
    await u.click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    await u.click(screen.getByRole("button", { name: "Weitere Datei importieren" }));
    await previewOfCsv();
    await u.click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    const keys = sentTo(sent, "/specimens/import").map((s) => s.key);
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("US-QS-03 · P-10 a key conflict of the confirmation offers Hinweis schließen: it clears the note, returns the focus and frees the key", async () => {
    const sent = server({ confirmConflicts: 1 });
    show();
    await previewOfCsv();
    const u = user();
    const start = await screen.findByRole("button", { name: "1 Pflanze importieren" });
    await u.click(start);
    const note = await screen.findByRole("alert");
    // The conflict keeps its key: the retry would send it again, so the note gives the keeper the way on.
    await u.click(within(note).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("1 bereit")).toBeTruthy();
    expect(document.activeElement).toBe(start);
    await u.click(start);
    await screen.findByRole("heading", { name: "Import abgeschlossen" });
    const keys = sentTo(sent, "/specimens/import").map((s) => s.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("US-QS-03 a lost answer of the confirmation has no Hinweis schließen: the retry is its way on", async () => {
    server({ confirmFails: 1 });
    show();
    await previewOfCsv();
    const u = user();
    await u.click(await screen.findByRole("button", { name: "1 Pflanze importieren" }));
    const note = await screen.findByRole("alert");
    expect(within(note).getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(within(note).queryByRole("button", { name: "Hinweis schließen" })).toBeNull();
  });
});

describe("US-QS-30 the confirmation of the import writes at once (US-BES-18)", () => {
  afterEach(() => goOnline());

  it("US-QS-30 · offline 'Pflanze importieren' says why and sends nothing; online it imports", async () => {
    const sent = server();
    show();
    const u = await previewOfCsv();
    const action = screen.getByRole("button", { name: "1 Pflanze importieren" });
    goOffline();
    expectInactiveOffline(action);
    await u.click(action);
    expect(sentTo(sent, "/specimens/import")).toEqual([]);
    goOnline();
    await u.click(action);
    await waitFor(() => expect(sentTo(sent, "/specimens/import")).toHaveLength(1));
  });

  it("US-QS-30 · offline 'Vorschau ansehen' says why and keeps the file; online it asks for the preview", async () => {
    const sent = server();
    show();
    const u = user();
    await u.upload(screen.getByLabelText("Datei wählen"), fileOf(CSV));
    await waitFor(() => expect(isDisabled(reviewButton())).toBe(false));
    goOffline();
    expectInactiveOffline(reviewButton());
    await u.click(reviewButton());
    expect(sent).toEqual([]);
    goOnline();
    await u.click(reviewButton());
    await screen.findByRole("heading", { name: "Vorschau" });
  });

  it("US-QS-30 · offline the retry of a failed confirmation is inactive too", async () => {
    const sent = server({ confirmFails: 1 });
    show();
    const u = await previewOfCsv();
    await u.click(screen.getByRole("button", { name: "1 Pflanze importieren" }));
    const retry = await screen.findByRole("button", { name: "Erneut versuchen" });
    goOffline();
    expectInactiveOffline(retry);
    await u.click(retry);
    expect(sentTo(sent, "/specimens/import")).toHaveLength(1);
  });
});

describe("US-QS-14 issue 1697 · the import page while its code loads", () => {
  it("US-QS-14 · DS-52 holds the room of the help line with 'Mehr erfahren'", () => {
    const { container } = render(
      <MemoryRouter>
        <ImportWaiting />
      </MemoryRouter>,
    );
    expect(container.querySelector('[data-skeleton="more-help"]')).not.toBeNull();
  });

  it("US-QS-14 · DS-52 holds the line of the file field's name as high as a field label", () => {
    const { container } = render(
      <MemoryRouter>
        <ImportWaiting />
      </MemoryRouter>,
    );
    // The first line is the heading, the second the name of the file field, a `Label`.
    const name = container.querySelectorAll("[data-skeleton-line]")[1];
    expect(name?.classList.contains("text-sm")).toBe(true);
    expect(name?.classList.contains("leading-none")).toBe(true);
  });
});
