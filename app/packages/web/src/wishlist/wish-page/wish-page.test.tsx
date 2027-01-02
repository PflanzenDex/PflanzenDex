// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render as renderPlain,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Candidate, ZoneStock } from "@pflanzendex/core";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { classesOf, filledIn, hasOwnBorder, isPlain, isTinted } from "@/shared/ui/button.roles";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { hasErrorMark } from "@/shared/testing/refusal-mark";
import { WishPage } from "./wish-page";

const FILE = "https://commons.wikimedia.org/wiki/File:Ficus.jpg";
const image = (stored: boolean, license: string | null = "CC BY-SA 4.0") => ({
  url: FILE,
  source: "Anna Beispiel, " + FILE,
  license,
  stored,
});
const ACCESS = { api: "http://api", token: async () => "tok" };

const mockCandidate = (overrides: Partial<Candidate> = {}): Candidate => ({
  id: "w1",
  name: "Test Wish",
  german: null,
  title: "Geigenfeige (Ficus lyrata)",
  stock: 1,
  zoneText: "Lampe 3 — 1 Pflanze",
  zone: { id: "z1", name: "Lampe 3" },
  difficulty: 2,
  reasoning: "Mehr Platz in Lampe 4",
  priority: { kind: "thinnest", text: "Hier steht schon 1 Pflanze." },
  image: null,
  ...overrides,
});

type Props = Parameters<typeof WishPage>[0];

const ZONES: readonly ZoneStock[] = [
  { zoneId: "z1", name: "Lampe 3", count: 1 },
  { zoneId: "z2", name: "Lampe 4", count: 0 },
];

/** The page with the props of a wish that counts (rank 1 of 3); a test changes what it looks at. */
const pageProps = (over: Partial<Props> = {}): Props => ({
  c: mockCandidate(),
  rank: 1,
  total: 3,
  access: ACCESS,
  back: { label: "Zurück zur Sammlung", onBack: vi.fn() },
  busy: false,
  onBuy: vi.fn(async () => true),
  onDiscard: vi.fn(async () => true),
  onStoreImage: vi.fn(),
  zone: { zones: ZONES, onPick: vi.fn(async () => true) },
  outcome: null,
  duplicate: null,
  ...over,
});

function Where() {
  const { pathname, search, state } = useLocation();
  return <p data-testid="where">{`${pathname}${search} ${JSON.stringify(state)}`}</p>;
}

/** The stored picture opens its viewer through the history (`usePhotoViewer`, US-QS-32), so the page renders inside a router. */
const render = (over: Partial<Props> = {}) => {
  const props = pageProps(over);
  return {
    props,
    ...renderPlain(
      <MemoryRouter initialEntries={["/collection/wish/w1"]}>
        <WishPage {...props} />
        <Where />
      </MemoryRouter>,
    ),
  };
};

const THUMB = "http://api/wishes/w1/image?size=thumb";
const FULL = "http://api/wishes/w1/image";
const PICTURE = "Bild von Geigenfeige (Ficus lyrata) groß anzeigen";
const DIALOG = "Bild von Geigenfeige (Ficus lyrata)";

/**
 * Answers the thumbnail at once; the full copy (no size) gets `full`, so a test can hold it back or fail it. The friends
 * switch asks which wishes are marked: nobody.
 */
