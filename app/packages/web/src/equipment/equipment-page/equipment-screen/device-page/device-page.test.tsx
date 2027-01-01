// @vitest-environment jsdom
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { plain } from "@/shared/testing/plain-text";
import {
  EVERY_KIND,
  changeServer,
  row,
  said,
  showEquipment,
  where,
} from "./change-server/change-server.test-helpers";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

/** The amber badges of a part of the page (SG-COLOR-04): the select option "Defekt" is no badge. */
const badges = (el: HTMLElement) =>
  Array.from(el.querySelectorAll("span")).filter(
    (s) => s.textContent === "Defekt" && s.className.includes("bg-warning"),
  );

const itemsPage = () => screen.findByRole("region", { name: "Geräte" });

/** The page of a device: its region is named by the name of the device (US-QS-32, HIG object details). */
const pageOf = (name: string) => screen.findByRole("region", { name });
const edit = () => screen.getByRole("button", { name: "Bearbeiten" });
const DEVICE_LIST = "/collection?view=equipment";
const LIST_PAGE = "/collection/devices";
/** The count of the list page, carried by its filter while a record has no price (US-EQU-09). */
const counts = (n: number) =>
  plain(screen.queryByRole("region", { name: "Geräte" })?.textContent).includes(`Alle (${n})`);

const sentOf = (server: ReturnType<typeof changeServer>, method: string) =>
  server.sent.filter((s) => s.method === method);

describe("US-QS-32 · issue 1988 edit one device of each kind (Q-102, F-0227)", () => {
  it.each(EVERY_KIND.map((r) => [r.type, r] as const))(
    "US-QS-32 US-EQU-01 'Bearbeiten' on the page opens the form prefilled for a %s and saves the change",
    async (_type, stored) => {
      const server = changeServer(EVERY_KIND);
      const user = userEvent.setup();
      showEquipment(`/collection/device/${stored.id}`);
      await pageOf(stored.name);
      await user.click(edit());
      expect(where()).toBe(`/collection/device/${stored.id}?sheet=edit`);
      const form = await screen.findByRole("dialog", { name: "Gerät" });
      // The form holds what is stored; the kind is fixed (the hint says how to change it).
      const name = within(form).getByLabelText("Name") as HTMLInputElement;
      expect(name.value).toBe(stored.name);
      const kind = within(form).getByLabelText("Art") as HTMLSelectElement;
      expect(kind.value).toBe(stored.type);
      expect(kind.disabled).toBe(true);
      expect(form.textContent).toContain("Die Art lässt sich nicht ändern.");
      // A device shows its state, a consumable has none (DM-EQU-01); "Ausgemustert" comes last (Q-103).
      const state = within(form).queryByLabelText("Zustand") as HTMLSelectElement | null;
      if (stored.status === null) expect(state).toBeNull();
      else {
        expect(state?.value).toBe(stored.status);
        expect(Array.from(state?.options ?? []).map((o) => o.text)).toEqual([
          "Aktiv",
          "Defekt",
          "Ausgemustert",
        ]);
      }
      await user.clear(name);
      await user.type(name, `${stored.name} neu`);
      await user.click(within(form).getByRole("button", { name: "Gerät sichern" }));
      await waitFor(() => expect(sentOf(server, "PUT")).toHaveLength(1));
      const put = sentOf(server, "PUT")[0];
      expect(put?.path).toBe(`/equipment/${stored.id}`);
      expect(put?.body).toMatchObject({ type: stored.type, name: `${stored.name} neu` });
      expect(put?.body?.status).toBe(stored.status ?? undefined);
      await waitFor(() => expect(said()).toBe(`Gerät „${stored.name} neu“ gesichert.`));
      // The saved form closes; the page behind it shows the change (SG-FEED-01).
      expect(await pageOf(`${stored.name} neu`)).toBeTruthy();
      expect(screen.queryByRole("dialog", { name: "Gerät" })).toBeNull();
      expect(where()).toBe(`/collection/device/${stored.id}`);
    },
  );

  it("US-QS-32 a pot and a lamp come back into the form with their size, drainage, zone and price", async () => {
    changeServer(EVERY_KIND);
    const user = userEvent.setup();
    showEquipment("/collection/device/k-pot");
    await pageOf("Blauer Topf");
    await user.click(edit());
    let form = await screen.findByRole("dialog", { name: "Gerät" });
    expect((within(form).getByLabelText("Durchmesser (optional)") as HTMLInputElement).value).toBe(
      "12,5",
    );
    expect((within(form).getByLabelText("Abfluss (optional)") as HTMLSelectElement).value).toBe(
      "yes",
    );
    cleanup();
    showEquipment("/collection/device/k-lamp");
    await pageOf("Stecklingslampe");
    await user.click(edit());
    form = await screen.findByRole("dialog", { name: "Gerät" });
    expect((within(form).getByLabelText("Lichtzone") as HTMLSelectElement).value).toBe("z2");
    expect((within(form).getByLabelText("Preis (optional)") as HTMLInputElement).value).toBe("59");
  });

  it("US-QS-32 a changed price shows in the costs and a changed state shows in the row at once", async () => {
    changeServer([row({ id: "e1", name: "Stecklingslampe", lightZoneId: "z2", priceEur: 59 })]);
    const user = userEvent.setup();
    showEquipment("/collection/device/e1");
    await pageOf("Stecklingslampe");
    await user.click(edit());
    const form = await screen.findByRole("dialog", { name: "Gerät" });
    await user.clear(within(form).getByLabelText("Preis (optional)"));
    await user.type(within(form).getByLabelText("Preis (optional)"), "49,90");
    await user.selectOptions(within(form).getByLabelText("Zustand"), "defective");
    await user.click(within(form).getByRole("button", { name: "Gerät sichern" }));
    const item = await pageOf("Stecklingslampe");
    await waitFor(() => expect(badges(item)).toHaveLength(1));
    expect(plain(item.textContent)).not.toContain("Aktiv");
    expect(item.textContent).toContain("49,90");
  });

  it("US-QS-32 · P-03 a name cleared in the form is refused in the form and nothing is sent", async () => {
    const server = changeServer(EVERY_KIND);
    const user = userEvent.setup();
    showEquipment("/collection/device/k-timer");
    await pageOf("Zeitschaltuhr");
    await user.click(edit());
    const form = await screen.findByRole("dialog", { name: "Gerät" });
    await user.clear(within(form).getByLabelText("Name"));
    await user.click(within(form).getByRole("button", { name: "Gerät sichern" }));
    expect(await within(form).findByText("Gib einen Namen ein.")).toBeTruthy();
    expect(sentOf(server, "PUT")).toHaveLength(0);
  });
});

