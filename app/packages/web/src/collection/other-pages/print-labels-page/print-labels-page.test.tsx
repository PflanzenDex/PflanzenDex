// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Species, SpecimenCard } from "@pflanzendex/core";
import { encode } from "uqr";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { PrintLabelsPage } from "./print-labels-page";
import type { LabelFormat } from "./label-sheet/label-sheet";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "./print-labels-page.de.json";
import { PrintLabelsSkeleton } from "./print-labels-page.skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

// The QR code is encoded by uqr. The tests read the text that goes into the code, not the picture (US-BES-17, FR-BES-25).
vi.mock("uqr", async (importOriginal) => {
  const actual = await importOriginal<typeof import("uqr")>();
  return { ...actual, encode: vi.fn(actual.encode) };
});

const json = (status: number, body: unknown) => Response.json(body, { status });
const TOKEN = async () => "tok";
const API = "http://api";

const card = (over: Partial<SpecimenCard> = {}): SpecimenCard => ({
  id: "e1",
  name: "Aloe vera",
  speciesId: "s1",
  marker: null,
  speciesName: "Aloe",
  status: "plant",
  location: "Fensterbank",
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: null,
  provenance: null,
  photo: null,
  lastMeasurement: null,
  treatment: null,
  moreTreatments: 0,
  ...over,
});

/** A species with or without a cultivar; the page reads only its cultivar. */
const species = (cultivar: string | null, id = "s1") =>
  ({ id, latinName: "Aloe vera", cultivar }) as unknown as Species;

/**
 * The plant list and the species reads. A species given as "fail" answers an error; an unknown route answers 404.
 * Returns the fetch mock, so a test can see what was asked.
 */
function server(cards: SpecimenCard[], speciesById: Record<string, Species | "fail"> = {}) {
  const fetchMock = vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path === "/specimens/cards") return json(200, { cards, total: cards.length, next: null });
    const id = /^\/species\/(.+)$/.exec(path)?.[1] ?? "";
    const entry = speciesById[id];
    if (entry === undefined) return json(404, { error: { code: "species.not_found", text: "x" } });
    if (entry === "fail") return json(500, { error: { code: "internal", text: "x" } });
    return json(200, entry);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function Address() {
  const at = useLocation();
  return <p data-testid="address">{`${at.pathname}${at.search}`}</p>;
}

/** The page at its address; `pageProps` are the format and the callback the route passes (US-QS-32). */
function show(
  features: Record<string, boolean> = { pot_labels: true },
  pageProps: { format?: LabelFormat; onFormat?: (format: LabelFormat) => void } = {},
) {
  return render(
    <MemoryRouter initialEntries={["/collection/labels"]}>
      <FeaturesProvider features={features}>
        <Routes>
          <Route
            path="/collection/labels"
            element={<PrintLabelsPage api={API} token={TOKEN} {...pageProps} />}
          />
          <Route path="/collection" element={<Address />} />
        </Routes>
      </FeaturesProvider>
    </MemoryRouter>,
  );
}

const printRegion = () => screen.getByRole("region", { name: "Etiketten zum Drucken" });
const labelsOf = () => within(printRegion()).getAllByRole("article");
const pick = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) =>
  user.click(await screen.findByRole("checkbox", { name }));
// The format is a segmented control (US-QS-32): "A4-Bogen" or "Einzeletikett", preselected, never empty.
const chooseFormat = (user: ReturnType<typeof userEvent.setup>, format: string) =>
  user.click(screen.getByRole("button", { name: format }));
// The print button names its count: "Etiketten drucken", "1 Etikett drucken" or "3 Etiketten drucken" (US-QS-32).
const printButton = () =>
  screen.getByRole("button", {
    name: /^(\d+\s+Etikett(en)?|Etiketten) drucken$/,
  }) as HTMLButtonElement;

beforeEach(() => {
  vi.mocked(encode).mockClear();
  vi.spyOn(window, "print").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setViewportWidth(360);
});