function routeFetch(
  full: () => Response | Promise<Response> = () => new Response(new Uint8Array([2])),
) {
  const fetchFn = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url === THUMB) return new Response(new Uint8Array([1]));
    if (url.includes("/image")) return full();
    if (url.endsWith("/wishes/visible-to-friends"))
      return new Response(JSON.stringify({ wishIds: [] }), { status: 200 });
    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const requested = (fetchFn: ReturnType<typeof routeFetch>) =>
  fetchFn.mock.calls.map((call) => String(call[0])).filter((url) => url.includes("/image"));

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:wish");
  URL.revokeObjectURL = vi.fn();
  routeFetch();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · F-0163 the wish page names the wish the SG-TYPE-08 way", () => {
  it("US-QS-32 the German name is the one h1, upright; the scientific name is italic on the line below it", () => {
    render({
      c: mockCandidate({
        name: "Ficus lyrata",
        german: "Geigenfeige",
        title: "Geigenfeige (Ficus lyrata)",
      }),
    });
    const heading = screen.getByRole("heading", { level: 1, name: "Geigenfeige" });
    expect(heading.closest("i")).toBeNull();
    const latin = screen.getByText("Ficus lyrata");
    expect(latin.tagName).toBe("I");
    expect(heading.compareDocumentPosition(latin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText("Ficus lyrata")).toHaveLength(1);
  });

  it("US-QS-32 without a German name the scientific name is the one italic heading, not repeated", () => {
    render({ c: mockCandidate({ name: "Ficus lyrata", german: null, title: "Ficus lyrata" }) });
    const heading = screen.getByRole("heading", { level: 1, name: "Ficus lyrata" });
    expect(heading.querySelector("i")).not.toBeNull();
    expect(screen.getAllByText("Ficus lyrata")).toHaveLength(1);
  });

  it("US-QS-32 the way back names its target and goes back by the callback", async () => {
    const { props } = render();
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(props.back.onBack).toHaveBeenCalledTimes(1);
  });
});

describe("US-QS-32 · F-0163 the facts of the wish are one flat group of rows", () => {
  it("US-QS-32 the zone, the rank among the wishes that count and the difficulty are rows of one list", () => {
    render();
    const group = screen.getByRole("list");
    const rows = within(group).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Ziel-Lichtzone"),
      expect.stringContaining("Rang 1 von 3"),
      expect.stringContaining("Schwierigkeit"),
      expect.stringContaining("Begründung"),
    ]);
    const [zone, , difficulty, reasoning] = rows as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    expect(within(zone).getByRole("combobox", { name: "Ziel-Lichtzone" })).toHaveProperty(
      "value",
      "z1",
    );
    expect(within(difficulty).getByText("Mittel")).toBeTruthy();
    expect(within(reasoning).getByText("Mehr Platz in Lampe 4")).toBeTruthy();
  });

  it("US-QS-32 P-08 the difficulty is a row only when it is known", () => {
    render({ c: mockCandidate({ difficulty: null }) });
    expect(screen.queryByText("Schwierigkeit")).toBeNull();
    expect(screen.queryByText(/Mittel|Leicht|Schwierig/)).toBeNull();
  });

  it("US-QS-32 P-08 a wish without a zone that counts has no rank, and its zone reads unbekannt", () => {
    render({
      c: mockCandidate({
        zone: null,
        zoneText: "Ziel-Lichtzone unbekannt",
        priority: { kind: "zone_unknown", text: "Ohne Zone zählt ein Wunsch nicht mit." },
      }),
      rank: null,
    });
    expect(screen.queryByText(/^Rang /)).toBeNull();
    const zone = screen.getByText("Ziel-Lichtzone").closest("li") as HTMLElement;
    const select = within(zone).getByRole("combobox", { name: "Ziel-Lichtzone" });
    expect((select as HTMLSelectElement).selectedOptions[0]?.textContent).toBe("unbekannt");
  });

  it("US-WUN-01 · US-QS-32 a pick in the zone row goes to the page with the wish and the zone, and the page stays", async () => {
    const { props } = render();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Ziel-Lichtzone" }), "z2");
    expect(props.zone.onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }), "z2");
    expect(props.back.onBack).not.toHaveBeenCalled();
  });

  it("US-WUN-01 · US-QS-32 the zone row takes no pick while a write of the page runs, and looks as before", async () => {
    const { props } = render({ busy: true });
    const zone = screen.getByRole("combobox", { name: "Ziel-Lichtzone" });
    expect(zone.getAttribute("aria-disabled")).toBeNull();
    expect(zone.getAttribute("aria-busy")).toBeNull();
    await userEvent.selectOptions(zone, "z2");
    expect(props.zone.onPick).not.toHaveBeenCalled();
  });

  it("US-QS-32 one line says why the wish stands where it stands", () => {
    render();
    expect(screen.getByText("Hier steht schon 1 Pflanze.")).toBeTruthy();
  });

  it("US-QS-32 the outcome of the last write and the duplicate line show on the page (P-10, FR-WUN-06)", () => {
    render({
      outcome: <p role="status">Gespeichert</p>,
      duplicate: <p>Doppelter Name</p>,
    });
    expect(screen.getByRole("status").textContent).toBe("Gespeichert");
    expect(screen.getByText("Doppelter Name")).toBeTruthy();
  });

  it("US-QS-32 SG-SHAPE no coloured and no dashed frame around the page, and no picture box where there is no picture", () => {
    const { container } = render();
    expect(container.querySelector("[class*='dashed']")).toBeNull();
    expect(container.querySelector("[class*='border-primary']")).toBeNull();
    expect(screen.queryByText("Kein Bild")).toBeNull();
  });

  it("US-QS-32 SG-SHAPE the box of a picture that opens outside the app has a tonal fill, no dashed frame", () => {
    const { container } = render({ c: mockCandidate({ image: image(false) }) });
    expect(screen.getByRole("link", { name: /Bild ansehen/ })).toBeTruthy();
    expect(container.querySelector("[class*='dashed']")).toBeNull();
    expect(container.querySelector("[class*='border-primary']")).toBeNull();
  });
});

