// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SourceLinkContext } from "@/shared/patterns/elements/source-links/source-link-context";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { EquipmentPage } from "../../equipment-page/equipment-page";
import { said } from "../../equipment-page/equipment-screen/device-page/change-server/change-server.test-helpers";

const token = async () => "tok";

const Link = (props: { href: string; name: string; className: string }) => (
  <a href={props.href} className={props.className}>
    {props.name}
  </a>
);

const show = (url = "/collection/substrate") =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[url]}>
        <SourceLinkContext.Provider value={Link}>
          <LayerHost>
            <EquipmentPage api="http://api" token={token} />
          </LayerHost>
        </SourceLinkContext.Provider>
      </MemoryRouter>
    </AnnouncerProvider>,
  );

const sourced = (value: unknown) => ({
  value,
  sourceUrl: "https://www.example.org/perlite",
  sourceDate: "2026-11-03",
});

const component = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  otherNames: [],
  own: false,
  drainage: null,
  waterHolding: null,
  ph: null,
  breakdown: null,
  ...extra,
});

const PERLITE = component("c-perlite", "Perlit", {
  drainage: sourced("high"),
  ph: sourced({ min: 6.5, max: 7.5 }),
});
const PUMICE = component("c-pumice", "Bims", { otherNames: ["pumice"] });

const entry = (extra: Record<string, unknown> = {}) => ({
  id: "s1",
  componentId: "c-perlite",
  name: "Perlit",
  componentName: "Perlit",
  supply: "available",
  changedOn: "2026-12-30",
  ownName: null,
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
  ...extra,
});

type Sent = { key: string; body: Record<string, unknown> | null };

interface Options {
  stock?: Record<string, unknown>[];
  wishes?: Record<string, unknown>[];
  /** Answers of writes by "METHOD /path"; a write without one succeeds with an empty answer. */
  answers?: Record<string, { status: number; body: unknown }>;
}

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const readsOf = (options: Options): Record<string, unknown> => ({
  "/equipment/substrate": { components: [PUMICE, PERLITE], stock: options.stock ?? [] },
  "/equipment/wishes": { open: options.wishes ?? [], bought: [], discarded: [] },
  "/equipment/zones": { zones: [], unassigned: [] },
  "/equipment/lamps": { limit: null, lamps: [] },
  "/equipment/sensors": { sensors: [], specimens: [], locations: [] },
  "/equipment/needs": { needs: [], missingBasis: null },
  "/equipment/recommendations": { recommendations: [] },
  "/equipment/sharing": { shared: [] },
  "/equipment": { equipment: [] },
});

/** A fake of the API: the reads of the page, and every write recorded. */
function server(options: Options = {}) {
  const sent: Sent[] = [];
  const reads = readsOf(options);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? "GET";
      if (method === "GET") return path in reads ? json(200, reads[path]) : json(404, {});
      const key = `${method} ${path}`;
      sent.push({ key, body: init?.body ? JSON.parse(String(init.body)) : null });
      const answer = options.answers?.[key] ?? {
        status: 200,
        body: { entry: entry(), changed: true },
      };
      return json(answer.status, answer.body);
    }),
  );
  return sent;
}

const card = async (name: string) =>
  (await screen.findByRole("heading", { level: 3, name })).closest("li") as HTMLElement;

const openDetails = async (name: string) => {
  const item = await card(name);
  await userEvent.setup().click(within(item).getByText("Eigenschaften und Angaben"));
  return item;
};

/** "Bearbeiten" of the card; the sheet of the entry holds its removal. */
const openEdit = async (name: string) => {
  const item = await openDetails(name);
  await userEvent.setup().click(within(item).getByRole("button", { name: `Bearbeiten: ${name}` }));
  return screen.findByRole("dialog", { name: "Komponente" });
};

