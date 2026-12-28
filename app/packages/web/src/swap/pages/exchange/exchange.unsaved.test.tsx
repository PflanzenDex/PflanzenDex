// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closed,
  discardInput,
  keepEditing,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { goOfflineSignedIn, goOnline } from "@/shared/testing/network-state";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import { ExchangePage } from "./exchange";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const TITLE = "Angebot";

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await drainOutbox();
});

function server() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") return response(201, { id: "o1" });
      if (path === "/offers") return response(200, { offers: [] });
      if (path === "/offers/preview")
        return response(200, {
          specimenName: "Haworthia",
          shared: true,
          health: { treatmentOpen: false, lastTreated: null },
          phase: null,
          offered: false,
          notice: "Manche Arten sind geschützt (CITES).",
        });
      if (path === "/specimens")
        return response(200, { specimens: [{ id: "s1", name: "Haworthia", status: "plant" }] });
      return response(200, {});
    }),
  );
}

let search = "";
let pathname = "";
function Probe() {
  ({ search, pathname } = useLocation());
  return null;
}

async function open(entries: string[] = ["/?sheet=offer"]) {
  server();
  render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <Probe />
      <AnnouncerProvider>
        <ExchangePage api="http://api" token={token} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );
  const dialog = await screen.findByRole("dialog", { name: TITLE });
  const plant = (await within(dialog).findByLabelText("Pflanze")) as HTMLSelectElement;
  return { dialog, plant };
}

const cancel = (dialog: HTMLElement) =>
  userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));

describe("US-QS-32 · SG-FORM-06 the offer sheet asks before typed input is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a typed wish and Escape ask; Weiter bearbeiten keeps it", async () => {
    const { dialog } = await open();
    await userEvent.click(within(dialog).getByText("Mehr Angaben"));
    const wish = within(dialog).getByLabelText("Wunsch (optional)") as HTMLTextAreaElement;
    await userEvent.type(wish, "Ableger");
    await userEvent.keyboard("{Escape}");
    await keepEditing(wish, "Ableger");
    expect(search).toContain("sheet=offer");
  });

  it("US-QS-32 · SG-FORM-06 a chosen plant and Abbrechen ask; Eingabe verwerfen closes", async () => {
    const { dialog, plant } = await open();
    await userEvent.selectOptions(plant, "s1");
    await cancel(dialog);
    await discardInput();
    await closed(TITLE);
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · SG-FORM-06 an untouched offer closes without a question", async () => {
    const { dialog } = await open();
    await cancel(dialog);
    await closed(TITLE);
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · SG-FORM-06 a created offer closes the sheet without a question", async () => {
    const { dialog, plant } = await open();
    await userEvent.selectOptions(plant, "s1");
    await within(dialog).findByText("Keine Behandlung bekannt");
    await userEvent.click(within(dialog).getByRole("button", { name: "Angebot erstellen" }));
    await closed(TITLE);
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · US-QS-10 an offer that waits for the network closes without a question", async () => {
    const { dialog, plant } = await open();
    await userEvent.selectOptions(plant, "s1");
    await within(dialog).findByText("Keine Behandlung bekannt");
    goOfflineSignedIn();
    await userEvent.click(within(dialog).getByRole("button", { name: "Angebot erstellen" }));
    await screen.findAllByText(/Wird gesendet, sobald du wieder online bist/);
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
  });
});

/** The sheet as the keeper opens it, from the empty list of the page: its close is a step back. */
async function openFromPage() {
  server();
  render(
    <MemoryRouter initialEntries={["/before", "/"]} initialIndex={1}>
      <Probe />
      <AnnouncerProvider>
        <ExchangePage api="http://api" token={token} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );
  return reopen();
}

async function reopen() {
  // The empty list is read: the "+" the bar shows while loading is inactive and gone then.
  await screen.findByRole("heading", { name: "Noch kein Angebot" });
  await userEvent.click(await screen.findByRole("button", { name: "Angebot anlegen" }));
  const dialog = await screen.findByRole("dialog", { name: TITLE });
  const plant = (await within(dialog).findByLabelText("Pflanze")) as HTMLSelectElement;
  return { dialog, plant };
}

const typeWish = async (dialog: HTMLElement, text: string) => {
  const found = within(dialog).queryByLabelText("Wunsch (optional)");
  if (!found) await userEvent.click(within(dialog).getByText("Mehr Angaben"));
  const wish = within(dialog).getByLabelText("Wunsch (optional)") as HTMLTextAreaElement;
  await userEvent.type(wish, text);
  return wish;
};

/** Chooses the plant and saves without a network: the offer waits on the device. */
async function saveOffline({ dialog, plant }: Awaited<ReturnType<typeof reopen>>) {
  await userEvent.selectOptions(plant, "s1");
  await within(dialog).findByText("Keine Behandlung bekannt");
  goOfflineSignedIn();
  await userEvent.click(within(dialog).getByRole("button", { name: "Angebot erstellen" }));
  await screen.findAllByText(/Wird gesendet, sobald du wieder online bist/);
}

/** The connection is back: waits until the waiting offer is delivered and said. */
async function deliver() {
  goOnline();
  await screen.findAllByText(/Das Angebot ist erstellt/);
  await new Promise((done) => setTimeout(done, 50));
}

describe("US-QS-32 · US-QS-10 the delivery of a waiting offer leaves what the keeper does now", () => {
  it("US-QS-32 · US-QS-10 a sheet opened again before the delivery stays with its input", async () => {
    await saveOffline(await openFromPage());
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
    const again = await reopen();
    const wish = await typeWish(again.dialog, "Ableger");
    await deliver();
    expect(search).toContain("sheet=offer");
    expect(wish.isConnected).toBe(true);
    expect(wish.value).toBe("Ableger");
  });

  it("US-QS-32 · US-QS-10 input changed after the save keeps the sheet at the delivery", async () => {
    const sheet = await openFromPage();
    await saveOffline(sheet);
    const wish = await typeWish(sheet.dialog, "Ableger");
    await deliver();
    expect(search).toContain("sheet=offer");
    expect(wish.isConnected).toBe(true);
    expect(wish.value).toBe("Ableger");
  });

  it("US-QS-32 · US-QS-10 a sheet left open with the sent input closes at the delivery", async () => {
    await saveOffline(await openFromPage());
    await deliver();
    await closed(TITLE);
    expect(pathname).toBe("/");
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · US-QS-10 the delivery after the sheet was closed takes no step back", async () => {
    await saveOffline(await openFromPage());
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
    await deliver();
    await waitFor(() => expect(pathname).toBe("/"));
  });
});