describe("US-QS-32 · SG-BTN the actions of the page: 'Gekauft' tinted, 'Wunsch verwerfen' plain red, nothing filled", () => {
  it("US-QS-32 · SG-BTN-02 the one tinted button is 'Gekauft'; 'Wunsch verwerfen' is red text without a fill; no button is filled or has a border", () => {
    const { container } = render({ c: mockCandidate({ image: image(false) }) });
    const bought = screen.getByRole("button", { name: "Gekauft" });
    const discard = screen.getByRole("button", { name: "Wunsch verwerfen" });
    const store = screen.getByRole("button", { name: /^Bild sichern: / });
    expect(isTinted(bought)).toBe(true);
    expect(isPlain(store)).toBe(true);
    expect(classesOf(discard)).toContain("text-destructive");
    expect(classesOf(discard).some((c) => /^bg-(?!destructive\/10)/.test(c))).toBe(false);
    expect([bought, store, discard].some(hasOwnBorder)).toBe(false);
    expect(filledIn(container)).toEqual([]);
  });

  it("US-QS-32 · SG-TOUCH both actions are 48 px tall, above the 44 px floor (size touch)", () => {
    render();
    for (const name of ["Gekauft", "Wunsch verwerfen"])
      expect(classesOf(screen.getByRole("button", { name }))).toContain("min-h-[48px]");
  });

  it("US-WUN-03 · US-QS-32 'Gekauft' writes the purchase and the page goes back to the list when it worked", async () => {
    const { props } = render();
    await userEvent.click(screen.getByRole("button", { name: "Gekauft" }));
    expect(props.onBuy).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }));
    await waitFor(() => expect(props.back.onBack).toHaveBeenCalledTimes(1));
  });

  it("US-WUN-03 · US-QS-32 a refused purchase keeps the page, so the refusal is read where it was asked (P-10)", async () => {
    const { props } = render({ onBuy: vi.fn(async () => false) });
    await userEvent.click(screen.getByRole("button", { name: "Gekauft" }));
    await waitFor(() => expect(props.onBuy).toHaveBeenCalled());
    expect(props.back.onBack).not.toHaveBeenCalled();
  });

  it("US-WUN-05 · US-QS-32 'Wunsch verwerfen' writes at once, with no question, and the page goes back to the list", async () => {
    const { props } = render();
    await userEvent.click(screen.getByRole("button", { name: "Wunsch verwerfen" }));
    expect(screen.queryByRole("button", { name: "Abbrechen" })).toBeNull();
    expect(props.onDiscard).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }));
    await waitFor(() => expect(props.back.onBack).toHaveBeenCalledTimes(1));
  });

  it("US-WUN-05 · US-QS-32 a refused discard keeps the page", async () => {
    const { props } = render({ onDiscard: vi.fn(async () => false) });
    await userEvent.click(screen.getByRole("button", { name: "Wunsch verwerfen" }));
    await waitFor(() => expect(props.onDiscard).toHaveBeenCalled());
    expect(props.back.onBack).not.toHaveBeenCalled();
  });

  it("US-QS-32 while a write runs both actions take no press, so a second tap cannot write twice", async () => {
    const { props } = render({ busy: true });
    await userEvent.click(screen.getByRole("button", { name: "Gekauft" }));
    await userEvent.click(screen.getByRole("button", { name: "Wunsch verwerfen" }));
    expect(props.onBuy).not.toHaveBeenCalled();
    expect(props.onDiscard).not.toHaveBeenCalled();
  });

  it("US-QS-32 the actions are reached by keyboard and run on Enter", async () => {
    const { props } = render();
    const bought = screen.getByRole("button", { name: "Gekauft" });
    bought.focus();
    await userEvent.keyboard("{Enter}");
    expect(props.onBuy).toHaveBeenCalledTimes(1);
  });
});

