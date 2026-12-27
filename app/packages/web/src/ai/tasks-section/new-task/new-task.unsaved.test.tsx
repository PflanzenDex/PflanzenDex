// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter, MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import {
  accountPageOf,
  accountTopicAddress,
} from "@/shared/patterns/navigation/navigation/account-address";
import { accountAddress } from "@/shared/patterns/navigation/navigation/paths";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  closed,
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { goOfflineSignedIn } from "@/shared/testing/network-state";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AiSection } from "../../ai-section/ai-section";

const TITLE = "Neuer Auftrag";
const token = async () => "tok";
const overview = accountAddress("aiClients");
const tasksPage = accountTopicAddress("aiClients", "tasks");

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setViewportWidth(360);
  window.history.replaceState(null, "", "/");
  await drainOutbox();
});

function fakeServer(clientConnected = true) {
  const rows: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if ((init?.method ?? "GET") === "GET")
        return Response.json(
          path === "/ai/tasks" ? { clientConnected, tasks: rows } : { drafts: [] },
        );
      const { reference } = JSON.parse(String(init?.body)) as { reference: string };
      rows.push({
        id: "t1",
        type: "species_profile",
        title: "Artprofil recherchieren",
        reference,
        label: reference,
        status: "open",
        clientName: null,
        createdAt: "2026-10-10T08:00:00.000Z",
        prompt: "Auftrag",
      });
      return Response.json({});
    }),
  );
}

let address = "";
function Area() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  address = pathname + search;
  return (
    <main id="inhalt">
      <h1>KI</h1>
      <AiSection api="http://api" token={token} topic={accountPageOf(pathname)?.topic} />
      <button type="button" onClick={() => void navigate(-1)}>
        back
      </button>
    </main>
  );
}

const tree = () => (
  <AnnouncerProvider>
    <LayerHost>
      <Area />
    </LayerHost>
  </AnnouncerProvider>
);

/** Opens the sheet from the overview, in memory or in the browser's own history (its Back arrives later). */
async function open(history: "memory" | "browser" = "memory") {
  if (history === "browser") window.history.replaceState(null, "", overview);
  render(
    <QueryClientProvider client={createQueryClient()}>
      {history === "memory" ? (
        <MemoryRouter initialEntries={[overview]}>{tree()}</MemoryRouter>
      ) : (
        <BrowserRouter>{tree()}</BrowserRouter>
      )}
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: /^Neuer Auftrag/ }));
  const dialog = await screen.findByRole("dialog", { name: TITLE });
  return {
    dialog,
    name: await within(dialog).findByLabelText<HTMLInputElement>("Name der Art"),
  };
}

const back = () => userEvent.click(screen.getByRole("button", { name: "back", hidden: true }));

describe("US-QS-32 · SG-FORM-06 the sheet of a new task asks before typed input is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a typed name and Escape ask; Weiter bearbeiten keeps it", async () => {
    fakeServer();
    const { name } = await open();
    await userEvent.type(name, "Haworthia");
    await userEvent.keyboard("{Escape}");
    await keepEditing(name, "Haworthia");
    expect(address).toContain("sheet=new-task");
  });

  it("US-QS-32 · SG-FORM-06 the close control asks; Eingabe verwerfen closes and drops the name", async () => {
    setViewportWidth(1024);
    fakeServer();
    const { dialog, name } = await open();
    await userEvent.type(name, "Haworthia");
    await userEvent.click(within(dialog).getByRole("button", { name: "Schließen" }));
    await discardInput();
    await closed(TITLE);
    await waitFor(() => expect(address).toBe(overview));
    await userEvent.click(screen.getByRole("button", { name: /^Neuer Auftrag/ }));
    expect((await screen.findByLabelText<HTMLInputElement>("Name der Art")).value).toBe("");
  });

  it("US-QS-32 · US-QS-10 a task that waits for the network closes without a question", async () => {
    fakeServer();
    const { dialog, name } = await open();
    await userEvent.type(name, "Haworthia");
    goOfflineSignedIn();
    await userEvent.click(within(dialog).getByRole("button", { name: "Auftrag anlegen" }));
    await screen.findAllByText(/Wird gesendet, sobald du wieder online bist/);
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
  });

  it("US-QS-32 · SG-FORM-06 an untouched sheet closes without a question", async () => {
    fakeServer();
    await open();
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
    await waitFor(() => expect(address).toBe(overview));
  });

  it.each(["memory", "browser"] as const)(
    "US-QS-32 · SG-FORM-06 a created task asks nothing and Back leads to the overview (%s history)",
    async (history) => {
      fakeServer();
      const { dialog, name } = await open(history);
      await userEvent.type(name, "Haworthia");
      await userEvent.click(within(dialog).getByRole("button", { name: "Auftrag anlegen" }));
      await waitFor(() => expect(address).toBe(tasksPage));
      await screen.findByText("Artprofil recherchieren: Haworthia");
      await closed(TITLE);
      await back();
      await waitFor(() => expect(address).toBe(overview));
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it.each(["memory", "browser"] as const)(
    "US-QS-32 · SG-FORM-06 the link to connect a client asks first; after Eingabe verwerfen Back does not open the sheet again (%s history)",
    async (history) => {
      fakeServer(false);
      const { dialog, name } = await open(history);
      await userEvent.type(name, "Haworthia");
      await userEvent.click(within(dialog).getByRole("link", { name: "KI-Client verbinden" }));
      expect(question()).not.toBeNull();
      await discardInput();
      await waitFor(() => expect(address).toBe(accountTopicAddress("aiClients", "howto")));
      await back();
      await waitFor(() => expect(address).toBe(overview));
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );
});