describe("US-QS-32 · issue 1988 delete with undo (Q-102, Q-122, SG-FEED-03)", () => {
  const timerPage = "/collection/device/k-timer";
  const deleteTimer = async (user: ReturnType<typeof userEvent.setup>) => {
    await pageOf("Zeitschaltuhr");
    await user.click(screen.getByRole("button", { name: "Mehr" }));
    await user.click(await screen.findByRole("menuitem", { name: "Gerät löschen" }));
  };
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it("US-QS-32 'Gerät löschen' leaves the page for the list and every count at once and says 'Gelöscht · Rückgängig' for 8 s, then deletes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const server = changeServer(EVERY_KIND);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    showEquipment(timerPage);
    await deleteTimer(user);
    expect(screen.queryByRole("region", { name: "Zeitschaltuhr" })).toBeNull();
    expect(where()).toBe(LIST_PAGE);
    // No question: the row of the page says it, and the count follows the list without a request.
    expect(await screen.findByText("Gelöscht")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Rückgängig: Löschen von „Zeitschaltuhr“" }),
    ).toBeTruthy();
    expect(counts(9)).toBe(true);
    expect(said()).toBe("Gerät „Zeitschaltuhr“ gelöscht. Rückgängig ist möglich.");
    await advance(7_000);
    expect(sentOf(server, "DELETE")).toHaveLength(0);
    expect(screen.queryByText("Gelöscht")).not.toBeNull();
    await advance(1_500);
    await waitFor(() => expect(sentOf(server, "DELETE")).toHaveLength(1));
    expect(sentOf(server, "DELETE")[0]?.path).toBe("/equipment/k-timer");
    await waitFor(() => expect(screen.queryByText("Gelöscht")).toBeNull());
    expect(counts(9)).toBe(true);
    expect(server.rows().map((r) => r.id)).not.toContain("k-timer");
  });

  it("US-QS-32 'Rückgängig' brings the device back with no request at all", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const server = changeServer(EVERY_KIND);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    showEquipment(timerPage);
    await deleteTimer(user);
    await user.click(
      await screen.findByRole("button", { name: "Rückgängig: Löschen von „Zeitschaltuhr“" }),
    );
    expect(screen.queryByText("Gelöscht")).toBeNull();
    expect(counts(10)).toBe(true);
    expect(said()).toBe("Gerät „Zeitschaltuhr“ ist wieder da.");
    await advance(10_000);
    expect(sentOf(server, "DELETE")).toHaveLength(0);
    expect(server.rows()).toHaveLength(10);
  });

  it("US-QS-32 the row stays in the list of the devices for the undo window and the list closes up after it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    changeServer(EVERY_KIND);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    showEquipment(timerPage);
    await deleteTimer(user);
    const list = await itemsPage();
    expect(within(list).getByText("Gelöscht")).toBeTruthy();
    expect(within(list).queryByRole("link", { name: /^Zeitschaltuhr/ })).toBeNull();
    await advance(8_500);
    await waitFor(() => expect(within(list).queryByText("Gelöscht")).toBeNull());
  });

  it("US-QS-32 · P-10 a refused deletion (a pot that holds a plant) brings the row back with the reason", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const server = changeServer(EVERY_KIND, {
      refuseDelete: { status: 409, code: "equipment.in_use" },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    showEquipment("/collection/device/k-pot");
    await pageOf("Blauer Topf");
    await user.click(screen.getByRole("button", { name: "Mehr" }));
    await user.click(await screen.findByRole("menuitem", { name: "Gerät löschen" }));
    expect(counts(9)).toBe(true);
    await advance(8_500);
    await waitFor(() => expect(sentOf(server, "DELETE")).toHaveLength(1));
    expect((await screen.findByRole("alert")).textContent).toContain("Dieser Topf hält gerade");
    await waitFor(() => expect(counts(10)).toBe(true));
    expect(screen.queryByText("Gelöscht")).toBeNull();
  });

  it("US-QS-32 leaving the page ends the window at once: what the keeper deleted is deleted", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const server = changeServer(EVERY_KIND);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const view = showEquipment(timerPage);
    await deleteTimer(user);
    expect(sentOf(server, "DELETE")).toHaveLength(0);
    view.unmount();
    await waitFor(() => expect(sentOf(server, "DELETE")).toHaveLength(1));
    const call = server.fetchFn.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(call?.[1]?.keepalive).toBe(true);
  });

  it("US-QS-32 closing the tab (pagehide) sends the held deletion with keepalive", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const server = changeServer(EVERY_KIND);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    showEquipment(timerPage);
    await deleteTimer(user);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await waitFor(() => expect(sentOf(server, "DELETE")).toHaveLength(1));
    expect(
      server.fetchFn.mock.calls.find(([, init]) => init?.method === "DELETE")?.[1]?.keepalive,
    ).toBe(true);
  });

  it("US-QS-32 another change while a deletion is held does not end its window early", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const server = changeServer(EVERY_KIND);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    showEquipment(timerPage);
    await deleteTimer(user);
    // The reload that follows a saved change of another device must not flush the held window.
    const list = await itemsPage();
    await user.click(await within(list).findByRole("link", { name: /^Feuchtesensor/ }));
    await pageOf("Feuchtesensor");
    await user.click(edit());
    const form = await screen.findByRole("dialog", { name: "Gerät" });
    await user.type(within(form).getByLabelText("Name"), " 2");
    await user.click(within(form).getByRole("button", { name: "Gerät sichern" }));
    await waitFor(() => expect(sentOf(server, "PUT")).toHaveLength(1));
    expect(sentOf(server, "DELETE")).toHaveLength(0);
    await advance(8_500);
    await waitFor(() => expect(sentOf(server, "DELETE")).toHaveLength(1));
  });
});