describe("US-TAU-05 · US-QS-32 the switch for friends sits on the page", () => {
  it("DM-TAU-02 the page carries the switch 'Für Freunde sichtbar', off by default (P-05)", async () => {
    render();
    const box = await screen.findByRole("switch", { name: /^Für Freunde sichtbar/ });
    expect(box.getAttribute("aria-checked")).toBe("false");
  });
});

describe("US-WUN-04 the stored image of a wish", () => {
  it("shows the local copy fetched with the token, with alternative text, source and license, never the foreign address", async () => {
    const fetchFn = routeFetch();
    render({ c: mockCandidate({ image: image(true) }) });
    const img = await screen.findByRole("img", { name: "Bild von Geigenfeige (Ficus lyrata)" });
    expect(img.getAttribute("src")).toBe("blob:wish");
    expect(requested(fetchFn)[0]).toBe(THUMB);
    expect(screen.getByText(/Quelle: Anna Beispiel/)).toBeTruthy();
    expect(screen.getByText(/Lizenz: CC BY-SA 4.0/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Bild ansehen (öffnet extern)" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Bild sichern/ })).toBeNull();
  });

  it("an unknown license reads unbekannt, it is not invented (P-08)", async () => {
    render({ c: mockCandidate({ image: image(true, null) }) });
    expect(await screen.findByText(/Lizenz: unbekannt/)).toBeTruthy();
  });

  it("an image that is not stored stays a link followed on purpose and offers to store it", async () => {
    const { props } = render({ c: mockCandidate({ image: image(false) }) });
    expect(screen.getByRole("link", { name: "Bild ansehen (öffnet extern)" })).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Bild sichern: Geigenfeige (Ficus lyrata)" }),
    );
    expect(props.onStoreImage).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }));
  });

  it("an image whose address has credentials is no link at all (P-05)", () => {
    render({
      c: mockCandidate({
        image: {
          url: "https://user:password@example.com/image.jpg",
          source: "Example",
          license: null,
          stored: false,
        },
      }),
    });
    expect(screen.getByText("Kein Bild")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: /Bild sichern/ })).toBeNull();
  });

  it("a failing load says why by the error code (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input) =>
        String(input).includes("/image")
          ? new Response(JSON.stringify({ error: { code: "wish.image_not_found", text: "raw" } }), {
              status: 404,
            })
          : new Response(JSON.stringify({ wishIds: [] }), { status: 200 }),
      ),
    );
    render({ c: mockCandidate({ image: image(true) }) });
    const error = await screen.findByText(/gibt es bei Wikimedia Commons nicht/);
    // The error takes the box of the picture, so nothing moves (SG-PHOTO-01).
    expect(error.className).toContain("aspect-[4/3]");
    expect(error.className).toContain("w-32");
  });

  it("NFR-12 the page asks the API for the 256 px thumbnail of its stored image, not the full copy", async () => {
    const fetchFn = routeFetch();
    render({ c: mockCandidate({ image: image(true) }) });
    await screen.findByRole("img", { name: "Bild von Geigenfeige (Ficus lyrata)" });
    expect(requested(fetchFn)).toEqual([THUMB]);
  });
});