describe("US-BES-17 printing QR pot labels", () => {
  it("US-BES-17 a label shows the plant's name and its QR code", async () => {
    server([card()], { s1: species(null) });
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    await chooseFormat(user, "A4-Bogen");
    const [label] = labelsOf();
    expect(labelsOf()).toHaveLength(1);
    expect(label?.textContent).toContain("Aloe vera");
    expect(label?.querySelector("svg path")).not.toBeNull();
  });

  it("US-QS-32 · SG-TYPE-06 a label named by the scientific name is set in italics, an own name is not", async () => {
    server([
      card({ id: "e1", name: "Aloe vera", speciesLatinName: "Aloe vera" }),
      card({ id: "e2", name: "Balkon", speciesLatinName: "Aloe vera" }),
    ]);
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    await pick(user, /Balkon/);
    await chooseFormat(user, "A4-Bogen");
    const italics = labelsOf().map((l) => l.querySelector("i")?.textContent ?? null);
    expect(italics).toEqual(["Aloe vera", null]);
  });

  it("US-BES-17 a label shows the cultivar when its species has one, and a plant without one has no empty line", async () => {
    server(
      [card({ id: "e1", name: "Aloe vera" }), card({ id: "e2", name: "Hoya", speciesId: "s2" })],
      { s1: species(null, "s1"), s2: species("Krimson Queen", "s2") },
    );
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    await pick(user, /Hoya/);
    await chooseFormat(user, "A4-Bogen");
    await within(printRegion()).findByText("'Krimson Queen'");
    const hoya = labelsOf().find((l) => l.textContent?.includes("Hoya"));
    const aloe = labelsOf().find((l) => l.textContent?.includes("Aloe vera"));
    expect(hoya?.textContent).toContain("'Krimson Queen'");
    expect(aloe?.textContent?.trim()).toBe("Aloe vera");
    expect(aloe?.querySelectorAll("p:empty")).toHaveLength(0);
  });

  it("US-BES-17 the QR text is exactly the address of the plant and holds no plant name, location or account", async () => {
    server([card()], { s1: species(null) });
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    await chooseFormat(user, "A4-Bogen");
    await waitFor(() => expect(printButton().disabled).toBe(false));
    expect(encode).toHaveBeenCalledWith(
      `${window.location.origin}/label/e1`,
      expect.objectContaining({ ecc: "M" }),
    );
    for (const [text] of vi.mocked(encode).mock.calls) {
      expect(String(text)).not.toMatch(/Aloe|Fensterbank|Konto|Krimson/i);
    }
  });

  it("US-BES-17 the format switch: the sheet holds the labels in a grid, the single format prints one label per page", async () => {
    server([card(), card({ id: "e2", name: "Hoya", speciesId: "s2" })], {
      s1: species(null),
      s2: species(null, "s2"),
    });
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    await pick(user, /Hoya/);
    await chooseFormat(user, "A4-Bogen");
    expect(printRegion().dataset.format).toBe("sheet");
    expect(labelsOf()).toHaveLength(2);
    await chooseFormat(user, "Einzeletikett");
    expect(printRegion().dataset.format).toBe("single");
    expect(labelsOf()).toHaveLength(2);
    expect(labelsOf().every((l) => l.dataset.format === "single")).toBe(true);
  });

  it("US-BES-17 the labels sit in a section marked data-print-labels, a direct child of body, so only they print", async () => {
    server([card()], { s1: species(null) });
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    await chooseFormat(user, "A4-Bogen");
    expect(printRegion().hasAttribute("data-print-labels")).toBe(true);
    expect(printRegion().parentElement).toBe(document.body);
  });

  it("US-BES-17 with nothing chosen the button Etiketten drucken is disabled and says what to do next (P-09)", async () => {
    server([card()], { s1: species(null) });
    show();
    await screen.findByRole("checkbox", { name: /Aloe vera/ });
    expect(printButton().disabled).toBe(true);
    expect(screen.getByText("Wähle mindestens eine Pflanze aus.")).toBeTruthy();
  });

  it("US-QS-32 with only a plant chosen the print button is enabled: the format is preselected and the hint asks for nothing else", async () => {
    server([card()], { s1: species(null) });
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    await waitFor(() => expect(printButton().disabled).toBe(false));
    await user.click(printButton());
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Das Drucken öffnet das Druckfenster.")).toBeTruthy();
  });

  it("US-QS-32 · US-QS-15 the print button counts the chosen plants on the one scrolling list: 2, then 3 Etiketten drucken, 1 Etikett drucken", async () => {
    // The list of a page scrolls at every width (SG-LIST-01): every plant is on it, so no page turn stands between the choices.
    setViewportWidth(1024);
    server(
      Array.from({ length: 12 }, (_, i) =>
        card({ id: `e${i + 1}`, name: `Pflanze ${String(i + 1).padStart(2, "0")}` }),
      ),
      { s1: species(null) },
    );
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Pflanze 01/ });
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
    expect(printButton().textContent).toBe("Etiketten drucken");
    await pick(user, /Pflanze 01/);
    await pick(user, /Pflanze 02/);
    await chooseFormat(user, "A4-Bogen");
    expect(screen.getByRole("button", { name: "2\u00a0Etiketten drucken" })).toBeTruthy();
    await pick(user, /Pflanze 11/);
    expect(screen.getByRole("button", { name: "3\u00a0Etiketten drucken" })).toBeTruthy();
    await pick(user, /Pflanze 11/);
    await pick(user, /Pflanze 02/);
    expect(screen.getByRole("button", { name: "1\u00a0Etikett drucken" })).toBeTruthy();
  });

  it("US-BES-17 a species that cannot be read leaves its cultivar out and the page says so (P-10)", async () => {
    server([card()], { s1: "fail" });
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    await chooseFormat(user, "A4-Bogen");
    expect(await screen.findByText(/konnte nicht für alle Etiketten geladen werden/)).toBeTruthy();
    expect(labelsOf()[0]?.textContent?.trim()).toBe("Aloe vera");
    await waitFor(() => expect(printButton().disabled).toBe(false));
  });

  it("US-BES-17 the page flows in the page (US-QS-32, SG-LIST-02): its list is no box of its own and lists every entry", async () => {
    server([card()]);
    show();
    const list = await screen.findByRole("grid", { name: "Pflanzen" });
    expect(list.closest("[data-scroll-region]")).toBeNull();
    expect(list.hasAttribute("data-page-fit")).toBe(false);
  });

  it("US-QS-32 · SG-SHAPE-03 the plants are rows of one inset group, and 'Alle auswählen' is a group of its own", async () => {
    server([card()]);
    show();
    const list = await screen.findByRole("grid", { name: "Pflanzen" });
    expect(list.className).toContain("rounded-t-card");
    const all = screen.getByRole("checkbox", { name: /Alle auswählen/ }).closest("ul");
    expect(all?.className).toContain("rounded-card");
  });

  it("US-QS-32 · SG-LIST-01 the text of a plant row breaks inside the row, so at 200 % text a long name or place never widens the list sideways", async () => {
    server([card({ name: "Birkenfeige", location: "Fensterbank-Ostseite" })]);
    show();
    const box = await screen.findByRole("checkbox", { name: /Birkenfeige/ });
    const row = box.closest("label");
    expect(row?.className).toContain("min-w-0");
    expect(row?.className).toContain("[&>span]:min-w-0");
    expect(within(row as HTMLElement).getByText("Birkenfeige").className).toContain("break-words");
    expect(within(row as HTMLElement).getByText("Fensterbank-Ostseite").className).toContain(
      "break-words",
    );
  });

  it("US-QS-32 · SG-CTRL-02 a plant row is a check row: the whole row is the box, and a check mark stands at its trailing edge of a chosen row only", async () => {
    server([card({ name: "Birkenfeige", location: "Fensterbank-Ostseite" })]);
    const user = userEvent.setup();
    show();
    const box = (await screen.findByRole("checkbox", { name: /Birkenfeige/ })) as HTMLInputElement;
    expect(box.className).toContain("absolute");
    expect(box.className).toContain("inset-0");
    expect(box.checked).toBe(false);
    const mark = box.closest("label")?.querySelector("svg");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.getAttribute("class")).toContain("group-has-[:checked]:opacity-100");
    await user.click(box);
    expect(box.checked).toBe(true);
  });

  it("US-BES-17 without plants the page offers the way to the collection (P-09)", async () => {
    server([]);
    show();
    expect(await screen.findByText("Du hast noch keine Pflanze")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Pflanze anlegen" }).getAttribute("href")).toBe(
      "/collection?view=plants&sheet=new-plant",
    );
  });

  it("US-BES-17 with the keeper switch for pot labels off, the address redirects to the collection and no plant is read (P-12)", async () => {
    const fetchMock = server([card()], { s1: species(null) });
    show({ pot_labels: false });
    expect((await screen.findByTestId("address")).textContent).toBe("/collection");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("US-QS-32 the print format is a segmented control with a preselected choice", () => {
  const pressed = (name: string) =>
    screen.getByRole("button", { name }).getAttribute("aria-pressed");

  it("US-QS-32 the format is a visible choice of A4-Bogen and Einzeletikett, and A4-Bogen is preselected on the first visit", async () => {
    server([card()], { s1: species(null) });
    show();
    expect(await screen.findByRole("group", { name: "Format" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Format" })).toBeNull();
    expect(pressed("A4-Bogen")).toBe("true");
    expect(pressed("Einzeletikett")).toBe("false");
    expect(screen.queryByRole("option", { name: "Format wählen" })).toBeNull();
  });

  it("US-QS-32 a choice is reported to the route at once, and the page starts with the format the route passes", async () => {
    server([card()], { s1: species(null) });
    const user = userEvent.setup();
    const chosen: LabelFormat[] = [];
    const first = show(undefined, { onFormat: (format) => chosen.push(format) });
    await screen.findByRole("group", { name: "Format" });
    await chooseFormat(user, "Einzeletikett");
    expect(pressed("Einzeletikett")).toBe("true");
    expect(chosen).toEqual(["single"]);
    first.unmount();
    show(undefined, { format: "single" });
    expect(await screen.findByRole("group", { name: "Format" })).toBeTruthy();
    expect(pressed("Einzeletikett")).toBe("true");
    expect(pressed("A4-Bogen")).toBe("false");
  });
});

/**
 * A list the server pages: `size` plants a page, the cursor is the index of the next one. A page given in `failAfter` (by
 * its cursor) answers an error, so a test can fail the pages behind the first one.
 */
function pagedServer(cards: SpecimenCard[], size: number, failAfter?: string) {
  const fetchMock = vi.fn<typeof fetch>(async (url) => {
    const at = new URL(String(url));
    if (at.pathname === "/species/s1") return json(200, species(null));
    if (at.pathname !== "/specimens/cards") return json(404, { error: { code: "x", text: "x" } });
    const after = at.searchParams.get("after");
    if (after !== null && after === failAfter)
      return json(500, { error: { code: "internal", text: "x" } });
    const from = Number(after ?? "0");
    // The page size the client asks for wins (the loader of all plants asks for 200).
    const limit = Math.min(size, Number(at.searchParams.get("limit") ?? String(size)));
    const next = from + limit < cards.length ? String(from + limit) : null;
    return json(200, { cards: cards.slice(from, from + limit), total: cards.length, next });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** An observer that never sees the end of the list, so only the first page is loaded by scrolling. */
const stayAtTheTop = () =>
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );

const plants = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    card({ id: `e${i + 1}`, name: `Pflanze ${String(i + 1).padStart(2, "0")}` }),
  );

const allBox = () =>
  screen.findByRole("checkbox", { name: "Alle auswählen" }) as Promise<HTMLInputElement>;

const row = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;

/** A paged server that holds back the read of all plants (it asks for 200 a page) until `release` is called. */
function heldServer(cards: SpecimenCard[], size: number) {
  const paged = pagedServer(cards, size);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (new URL(String(url)).searchParams.get("limit") === "200") await held;
      return paged(url, init);
    }),
  );
  return () => release();
}

describe("US-BES-17 Alle auswählen picks every active plant", () => {
  it("US-BES-17 Alle auswählen is the first row of the picker", async () => {
    server([card()], { s1: species(null) });
    show();
    const all = await allBox();
    const first = await screen.findByRole("checkbox", { name: /Aloe vera/ });
    expect(all.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(all.closest('[role="grid"]')).toBeNull();
  });

  it("US-BES-17 it picks also the plants of pages that are not loaded yet, and the button counts them all", async () => {
    stayAtTheTop();
    const fetchMock = pagedServer(plants(5), 3);
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Pflanze 03/ });
    expect(screen.queryByRole("checkbox", { name: /Pflanze 04/ })).toBeNull();
    await user.click(await allBox());
    expect(await screen.findByRole("button", { name: "5\u00a0Etiketten drucken" })).toBeTruthy();
    expect((await allBox()).checked).toBe(true);
    expect(labelsOf()).toHaveLength(5);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("after="))).toBe(true);
  });

  it("US-BES-17 unticking Alle auswählen clears the choice", async () => {
    server([card(), card({ id: "e2", name: "Hoya" })], { s1: species(null) });
    const user = userEvent.setup();
    show();
    await user.click(await allBox());
    expect(await screen.findByRole("button", { name: "2\u00a0Etiketten drucken" })).toBeTruthy();
    await user.click(await allBox());
    expect(printButton().textContent).toBe("Etiketten drucken");
    expect(printButton().disabled).toBe(true);
    expect(screen.queryByRole("region", { name: "Etiketten zum Drucken" })).toBeNull();
    expect((screen.getByRole("checkbox", { name: /Hoya/ }) as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it("US-BES-17 taking one plant out again unticks Alle auswählen", async () => {
    server([card(), card({ id: "e2", name: "Hoya" })], { s1: species(null) });
    const user = userEvent.setup();
    show();
    await user.click(await allBox());
    await screen.findByRole("button", { name: "2\u00a0Etiketten drucken" });
    await pick(user, /Hoya/);
    expect((await allBox()).checked).toBe(false);
    expect(screen.getByRole("button", { name: "1\u00a0Etikett drucken" })).toBeTruthy();
  });

  it("US-BES-17 while it reads the other plants no plant row takes a tick, so the answer overwrites none", async () => {
    stayAtTheTop();
    const release = heldServer(plants(5), 3);
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Pflanze 03/ });
    await user.click(await allBox());
    expect(row(/Pflanze 02/).disabled).toBe(true);
    await user.click(row(/Pflanze 02/));
    expect(row(/Pflanze 02/).checked).toBe(false);
    release();
    expect(await screen.findByRole("button", { name: "5\u00a0Etiketten drucken" })).toBeTruthy();
    expect(row(/Pflanze 02/).disabled).toBe(false);
  });

  it("US-BES-17 a failed load says so and picks nothing (P-10)", async () => {
    stayAtTheTop();
    pagedServer(plants(5), 3, "3");
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Pflanze 01/ });
    await pick(user, /Pflanze 02/);
    await user.click(await allBox());
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Nicht alle Pflanzen konnten geladen werden",
    );
    expect((await allBox()).checked).toBe(false);
    expect(row(/Pflanze 01/).disabled).toBe(false);
    // Only the plant the keeper picked before stays picked; no other was added.
    expect(screen.getByRole("button", { name: "1\u00a0Etikett drucken" })).toBeTruthy();
    expect(labelsOf()).toHaveLength(1);
  });

  it("US-BES-17 · US-QS-32 · SG-STATE-03 the failed load is the error card with 'Erneut versuchen', which loads all and gives the row the focus (P-10)", async () => {
    stayAtTheTop();
    pagedServer(plants(5), 3, "3");
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: /Pflanze 01/ });
    await user.click(await allBox());
    const alert = await screen.findByRole("alert");
    expect(hasErrorMark(alert)).toBe(true);
    pagedServer(plants(5), 3);
    await user.click(within(alert).getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("button", { name: "5\u00a0Etiketten drucken" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    const box = await allBox();
    expect(box.checked).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(box));
  });
});