describe("US-QS-32 · issue 1988 numbers stay whole and a defect is an amber badge (F-0228, F-0229)", () => {
  it("US-QS-32 a model 'Grow 100' at 360 px is not broken inside the number", async () => {
    setViewportWidth(360);
    changeServer([row({ manufacturer: "Beispiel GmbH", model: "Grow 100", name: "Wuchslampe" })]);
    showEquipment("/collection/device/e1");
    const card = await pageOf("Wuchslampe");
    const value = within(card).getByText(/Beispiel GmbH/);
    expect(value.tagName).toBe("DD");
    // A no-break space joins "Grow" and "100": the value breaks before "Grow", never inside it.
    expect(value.textContent).toBe("Beispiel GmbH Grow 100");
    expect(value.className).toContain("[overflow-wrap:break-word]");
  });

  it("US-QS-32 a defective lamp shows the amber badge on its page and in both lists, 'Aktiv' nowhere", async () => {
    changeServer([
      row({ id: "e1", name: "Stecklingslampe", status: "defective", lightZoneId: "z2" }),
      row({ id: "e2", name: "Regallampe", status: "active", lightZoneId: "z2" }),
    ]);
    showEquipment("/collection/device/e1");
    const card = await pageOf("Stecklingslampe");
    expect(badges(card)).toHaveLength(1);
    expect(plain(card.textContent)).not.toContain("Aktiv");
    cleanup();
    showEquipment("/collection/devices");
    const items = await itemsPage();
    await within(items).findByText("Stecklingslampe");
    const rows = Array.from(items.querySelectorAll("li"));
    const defective = rows.find((r) => r.textContent?.includes("Stecklingslampe"));
    const working = rows.find((r) => r.textContent?.includes("Regallampe"));
    expect(badges(defective as HTMLElement)).toHaveLength(1);
    expect(badges(working as HTMLElement)).toHaveLength(0);
    expect(plain(items.textContent)).not.toContain("Aktiv");
    cleanup();
    showEquipment("/collection/lamps");
    const lamps = await screen.findByRole("region", { name: "Lampen und Zonen" });
    await within(lamps).findAllByText("Stecklingslampe");
    const listed = Array.from(lamps.querySelectorAll("li"));
    expect(
      badges(listed.find((r) => r.textContent?.includes("Stecklingslampe")) as HTMLElement),
    ).toHaveLength(1);
    expect(
      badges(listed.find((r) => r.textContent?.includes("Regallampe")) as HTMLElement),
    ).toHaveLength(0);
  });

  it("US-QS-32 a retired device leads its kind line as plain text and has no badge; a working one shows nothing of its state", async () => {
    changeServer([
      row({ id: "e1", name: "Alte Lampe", status: "retired" }),
      row({ id: "e2", name: "Neue Lampe", status: "active" }),
    ]);
    showEquipment("/collection/devices");
    const items = await itemsPage();
    await within(items).findByText("Alte Lampe");
    const old = Array.from(items.querySelectorAll("li")).find((r) =>
      r.textContent?.includes("Alte Lampe"),
    );
    expect(plain(old?.textContent)).toContain("Ausgemustert · Lampe");
    expect(badges(old as HTMLElement)).toHaveLength(0);
    expect(plain(items.textContent)).not.toContain("Aktiv");
  });
});

