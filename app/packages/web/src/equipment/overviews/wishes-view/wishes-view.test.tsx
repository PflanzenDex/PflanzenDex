// @vitest-environment jsdom
import { MemoryRouter } from "react-router";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { EquipmentPage } from "../../equipment-page/equipment-page";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { setProfileTimeZone } from "../../../shared/data";

// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

/**
 * The wishes are a layer of the equipment (US-QS-22), so the page renders in a router that opens it. A result is said to
 * the shared live region of the app shell (US-QS-32), so the page sits in its announcer.
 */
const view = (url = "/?sheet=wishes") =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[url]}>
        <EquipmentPage api="http://api" token={token} />
      </MemoryRouter>
    </AnnouncerProvider>,
  );

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

const wish = (extra: Record<string, unknown> = {}) => ({
  id: "w1",
  name: "Growlight X",
  equipmentType: "Lamp",
  productId: "GL-1",
  priceEur: 49.9,
  status: "wishlist",
  boughtAt: null,
  ...extra,
});

// US-EQU-08: equipment wishes next to the plant wishes; "Gekauft" prefills the equipment form.
function fakeServer(
  wishes: { open: unknown[]; bought: unknown[]; discarded: unknown[] },
  buyAnswer?: () => Promise<Response>,
) {
  const bought = () =>
    response(200, {
      changed: true,
      wish: wish({ status: "bought", boughtAt: "2026-12-21" }),
      prefill: { type: "Lamp", name: "Growlight X", productId: "GL-1", priceEur: 49.9 },
      hint: { text: "ok", nextAction: "next" },
    });
  const answers: Record<string, () => Promise<Response>> = {
    "POST /equipment": () =>
      response(201, { equipment: { id: "e1", name: "Zeitschaltuhr", type: "Timer" } }),
    "POST /equipment/wishes/w1/buy": buyAnswer ?? bought,
    "POST /equipment/wishes": () => response(201, { wish: wish() }),
    "GET /equipment/wishes": () => response(200, wishes),
    "GET /equipment/zones": () => response(200, { zones: [], unassigned: [] }),
    "GET /equipment/lamps": () => response(200, { limit: null, lamps: [] }),
    "GET /equipment/sensors": () => response(200, { sensors: [], specimens: [], locations: [] }),
    "GET /equipment/needs": () => response(200, { needs: [] }),
    "GET /equipment/recommendations": () => response(200, { recommendations: [] }),
    "GET /equipment/sharing": () => response(200, { shared: [] }),
    "GET /equipment": () => response(200, { equipment: [] }),
  };
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const key = `${init?.method ?? "GET"} ${new URL(String(url)).pathname}`;
    return answers[key]?.() ?? response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setProfileTimeZone(null);
});

/** The clock of the page is `instant`; only `Date` is faked, so the timers of the test keep running. */
const clockAt = (instant: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(instant));
};