describe("US-WUN-06 a stored picture opens large from the page", () => {
  const stored = () => render({ c: mockCandidate({ image: image(true) }) });

  it("the page asks only for the thumbnail; the full copy waits for the tap", async () => {
    const fetchFn = routeFetch();
    stored();
    await screen.findByRole("button", { name: PICTURE });
    expect(requested(fetchFn)).toEqual([THUMB]);
  });

  it("a tap loads the full copy once and shows it large under the title Bild von …", async () => {
    const fetchFn = routeFetch();
    stored();
    await userEvent.click(await screen.findByRole("button", { name: PICTURE }));
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await within(dialog).findByRole("img", { name: DIALOG });
    expect(requested(fetchFn).filter((url) => url === FULL)).toHaveLength(1);
  });

  it("the large view shows the loading text while the full copy is on its way", async () => {
    routeFetch(() => new Promise<Response>(() => undefined));
    delayLoads();
    stored();
    await userEvent.click(await screen.findByRole("button", { name: PICTURE }));
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect((await within(dialog).findByRole("status")).textContent).toBe("Bild wird geladen …");
  });

  it.each([360, 1024])(
    "US-WUN-06 Escape closes the large view and returns the focus to the picture (%i px)",
    async (width) => {
      setViewportWidth(width);
      stored();
      const picture = await screen.findByRole("button", { name: PICTURE });
      await userEvent.click(picture);
      await screen.findByRole("dialog", { name: DIALOG });
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(picture));
    },
  );

  it.each([360, 1024])(
    "US-WUN-06 the close button closes the large view and returns the focus to the picture (%i px)",
    async (width) => {
      setViewportWidth(width);
      stored();
      const picture = await screen.findByRole("button", { name: PICTURE });
      await userEvent.click(picture);
      const dialog = await screen.findByRole("dialog", { name: DIALOG });
      await userEvent.click(within(dialog).getByRole("button", { name: "Foto schließen" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(picture));
    },
  );

  it("the picture opens by keyboard: it takes focus, Enter opens it", async () => {
    const fetchFn = routeFetch();
    stored();
    const picture = await screen.findByRole("button", { name: PICTURE });
    picture.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("dialog", { name: DIALOG });
    expect(requested(fetchFn)).toContain(FULL);
  });

  it("the source and the license stay on the page and show again in the large view", async () => {
    stored();
    await screen.findByRole("button", { name: PICTURE });
    expect(screen.getByText(/Quelle: Anna Beispiel/)).toBeTruthy();
    expect(screen.getByText(/Lizenz: CC BY-SA 4.0/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: PICTURE }));
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect(within(dialog).getByText(/Quelle: Anna Beispiel/)).toBeTruthy();
    expect(within(dialog).getByText(/Lizenz: CC BY-SA 4.0/)).toBeTruthy();
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the credit under a stored picture is one part each for source, host and license; the large view has source and license (issue 2675)", async () => {
    setViewportWidth(360);
    stored();
    await screen.findByRole("button", { name: PICTURE });
    expectWholeParts(screen.getByText(/^Quelle: Anna Beispiel/).parentElement as HTMLElement, [
      `Quelle: Anna Beispiel, ${FILE} ·`,
      "commons.wikimedia.org ·",
      "Lizenz: CC BY-SA 4.0",
    ]);
    await userEvent.click(screen.getByRole("button", { name: PICTURE }));
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expectWholeParts(
      within(dialog).getByText(/^Quelle: Anna Beispiel/).parentElement as HTMLElement,
      [`Quelle: Anna Beispiel, ${FILE} ·`, "Lizenz: CC BY-SA 4.0"],
    );
  });

  it("US-QS-15 an unknown license is the last part as well (P-08)", async () => {
    setViewportWidth(360);
    render({ c: mockCandidate({ image: image(true, null) }) });
    await screen.findByRole("button", { name: PICTURE });
    expectWholeParts(screen.getByText(/^Quelle: Anna Beispiel/).parentElement as HTMLElement, [
      `Quelle: Anna Beispiel, ${FILE} ·`,
      "commons.wikimedia.org ·",
      "Lizenz: unbekannt",
    ]);
  });

  it("reopening the large view does not fetch the full copy again while the cache has it", async () => {
    const fetchFn = routeFetch();
    stored();
    await userEvent.click(await screen.findByRole("button", { name: PICTURE }));
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await within(dialog).findByRole("img", { name: DIALOG });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: PICTURE }));
    await screen.findByRole("dialog", { name: DIALOG });
    expect(requested(fetchFn).filter((url) => url === FULL)).toHaveLength(1);
  });

  it("US-WUN-06 · SG-PHOTO-01 the picture is a 128 x 96 px box (4:3; size a starting value, assumption) and sits above the facts", async () => {
    stored();
    const picture = await screen.findByRole("button", { name: PICTURE });
    expect(picture.className).toContain("w-32");
    expect(picture.className).toContain("aspect-[4/3]");
    expect(picture.className).not.toContain("aspect-square");
    const facts = screen.getByRole("list");
    expect(picture.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-WUN-06 the photo is clipped to the rounded corners of its button, which keeps its focus ring", async () => {
    stored();
    const picture = await screen.findByRole("button", { name: PICTURE });
    const classes = picture.className.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["rounded-lg", "overflow-hidden"]));
    expect(classes).toContain("focus-visible:ring-2");
  });

  it("without a stored picture there is no picture button and nothing opens large", () => {
    render();
    expect(screen.queryByRole("button", { name: /groß anzeigen/ })).toBeNull();
    cleanup();
    render({ c: mockCandidate({ image: image(false) }) });
    expect(screen.getByRole("link", { name: "Bild ansehen (öffnet extern)" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Bild sichern: Geigenfeige (Ficus lyrata)" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /groß anzeigen/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("US-QS-32 · F-0163 the source line is a credit: the host links to the full address", () => {
  it("US-QS-32 the host shows as a link to the full address, opened in a new tab without a referrer (P-05)", () => {
    render({ c: mockCandidate({ image: image(false) }) });
    const link = screen.getByRole("link", {
      name: "Bild-Adresse commons.wikimedia.org öffnen (öffnet extern)",
    });
    expect(link.textContent).toBe("commons.wikimedia.org");
    expect(link.getAttribute("href")).toBe(FILE);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("US-QS-32 · SG-PHOTO-04 the host link and the link to a typed picture carry the external-link icon and keep their names", () => {
    render({ c: mockCandidate({ image: image(false) }) });
    for (const name of [
      "Bild-Adresse commons.wikimedia.org öffnen (öffnet extern)",
      "Bild ansehen (öffnet extern)",
    ]) {
      const icon = screen.getByRole("link", { name }).querySelector("svg");
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("US-QS-32 an address that is not plain https is shown as text of the source only, never as a link", () => {
    render({
      c: mockCandidate({
        image: { url: "http://example.com/a.jpg", source: "Anna", license: null, stored: false },
      }),
    });
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("US-QS-15 SG-TYPE-05 the credit line of an image that is not stored breaks anywhere, so a long address wraps inside the card (issue 1903)", () => {
    render({ c: mockCandidate({ image: image(false) }) });
    const line = screen.getByText(/^Quelle: Anna Beispiel/).parentElement;
    expect(line?.tagName).toBe("P");
    expect(classesOf(line as Element)).toContain("[overflow-wrap:anywhere]");
  });
});

describe("US-QS-32 · SG-PHOTO-05 the large view of a stored picture is the full-screen viewer of the app (F-0045)", () => {
  const open = async () => {
    routeFetch();
    render({ c: mockCandidate({ image: image(true) }) });
    const picture = await screen.findByRole("button", { name: PICTURE });
    await userEvent.click(picture);
    return { picture, dialog: await screen.findByRole("dialog", { name: DIALOG }) };
  };
  const where = () => screen.getByTestId("where").textContent ?? "";

  it("US-QS-32 the picture button says that it opens a dialog, and the view is the dark full-screen viewer, not a sheet", async () => {
    const { picture, dialog } = await open();
    expect(picture.getAttribute("aria-haspopup")).toBe("dialog");
    expect(dialog.className).toContain("bg-viewer");
    expect(dialog.className).toContain("fixed");
  });

  it("US-QS-32 opening pushes an entry at the same address that names the viewer, so Back closes it (SG-NAV-05)", async () => {
    await open();
    expect(where()).toContain("/collection/wish/w1");
    expect(where()).toContain('"photoViewer":"wish-w1"');
  });

  it("US-QS-32 a swipe down closes the viewer and the focus returns to the picture", async () => {
    const { picture, dialog } = await open();
    await within(dialog).findByRole("img", { name: DIALOG });
    const surface = dialog.querySelector("[data-photo-viewer-surface]") as HTMLElement;
    fireEvent.pointerDown(surface, { pointerId: 1, clientY: 100, button: 0 });
    fireEvent.pointerMove(surface, { pointerId: 1, clientY: 400 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientY: 400 });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(picture));
    expect(where()).not.toContain("photoViewer");
  });

  it("US-QS-32 the failure of the full copy shows in the viewer with the text of its code, and the viewer closes (P-10)", async () => {
    routeFetch(
      () =>
        new Response(JSON.stringify({ error: { code: "wish.image_not_found", text: "raw" } }), {
          status: 404,
        }),
    );
    render({ c: mockCandidate({ image: image(true) }) });
    await userEvent.click(await screen.findByRole("button", { name: PICTURE }));
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(
      /gibt es bei Wikimedia Commons nicht/,
    );
    expect(within(dialog).queryByRole("img")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("US-QS-32 · SG-STATE-03 the failed full copy is the error notice with its mark, and 'Erneut versuchen' asks again", async () => {
    let failing = true;
    const fetchFn = routeFetch(() =>
      failing
        ? new Response(JSON.stringify({ error: { code: "wish.image_not_found", text: "raw" } }), {
            status: 404,
          })
        : new Response(new Uint8Array([2])),
    );
    render({ c: mockCandidate({ image: image(true) }) });
    await userEvent.click(await screen.findByRole("button", { name: PICTURE }));
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    const alert = await within(dialog).findByRole("alert");
    expect(hasErrorMark(alert)).toBe(true);
    failing = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Erneut versuchen" }));
    expect(await within(dialog).findByRole("img", { name: DIALOG })).toBeTruthy();
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(requested(fetchFn).filter((url) => url !== THUMB)).toHaveLength(2);
  });

  it("US-QS-32 the source and the license stand under the photo in the viewer (US-WUN-04, CC BY-SA needs the credit)", async () => {
    const { dialog } = await open();
    await within(dialog).findByRole("img", { name: DIALOG });
    const line = within(dialog).getByText(/^Quelle: Anna Beispiel/).parentElement as HTMLElement;
    expect(line.tagName).toBe("P");
    expect(line.textContent).toContain("Lizenz: CC BY-SA 4.0");
  });
});