describe("US-QS-32 · US-EQU-01 the device is a pushed page with its own edit layer (HIG object details)", () => {
  it("US-QS-32 the page holds the device under its name, with 'Bearbeiten' and 'Mehr' in the bar and the way back to the list", async () => {
    changeServer(EVERY_KIND);
    showEquipment("/collection/device/k-timer");
    const page = await pageOf("Zeitschaltuhr");
    expect(within(page).getByRole("heading", { level: 1, name: "Zeitschaltuhr" })).toBeTruthy();
    expect(within(page).getByRole("button", { name: "Bearbeiten" })).toBeTruthy();
    expect(within(page).getByRole("button", { name: "Mehr" })).toBeTruthy();
    expect(within(page).getByRole("button", { name: "Zurück zu Geräte" })).toBeTruthy();
    // It is a page of its own, not a layer: nothing floats above the list.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-04 the chevron of a page opened by its address leads to the list it names", async () => {
    changeServer(EVERY_KIND);
    const user = userEvent.setup();
    showEquipment("/collection/device/k-timer");
    await pageOf("Zeitschaltuhr");
    await user.click(screen.getByRole("button", { name: "Zurück zu Geräte" }));
    expect(await itemsPage()).toBeTruthy();
    expect(where()).toBe(LIST_PAGE);
  });

  it("US-QS-32 a row of the list opens the page of the device above the list, so Back returns to the list (SG-NAV-05)", async () => {
    changeServer(EVERY_KIND);
    const user = userEvent.setup();
    showEquipment(DEVICE_LIST);
    await user.click(await screen.findByRole("link", { name: /^Geräte \d/ }));
    expect(where()).toBe("/collection/devices");
    const list = await itemsPage();
    await user.click(await within(list).findByRole("link", { name: /^Feuchtesensor/ }));
    await pageOf("Feuchtesensor");
    expect(where()).toBe("/collection/device/k-sensor");
    await user.click(screen.getByRole("button", { name: "Zurück zu Geräte" }));
    await itemsPage();
    expect(where()).toBe(LIST_PAGE);
  });

  it("US-QS-32 Back from the edit form returns to the page of the device, not to a sheet under a sheet", async () => {
    changeServer(EVERY_KIND);
    const user = userEvent.setup();
    showEquipment("/collection/device/k-timer");
    await pageOf("Zeitschaltuhr");
    await user.click(edit());
    await screen.findByRole("dialog", { name: "Gerät" });
    expect(where()).toBe("/collection/device/k-timer?sheet=edit");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(where()).toBe("/collection/device/k-timer");
    expect(await pageOf("Zeitschaltuhr")).toBeTruthy();
  });

  it("US-EQU-01 · P-09 a device that is not there names it and leads to the list, keeping its address", async () => {
    changeServer(EVERY_KIND);
    showEquipment("/collection/device/nobody");
    await screen.findByText("Dieses Gerät gibt es nicht mehr");
    // The pending page is already the region "Gerät" (US-QS-14), so the region is read once the answer is there.
    const page = screen.getByRole("region", { name: "Gerät" });
    const action = within(page).getByRole("link", { name: "Zu den Geräten" });
    expect(action.getAttribute("href")).toBe(LIST_PAGE);
    expect(where()).toBe("/collection/device/nobody");
    expect(within(page).queryByRole("button", { name: "Bearbeiten" })).toBeNull();
  });

  it("US-EQU-01 · SG-NAV-09 an id that does not decode names no device either", async () => {
    changeServer(EVERY_KIND);
    showEquipment("/collection/device/%E0%A4%A");
    await screen.findByText("Dieses Gerät gibt es nicht mehr");
  });

  it("US-QS-32 '?sheet=new' is always the blank form of Neues Gerät, and its kind can be chosen", async () => {
    changeServer(EVERY_KIND);
    showEquipment("/?sheet=new");
    const form = await screen.findByRole("dialog", { name: "Neues Gerät" });
    expect((within(form).getByLabelText("Name") as HTMLInputElement).value).toBe("");
    expect((within(form).getByLabelText("Art") as HTMLSelectElement).disabled).toBe(false);
    expect(form.textContent).not.toContain("Die Art lässt sich nicht ändern.");
  });
});