describe("US-BES-17 a sample label of the chosen format stands above the list", () => {
  // Found by its caption, the direct child of the figure: neither jsdom nor Chromium gives the figure a name from it.
  const sample = async () => {
    const caption = await screen.findByText("Beispieletikett", { selector: "figure > figcaption" });
    return caption.parentElement as HTMLElement;
  };

  it("US-BES-17 it shows a real plant, the first of the list at first, above the list, and follows the format", async () => {
    server([card(), card({ id: "e2", name: "Hoya" })], { s1: species(null) });
    const user = userEvent.setup();
    show();
    const figure = await sample();
    const label = within(figure).getByRole("article");
    expect(label.textContent).toContain("Aloe vera");
    expect(label.dataset.format).toBe("sheet");
    expect(label.querySelector("svg path")).not.toBeNull();
    const list = screen.getByRole("grid", { name: "Pflanzen" });
    expect(figure.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await chooseFormat(user, "Einzeletikett");
    expect(within(await sample()).getByRole("article").dataset.format).toBe("single");
  });

  it("US-BES-17 it shows the first chosen plant once one is chosen, with its cultivar", async () => {
    server([card(), card({ id: "e2", name: "Hoya", speciesId: "s2" })], {
      s1: species(null),
      s2: species("Krimson Queen", "s2"),
    });
    const user = userEvent.setup();
    show();
    await pick(user, /Hoya/);
    await within(await sample()).findByText("'Krimson Queen'");
    await pick(user, /Aloe vera/);
    expect(within(await sample()).getByRole("article").textContent).toContain("Hoya");
    await pick(user, /Hoya/);
    expect(within(await sample()).getByRole("article").textContent).toContain("Aloe vera");
  });

  it("US-BES-17 it never prints twice: it is no part of the print region and is hidden in print", async () => {
    server([card()], { s1: species(null) });
    const user = userEvent.setup();
    show();
    await pick(user, /Aloe vera/);
    const figure = await sample();
    expect(figure.closest("[data-print-labels]")).toBeNull();
    expect(figure.closest(".print\\:hidden")).not.toBeNull();
    expect(labelsOf()).toHaveLength(1);
  });
});

describe("US-QS-14 issue 1697 · the plants to print show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(<PrintLabelsSkeleton label={table["loading"]} />, table["loading"]));

  it("US-QS-14 issue 1697 · the pushed page shows the shape of the choice at once, below its header", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    show();
    expect(screen.getByRole("heading", { level: 1, name: table["heading"] })).toBeTruthy();
    const status = screen.getByRole("status");
    expect(status.textContent).toContain(table["loading"]);
    // "Alle auswählen" is a group of its own above the four plants.
    expect(status.querySelectorAll("li")).toHaveLength(5);
    expect(status.querySelector('[data-skeleton="action"]')).not.toBeNull();
  });

  it("US-QS-14 issue 1697 · DS-52 the skeleton holds the room of the sample label and of 'Alle auswählen'", () => {
    // Inside a skeleton that is already due it shows at once (DS-57).
    const { container } = render(
      <DelayedSkeleton delayMs={0}>
        <PrintLabelsSkeleton label={table["loading"]} />
      </DelayedSkeleton>,
    );
    expect(container.querySelector('[data-skeleton="print-label"]')).not.toBeNull();
    expect(container.querySelectorAll("ul")).toHaveLength(2);
  });

  it("US-QS-14 issue 1697 · DS-52 the intro takes three lines on a phone and two on a wide screen", () => {
    const { container } = render(
      <DelayedSkeleton delayMs={0}>
        <PrintLabelsSkeleton label={table["loading"]} />
      </DelayedSkeleton>,
    );
    const intro = [...container.querySelectorAll("[data-skeleton-line]")].slice(0, 3);
    expect(intro.map((line) => line.classList.contains("sm:hidden"))).toEqual([false, false, true]);
  });
});