describe("US-EQU-08 equipment wishes in the equipment page", () => {
  it("US-EQU-08 shows open wishes with unknown price as unknown and counts them apart from plants", async () => {
    fakeServer({ open: [wish({ priceEur: null, productId: null })], bought: [], discarded: [] });
    view();
    const list = await screen.findByRole("grid", { name: "Offene Geräte-Wünsche" });
    expect(plain(list.textContent)).toContain("Produkt-ID unbekannt");
    expect(plain(list.textContent)).toContain("Preis unbekannt");
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the type, the product id and the price of a wish are one part each (issue 2675)", async () => {
    setViewportWidth(360);
    fakeServer({ open: [wish({ priceEur: null, productId: null })], bought: [], discarded: [] });
    view();
    const list = await screen.findByRole("grid", { name: "Offene Geräte-Wünsche" });
    expectWholeParts(within(list).getByRole("row"), [
      "Lampe ·",
      "Produkt-ID unbekannt ·",
      "Preis unbekannt",
    ]);
  });

  it("US-EQU-08 'Gekauft' opens the equipment form with name, product id, type and price filled in", async () => {
    fakeServer({ open: [wish()], bought: [], discarded: [] });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Gekauft: Growlight X" }));
    const form = await screen.findByRole("region", { name: "Gerät erfassen" });
    await waitFor(() =>
      expect((within(form).getByLabelText("Art") as HTMLSelectElement).value).toBe("Lamp"),
    );
    expect((within(form).getByLabelText("Name") as HTMLInputElement).value).toBe("Growlight X");
    expect((within(form).getByLabelText("Produkt-ID (optional)") as HTMLInputElement).value).toBe(
      "GL-1",
    );
    expect((within(form).getByLabelText(/Preis/) as HTMLInputElement).value).toBe("49,9");
  });

  it("US-EQU-08 · issue 1977 'Gekauft' only opens the form: nothing is written until the device is saved", async () => {
    const fetchFn = fakeServer({ open: [wish()], bought: [], discarded: [] });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Gekauft: Growlight X" }));
    await screen.findByRole("region", { name: "Gerät erfassen" });
    expect(fetchFn.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("US-EQU-08 · issue 1977 'Abbrechen' leaves the wish open as it was and writes nothing", async () => {
    const fetchFn = fakeServer({ open: [wish()], bought: [], discarded: [] });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Gekauft: Growlight X" }));
    await screen.findByRole("region", { name: "Gerät erfassen" });
    await user.click(screen.getByRole("button", { name: "Abbrechen" }));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Gerät erfassen" })).toBeNull(),
    );
    // The wish is still open: it offers "Gekauft" again, and no write was sent.
    expect(await screen.findByRole("button", { name: "Gekauft: Growlight X" })).toBeTruthy();
    expect(fetchFn.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("US-EQU-08 · issue 1977 saving the device marks the wish bought and says both once", async () => {
    const fetchFn = fakeServer({
      open: [wish({ equipmentType: "Timer", name: "Zeitschaltuhr", productId: null })],
      bought: [],
      discarded: [],
    });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Gekauft: Zeitschaltuhr" }));
    const form = await screen.findByRole("region", { name: "Gerät erfassen" });
    await waitFor(() =>
      expect((within(form).getByLabelText("Name") as HTMLInputElement).value).toBe("Zeitschaltuhr"),
    );
    await user.click(screen.getByRole("button", { name: "Gerät sichern" }));
    await screen.findByText(
      "Gerät „Zeitschaltuhr“ gesichert, der Wunsch ist als gekauft vermerkt.",
    );
    const writes = fetchFn.mock.calls
      .filter(([, init]) => init?.method === "POST")
      .map(([url]) => new URL(String(url)).pathname);
    // The device first, then the wish; the wish is marked once.
    expect(writes).toEqual(["/equipment", "/equipment/wishes/w1/buy"]);
  });

  it("US-EQU-08 · issue 1977 a refused 'bought' leaves the device saved and shows the refusal in place (P-10)", async () => {
    const fetchFn = fakeServer(
      {
        open: [wish({ equipmentType: "Timer", name: "Zeitschaltuhr", productId: null })],
        bought: [],
        discarded: [],
      },
      () => response(409, { error: { code: "wish.not_open", text: "x" } }),
    );
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Gekauft: Zeitschaltuhr" }));
    const form = await screen.findByRole("region", { name: "Gerät erfassen" });
    await waitFor(() =>
      expect((within(form).getByLabelText("Name") as HTMLInputElement).value).toBe("Zeitschaltuhr"),
    );
    await user.click(screen.getByRole("button", { name: "Gerät sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Das Gerät ist gesichert, der Wunsch ist noch offen.");
    expect(alert.textContent).toContain("Dieser Wunsch ist verworfen und nicht mehr offen.");
    await screen.findByText("Gerät „Zeitschaltuhr“ gesichert, der Wunsch ist noch offen.");
    expect(
      fetchFn.mock.calls.filter(
        ([url, init]) => init?.method === "POST" && /\/equipment$/.test(String(url)),
      ),
    ).toHaveLength(1);
  });

  it("US-QS-32 · SG-BTN-02 with two open wishes the list has no filled button: Gekauft is tinted, Verwerfen plain", async () => {
    fakeServer({
      open: [wish({ id: "w1", name: "Growlight X" }), wish({ id: "w2", name: "Growlight Y" })],
      bought: [],
      discarded: [],
    });
    view();
    const list = await screen.findByRole("grid", { name: "Offene Geräte-Wünsche" });
    expect(
      within(list)
        .getAllByRole("button")
        .filter((b) => b.className.split(/\s+/).includes("bg-primary")),
    ).toEqual([]);
    expect(
      screen.getByRole("button", { name: "Gekauft: Growlight X" }).className.split(/\s+/),
    ).toContain("bg-accent");
    const discard = screen.getByRole("button", { name: "Verwerfen: Growlight X" }).className;
    expect(discard.split(/\s+/)).toContain("text-primary");
    expect(discard.split(/\s+/).some((c) => /^bg-/.test(c))).toBe(false);
  });

  it("US-QS-32 · US-EQU-08 · issue 1942 without an open wish 'Offen' shows one line and offers the form, once", async () => {
    fakeServer({ open: [], bought: [], discarded: [] });
    view();
    expect(await screen.findByText("Kein offener Geräte-Wunsch.")).toBeTruthy();
    // The empty state is the only way there: no second button below it.
    expect(screen.getAllByRole("button", { name: "Geräte-Wunsch erfassen" })).toHaveLength(1);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Geräte-Wunsch erfassen" }));
    expect(await screen.findByRole("form", { name: "Geräte-Wunsch erfassen" })).toBeTruthy();
  });

  it("US-QS-32 · US-EQU-08 · issue 1942 without an open wish 'Gekauft' and 'Verworfen' keep one line each and the button", async () => {
    fakeServer({ open: [], bought: [], discarded: [] });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Gekauft \(0\)/ }));
    expect(screen.getByText("Noch kein Geräte-Wunsch gekauft.")).toBeTruthy();
    expect(screen.queryByText("Kein offener Geräte-Wunsch.")).toBeNull();
    expect(screen.getByRole("button", { name: "Geräte-Wunsch erfassen" })).toBeTruthy();
  });

  it("US-QS-32 · US-EQU-08 · issue 1942 the count of the wishes stands in the segments only", async () => {
    fakeServer({
      open: [wish(), wish({ id: "w2", name: "Heizmatte" })],
      bought: [],
      discarded: [],
    });
    view();
    await screen.findByRole("grid", { name: "Offene Geräte-Wünsche" });
    expect(screen.getByRole("button", { name: /Offen \(2\)/ })).toBeTruthy();
    expect(screen.queryByText(/offene[rn]? Geräte-Wün/)).toBeNull();
    expect(screen.queryByText(/getrennt/)).toBeNull();
  });

  it("US-EQU-08 sends only the given fields of a new wish and refuses a missing name before sending", async () => {
    const fetchFn = fakeServer({ open: [], bought: [], discarded: [] });
    view();
    const user = userEvent.setup();
    // The form is a layer of its own (issue 1154): the button in the wishes opens it.
    await user.click(await screen.findByRole("button", { name: "Geräte-Wunsch erfassen" }));
    const form = await screen.findByRole("form", { name: "Geräte-Wunsch erfassen" });
    await user.selectOptions(within(form).getByLabelText("Art"), "Timer");
    await user.click(within(form).getByRole("button", { name: "Wunsch sichern" }));
    expect(await within(form).findByText("Gib einen Namen ein.")).toBeTruthy();
    expect(fetchFn.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    await user.type(within(form).getByLabelText("Name"), "Zeitschaltuhr");
    await user.click(within(form).getByRole("button", { name: "Wunsch sichern" }));
    await screen.findByText("Geräte-Wunsch „Zeitschaltuhr“ gesichert.");
    // Saving closes the form layer, so the keeper is back at the wishes (issue 1154).
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Geräte-Wunsch erfassen" })).toBeNull(),
    );
    const post = fetchFn.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      equipmentType: "Timer",
      name: "Zeitschaltuhr",
    });
  });

  it("US-EQU-08 · US-QS-32 · issue 1911 the wish form names its fields as 'Neues Gerät' does", async () => {
    fakeServer({ open: [], bought: [], discarded: [] });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Geräte-Wunsch erfassen" }));
    const form = await screen.findByRole("form", { name: "Geräte-Wunsch erfassen" });
    for (const label of ["Art", "Name", "Produkt-ID (optional)", "Preis (optional)"])
      expect(within(form).getByLabelText(label)).toBeTruthy();
  });

  it("US-QS-15 · US-EQU-08 · issue 1154 a segment shows one group with its count, as a scroll list in the layer", async () => {
    fakeServer({
      open: [wish()],
      bought: [wish({ id: "w2", name: "Heizmatte", status: "bought" })],
      discarded: [],
    });
    view();
    const user = userEvent.setup();
    const open = await screen.findByRole("grid", { name: "Offene Geräte-Wünsche" });
    // US-QS-15: the list is the scroll content of the layer, it does not page by a free height.
    expect(open.hasAttribute("data-page-fit")).toBe(false);
    const segment = screen.getByRole("group", { name: "Geräte-Wünsche nach Stand" });
    expect(
      within(segment)
        .getByRole("button", { name: /Offen \(1\)/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    await user.click(within(segment).getByRole("button", { name: /Gekauft \(1\)/ }));
    const bought = screen.getByRole("grid", { name: "Gekaufte Geräte-Wünsche" });
    expect(within(bought).getByText("Heizmatte")).toBeTruthy();
    // A bought wish offers no buy or discard again.
    expect(within(bought).queryByRole("button")).toBeNull();
    await user.click(within(segment).getByRole("button", { name: /Verworfen \(0\)/ }));
    expect(screen.getByText("Noch kein Geräte-Wunsch verworfen.")).toBeTruthy();
  });

  it("US-QS-15 · US-EQU-08 · SG-CTRL-01 (issue 3074) where the counts do not fit the row the segments drop them and keep the names", async () => {
    // Columns of 90 px: "Verworfen (0)" needs 104 px at 8 px a character, "Verworfen" 72 px.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => 270);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const text = this.querySelector("[data-label]")?.getAttribute("data-label") ?? "";
      return { width: text.length * 8, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect;
    });
    fakeServer({ open: [wish()], bought: [], discarded: [] });
    view();
    const segment = await screen.findByRole("group", { name: "Geräte-Wünsche nach Stand" });
    expect(segment.hasAttribute("data-stacked")).toBe(false);
    for (const [shown, name] of [
      ["Offen", "Offen (1)"],
      ["Gekauft", "Gekauft (0)"],
      ["Verworfen", "Verworfen (0)"],
    ] as const) {
      const button = within(segment).getByRole("button", { name });
      expect(button.querySelector("[aria-hidden]")?.textContent).toBe(shown);
    }
    vi.restoreAllMocks();
  });

  it("US-EQU-08 · issue 1154 the layer does not repeat its title as a visible heading", async () => {
    fakeServer({ open: [wish()], bought: [], discarded: [] });
    view();
    await screen.findByRole("grid", { name: "Offene Geräte-Wünsche" });
    // The layer's own title is the visible one; the section heading is for screen readers only.
    const heading = document.getElementById("equipment-wishes-title") as HTMLElement;
    expect(heading.className).toContain("sr-only");
  });

  it("US-EQU-08 the buy write sends the local date of the keeper as `on`, not the UTC date", async () => {
    setProfileTimeZone("Pacific/Auckland");
    clockAt("2026-12-20T23:30:00Z");
    const fetchFn = fakeServer({
      open: [wish({ equipmentType: "Timer", name: "Zeitschaltuhr", productId: null })],
      bought: [],
      discarded: [],
    });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Gekauft: Zeitschaltuhr" }));
    const form = await screen.findByRole("region", { name: "Gerät erfassen" });
    await waitFor(() =>
      expect((within(form).getByLabelText("Name") as HTMLInputElement).value).toBe("Zeitschaltuhr"),
    );
    await user.click(screen.getByRole("button", { name: "Gerät sichern" }));
    await screen.findByText(
      "Gerät „Zeitschaltuhr“ gesichert, der Wunsch ist als gekauft vermerkt.",
    );
    const buy = fetchFn.mock.calls.find(([url]) =>
      String(url).endsWith("/equipment/wishes/w1/buy"),
    );
    expect(JSON.parse(String(buy?.[1]?.body))).toEqual({ on: "2026-12-21" });
  });

  it("US-EQU-08 a bought wish shows 'gekauft <Datum>' in its meta line, relative within 7 days (SG-FMT-01)", async () => {
    clockAt("2026-12-20T10:00:00Z");
    fakeServer({
      open: [],
      bought: [
        wish({ id: "w2", name: "Heizmatte", status: "bought", boughtAt: "2026-12-20" }),
        wish({ id: "w3", name: "Ventilator", status: "bought", boughtAt: "2026-12-17" }),
        wish({ id: "w4", name: "Thermometer", status: "bought", boughtAt: "2026-10-03" }),
      ],
      discarded: [],
    });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Gekauft \(3\)/ }));
    const rows = within(screen.getByRole("grid", { name: "Gekaufte Geräte-Wünsche" })).getAllByRole(
      "row",
    );
    const text = (name: string) =>
      plain(rows.find((r) => r.textContent?.includes(name))?.textContent ?? "");
    expect(text("Heizmatte")).toContain("Preis 49,90 € · gekauft heute");
    expect(text("Ventilator")).toContain("Preis 49,90 € · gekauft vor 3 Tagen");
    expect(text("Thermometer")).toContain("Preis 49,90 € · gekauft am 03.10.2026");
  });

  it("US-EQU-08 a bought wish without a stored date shows no date and no placeholder (P-08)", async () => {
    fakeServer({
      open: [],
      bought: [wish({ id: "w2", name: "Heizmatte", status: "bought", boughtAt: null })],
      discarded: [],
    });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Gekauft \(1\)/ }));
    const row = within(screen.getByRole("grid", { name: "Gekaufte Geräte-Wünsche" })).getByRole(
      "row",
    );
    expect(plain(row.textContent)).toBe("HeizmatteLampe · Produkt-ID GL-1 · Preis 49,90 €");
  });

  it("US-EQU-08 open and discarded rows show no purchase date", async () => {
    fakeServer({
      open: [wish()],
      bought: [],
      discarded: [wish({ id: "w2", name: "Heizmatte", status: "discarded" })],
    });
    view();
    const user = userEvent.setup();
    const open = await screen.findByRole("grid", { name: "Offene Geräte-Wünsche" });
    expect(plain(open.textContent)).not.toContain("gekauft");
    await user.click(await screen.findByRole("button", { name: /Verworfen \(1\)/ }));
    const discarded = screen.getByRole("grid", { name: "Verworfene Geräte-Wünsche" });
    expect(plain(discarded.textContent)).not.toContain("gekauft");
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the date of a bought wish is one part of the meta line", async () => {
    setViewportWidth(360);
    clockAt("2026-12-20T10:00:00Z");
    fakeServer({
      open: [],
      bought: [wish({ id: "w2", name: "Heizmatte", status: "bought", boughtAt: "2026-10-03" })],
      discarded: [],
    });
    view();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Gekauft \(1\)/ }));
    const list = screen.getByRole("grid", { name: "Gekaufte Geräte-Wünsche" });
    expectWholeParts(within(list).getByRole("row"), [
      "Lampe ·",
      "Produkt-ID GL-1 ·",
      "Preis 49,90 € ·",
      "gekauft am 03.10.2026",
    ]);
  });
});