const isTinted = (element: HTMLElement) => element.className.split(" ").includes("bg-accent");

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("US-SUB-01 the page 'Substrat'", () => {
  it("US-SUB-01 · P-09 an empty stock says what to do next and offers to add a component", async () => {
    server();
    show();
    expect(await screen.findByText("Noch keine Komponente")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Substrat" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Komponente hinzufügen" })).toBeTruthy();
  });

  it("US-SUB-01 · FR-SUB-02 · P-08 a card shows each property with its source and date, and 'unbekannt' for the rest", async () => {
    server({ stock: [entry()] });
    show();
    const item = await openDetails("Perlit");
    const text = item.textContent ?? "";
    expect(text).toContain("hoch");
    expect(text).toContain("6,5 bis 7,5");
    expect(within(item).getAllByText("unbekannt").length).toBeGreaterThanOrEqual(2);
    const links = within(item).getAllByRole("link", { name: "example.org" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://www.example.org/perlite",
      "https://www.example.org/perlite",
    ]);
    expect(text).toMatch(/Drainage.*2026/);
  });

  it("US-SUB-01 · SG-LIST-08 one heading with the count stands over the components", async () => {
    server({ stock: [entry(), entry({ id: "s2", componentId: "c-pumice", name: "Bims" })] });
    show();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Alle · 2\u00a0Komponenten" }),
    ).toBeTruthy();
  });

  it("US-SUB-01 the supply is a menu of the three levels, and 'Rückgängig' writes the level from before", async () => {
    const sent = server({ stock: [entry()] });
    show();
    const item = await card("Perlit");
    const user = userEvent.setup();
    const menu = within(item).getByRole("combobox", { name: "Vorrat von Perlit" });
    expect(within(menu).getAllByRole("option")).toHaveLength(3);
    await user.selectOptions(menu, "empty");
    await user.click(await within(item).findByRole("button", { name: /Rückgängig/ }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent.map((s) => [s.key, s.body?.supply])).toEqual([
      ["POST /equipment/substrate/s1/supply", "empty"],
      ["POST /equipment/substrate/s1/supply", "available"],
    ]);
  });

  it("US-SUB-01 adds a component from the catalog; one that is in the stock is not offered", async () => {
    const sent = server({ stock: [entry()] });
    show();
    await card("Perlit");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Komponente hinzufügen" }));
    const sheet = await screen.findByRole("dialog", { name: "Komponente" });
    expect(within(sheet).queryByRole("button", { name: "Hinzufügen: Perlit" })).toBeNull();
    // The other names only match old records: the sheet shows the German name alone (SG-COPY-07).
    expect(sheet.textContent).not.toContain("pumice");
    await user.click(within(sheet).getByRole("button", { name: "Hinzufügen: Bims" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toHaveLength(1);
    expect(sent[0]?.key).toBe("POST /equipment/substrate");
    expect(sent[0]?.body?.componentId).toBe("c-pumice");
    await waitFor(() => expect(said()).toBe("„Bims“ ist jetzt in deinem Vorrat."));
  });

  it("US-SUB-01 · P-10 a refused add stays in the sheet with its reason", async () => {
    server({
      answers: {
        "POST /equipment/substrate": {
          status: 409,
          body: { error: { code: "component_stock.already_in_stock", message: "raw" } },
        },
      },
    });
    show();
    const user = userEvent.setup();
    // The "+" of the bar is inactive until the stock is there; the empty state's action comes with it.
    await screen.findByText("Noch keine Komponente");
    await user.click(screen.getByRole("button", { name: "Komponente hinzufügen" }));
    const sheet = await screen.findByRole("dialog", { name: "Komponente" });
    await user.click(within(sheet).getByRole("button", { name: "Hinzufügen: Bims" }));
    const alert = await within(sheet).findByRole("alert");
    expect(alert.textContent).not.toContain("raw");
    expect(screen.getByRole("dialog", { name: "Komponente" })).toBeTruthy();
  });

  it("US-SUB-01 'Bearbeiten' shows what was noted about the component and writes the change", async () => {
    const sent = server({ stock: [entry({ manufacturer: "Gartenhof", priceEur: 4.5 })] });
    show();
    const item = await openDetails("Perlit");
    expect(item.textContent).toContain("Gartenhof");
    expect(item.textContent).toContain("4,50");
    const user = userEvent.setup();
    await user.click(within(item).getByRole("button", { name: "Bearbeiten: Perlit" }));
    const sheet = await screen.findByRole("dialog", { name: "Komponente" });
    const name = within(sheet).getByRole("textbox", { name: /^Name/ });
    await user.clear(name);
    await user.type(name, "Perlit grob");
    await user.click(within(sheet).getByRole("button", { name: "Komponente sichern" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent[0]?.key).toBe("PUT /equipment/substrate/s1");
    expect(sent[0]?.body).toMatchObject({
      ownName: "Perlit grob",
      manufacturer: "Gartenhof",
      priceEur: 4.5,
    });
  });

  it("US-SUB-01 · SG-FEED-03 a removed component waits with 'Rückgängig' and is deleted after 8 s", async () => {
    const sent = server({ stock: [entry()] });
    show();
    const sheet = await openEdit("Perlit");
    vi.useFakeTimers();
    fireEvent.click(within(sheet).getByRole("button", { name: "Komponente entfernen: Perlit" }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.queryByRole("dialog")).toBeNull();
    // The removal follows one frame after the close, so the undo row can scroll into view.
    await act(() => vi.advanceTimersByTimeAsync(20));
    expect(screen.getByRole("button", { name: /Rückgängig/ })).toBeTruthy();
    expect(sent).toHaveLength(0);
    await act(() => vi.advanceTimersByTimeAsync(UNDO_MS));
    // jsdom draws its frames with a timer: one left on the fake clock would stop the frames of the tests after this one.
    await act(() => vi.advanceTimersByTimeAsync(100));
    vi.useRealTimers();
    await waitFor(() => expect(sent.map((s) => s.key)).toEqual(["DELETE /equipment/substrate/s1"]));
  });

  it("US-SUB-01 · SG-FEED-03 · US-QS-15 'Rückgängig' takes the focus, keeps the component and sends nothing", async () => {
    const sent = server({ stock: [entry()] });
    show();
    const sheet = await openEdit("Perlit");
    const user = userEvent.setup();
    await user.click(within(sheet).getByRole("button", { name: "Komponente entfernen: Perlit" }));
    const undo = await screen.findByRole("button", { name: /Rückgängig/ });
    await waitFor(() => expect(document.activeElement).toBe(undo));
    await user.click(undo);
    expect(await card("Perlit")).toBeTruthy();
    expect(sent).toHaveLength(0);
  });

  it("US-SUB-01 · SG-BTN-02 · SG-BTN-06 the offer of the wish is tinted and 'Bearbeiten' is plain on every card", async () => {
    const other = { id: "s2", componentId: "c-pumice", name: "Bims", componentName: "Bims" };
    server({ stock: [entry({ supply: "empty" }), entry(other)] });
    show();
    const item = await openDetails("Perlit");
    const wish = within(item).getByRole("button", { name: "Auf die Wunschliste: Perlit" });
    expect(isTinted(wish)).toBe(true);
    for (const name of ["Perlit", "Bims"]) {
      const open = name === "Perlit" ? item : await openDetails(name);
      const edit = within(open).getByRole("button", { name: `Bearbeiten: ${name}` });
      expect(isTinted(edit)).toBe(false);
    }
  });

  it("US-SUB-01 an empty component offers 'Auf die Wunschliste'; the wish links the component and the supply stays", async () => {
    const sent = server({ stock: [entry({ supply: "empty" })] });
    show();
    const item = await card("Perlit");
    await userEvent
      .setup()
      .click(within(item).getByRole("button", { name: "Auf die Wunschliste: Perlit" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      key: "POST /equipment/wishes",
      body: { equipmentType: "Substrate", name: "Perlit", componentId: "c-perlite" },
    });
  });

  it.each([
    ["linked to the component", { componentId: "c-perlite", name: "Perlit fein" }],
    ["without a link, of the same name", { componentId: null, name: "perlit " }],
  ])("US-SUB-01 with an open wish %s the card says so instead of the offer", async (_, wish) => {
    server({
      stock: [entry({ supply: "empty" })],
      wishes: [{ id: "w1", equipmentType: "Substrate", status: "wishlist", ...wish }],
    });
    show();
    const item = await card("Perlit");
    expect(within(item).getByText("Steht auf der Wunschliste.")).toBeTruthy();
    expect(within(item).queryByRole("button", { name: /Auf die Wunschliste/ })).toBeNull();
  });
});

describe("US-SUB-01 a substrate wish that is bought", () => {
  it("US-SUB-01 'Gekauft' marks the wish bought at once and opens no device form", async () => {
    const sent = server({
      wishes: [
        {
          id: "w1",
          name: "Bims",
          equipmentType: "Substrate",
          componentId: "c-pumice",
          productId: null,
          priceEur: null,
          status: "wishlist",
          boughtAt: null,
        },
      ],
    });
    show("/collection/equipment-wishes");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Gekauft: Bims" }));
    await waitFor(() => expect(sent.map((s) => s.key)).toEqual(["POST /equipment/wishes/w1/buy"]));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() =>
      expect(said()).toBe("„Bims“ ist gekauft und steht im Substrat als „Vorhanden“."),
    );
  });
});