describe("US-QS-14 issue 1697 the page of a device while it loads", () => {
  it("US-QS-14 the header and the way back to the list are there from the first frame, above the shape of the card", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    showEquipment("/collection/device/k-timer");
    expect(screen.getByRole("heading", { level: 1, name: "Gerät" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zu Geräte" })).toBeTruthy();
    const status = onlyStatus();
    expect(status.textContent).toContain("Gerät wird geladen …");
    expect(status.querySelector('[data-skeleton="card"]')).not.toBeNull();
    expect(within(status).queryByRole("heading")).toBeNull();
  });

  it("US-QS-14 a load that fails keeps the header and the way back above the error", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
    showEquipment("/collection/device/k-timer");
    await screen.findByRole("button", { name: "Erneut versuchen" });
    expect(screen.getByRole("heading", { level: 1, name: "Gerät" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zu Geräte" })).toBeTruthy();
  });

  it("US-QS-14 the list of devices, a pushed page, shows its skeleton at once", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    showEquipment("/collection/devices");
    expect(onlyStatus().textContent).toContain("Geräte werden geladen …");
  });
});

/** The one loading status of the view (DS-56); the `output` that a test reads the address from has the role without it. */
function onlyStatus(): HTMLElement {
  const all = document.querySelectorAll<HTMLElement>("[role=status]");
  expect(all).toHaveLength(1);
  return all[0] as HTMLElement;
}
