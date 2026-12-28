// @vitest-environment jsdom
// US-QS-32 · US-QS-10 · SG-FORM-06 (issue 3365): a save of the equipment forms that waits offline is entered input, and its
// delivery leaves alone what the keeper does by then.
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closed,
  discardInput,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { goOfflineSignedIn, goOnline } from "@/shared/testing/network-state";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import {
  changeServer,
  row,
  showEquipment,
  where,
} from "./equipment-screen/device-page/change-server/change-server.test-helpers";

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await drainOutbox();
});

const DEVICE = row({ id: "k-other", type: "Other", name: "Gießkanne" });

const CASES = [
  {
    form: "new equipment",
    url: "/",
    opener: "Gerät erfassen",
    title: "Neues Gerät",
    sheet: "sheet=new",
    save: "Gerät sichern",
    fill: async (dialog: HTMLElement) => {
      await userEvent.selectOptions(within(dialog).getByLabelText("Art"), "Other");
      await userEvent.type(within(dialog).getByLabelText("Name"), "Schere");
    },
    delivered: /„Schere“ gesichert/,
  },
  {
    form: "edit equipment",
    url: "/collection/device/k-other",
    opener: "Bearbeiten",
    title: "Gerät",
    sheet: "sheet=edit",
    save: "Gerät sichern",
    fill: async (dialog: HTMLElement) => {
      const name = within(dialog).getByLabelText("Name");
      await userEvent.clear(name);
      await userEvent.type(name, "Schere");
    },
    delivered: /„Schere“ gesichert/,
  },
  {
    form: "equipment wish",
    url: "/collection/equipment-wishes",
    opener: "Geräte-Wunsch erfassen",
    title: "Geräte-Wunsch erfassen",
    sheet: "sheet=new-equipment-wish",
    save: "Wunsch sichern",
    fill: async (dialog: HTMLElement) => {
      await userEvent.selectOptions(within(dialog).getByLabelText("Art"), "Other");
      await userEvent.type(within(dialog).getByLabelText("Name"), "Schere");
    },
    delivered: /„Schere“ gesichert/,
  },
] as const;

type Case = (typeof CASES)[number];

/** The sheet as the keeper opens it: its opener waits inactive until the list is read. */
async function open(c: Case) {
  const opener = () => screen.getByRole("button", { name: c.opener });
  await waitFor(() => expect(opener()).toHaveProperty("disabled", false));
  await userEvent.click(opener());
  return screen.findByRole("dialog", { name: c.title });
}

let server: ReturnType<typeof changeServer>;

async function show(c: Case) {
  server = changeServer([DEVICE]);
  showEquipment(["/before", c.url]);
  return open(c);
}

async function saveOffline(c: Case, dialog: HTMLElement) {
  await c.fill(dialog);
  goOfflineSignedIn();
  await userEvent.click(within(dialog).getByRole("button", { name: c.save }));
  await screen.findAllByText(/Wird gesendet, sobald du wieder online bist/);
}

/** The connection is back: waits until the waiting write is delivered and said. */
async function deliver(c: Case) {
  goOnline();
  await waitFor(() =>
    expect(server.fetchFn.mock.calls.some(([, init]) => (init?.method ?? "GET") !== "GET")).toBe(
      true,
    ),
  );
  await screen.findAllByText(c.delivered);
  await new Promise((done) => setTimeout(done, 50));
}

/** Types more into the name field of the sheet and gives the field back. */
async function typeMore(dialog: HTMLElement) {
  const name = within(dialog).getByLabelText<HTMLInputElement>("Name");
  await userEvent.type(name, " neu");
  return { name, value: name.value };
}

async function leaveAnyway(c: Case) {
  await userEvent.keyboard("{Escape}");
  if (screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })) await discardInput();
  await closed(c.title);
}

describe.each(CASES)("US-QS-32 · US-QS-10 the sheet of $form with a waiting save", (c) => {
  it("US-QS-32 · US-QS-10 closes without a question while the save waits", async () => {
    await saveOffline(c, await show(c));
    await userEvent.keyboard("{Escape}");
    await closed(c.title);
    expect(where()).toBe(c.url);
  });

  it("US-QS-32 · US-QS-10 opened again before the delivery, stays with its input", async () => {
    await saveOffline(c, await show(c));
    await leaveAnyway(c);
    const { name, value } = await typeMore(await open(c));
    await deliver(c);
    expect(where()).toContain(c.sheet);
    expect(name.isConnected).toBe(true);
    expect(name.value).toBe(value);
  });

  it("US-QS-32 · US-QS-10 input changed after the save keeps the sheet at the delivery", async () => {
    const dialog = await show(c);
    await saveOffline(c, dialog);
    const { name, value } = await typeMore(dialog);
    await deliver(c);
    expect(where()).toContain(c.sheet);
    expect(name.isConnected).toBe(true);
    expect(name.value).toBe(value);
  });

  it("US-QS-32 · US-QS-10 left open with the sent input, closes at the delivery", async () => {
    await saveOffline(c, await show(c));
    await deliver(c);
    await closed(c.title);
    expect(where()).toBe(c.url);
  });

  it("US-QS-32 · US-QS-10 the delivery after the sheet was closed takes no step back", async () => {
    await saveOffline(c, await show(c));
    await leaveAnyway(c);
    await deliver(c);
    expect(where()).toBe(c.url);
  });
});

/** The names the server got for the saves that were sent, in the order they were sent (US-QS-10). */
const sentNames = () =>
  server.fetchFn.mock.calls
    .filter(([, init]) => (init?.method ?? "GET") !== "GET")
    .map(([, init]) => (JSON.parse(String(init?.body)) as { name?: string }).name);

/** Lets the buffer take a save that was tapped just now (it loads on first use). */
const settleTap = () => new Promise((done) => setTimeout(done, 50));

/** The connection is back: waits until `count` saves were sent, in order. */
async function deliverAll(count: number) {
  goOnline();
  await waitFor(() => expect(sentNames()).toHaveLength(count));
  await settleTap();
}

describe.each(CASES)(
  "US-QS-32 · US-QS-10 the sheet of $form saved again while the first save waits",
  (c) => {
    it("US-QS-32 · US-QS-10 opened again with other input, the second save waits too: both are sent in order", async () => {
      await saveOffline(c, await show(c));
      await leaveAnyway(c);
      const dialog = await open(c);
      await c.fill(dialog);
      await typeMore(dialog);
      await userEvent.click(within(dialog).getByRole("button", { name: c.save }));
      await settleTap();
      await deliverAll(2);
      expect(sentNames()).toEqual(["Schere", "Schere neu"]);
    }, 20_000);

    it("US-QS-32 · US-QS-10 opened again with the same input is a new save: two sends, not one", async () => {
      await saveOffline(c, await show(c));
      await leaveAnyway(c);
      const dialog = await open(c);
      await c.fill(dialog);
      await userEvent.click(within(dialog).getByRole("button", { name: c.save }));
      await settleTap();
      await deliverAll(2);
      expect(sentNames()).toEqual(["Schere", "Schere"]);
    }, 20_000);
  },
);
