// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closed,
  discardInput,
  keepEditing,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { goOfflineSignedIn } from "@/shared/testing/network-state";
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
function Probe() {
  search = useLocation().search;
  return null;
}

async function open() {
  server();
  render(
    <MemoryRouter initialEntries={["/?sheet=offer"]}>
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
