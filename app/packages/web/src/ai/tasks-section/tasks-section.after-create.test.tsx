// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { accountAddress } from "@/shared/patterns/navigation/navigation/paths";
import {
  accountPageOf,
  accountTopicAddress,
} from "@/shared/patterns/navigation/navigation/account-address";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { createQueryClient } from "../../shared/data";
import { AiSection } from "../ai-section/ai-section";

beforeAll(() => {
  // jsdom has no matchMedia; a wide screen shows the layers as panes (US-QS-15), so their footers are in the page.
  window.matchMedia = ((query: string) => ({
    matches: !/pointer:\s*coarse/.test(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CREATED = "Der Auftrag ist angelegt.";
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const task = (reference: string) => ({
  id: "t1",
  type: "species_profile",
  title: "Artprofil recherchieren",
  reference,
  label: reference,
  status: "open",
  clientName: null,
  createdAt: "2026-10-10T08:00:00.000Z",
  prompt: "Auftrag aus PflanzenDéx",
});

/** Holds no task until one is created; a create can be refused. */
function fakeServer(refused = false) {
  const rows: ReturnType<typeof task>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if ((init?.method ?? "GET") === "GET")
        return path === "/ai/tasks"
          ? response(200, { clientConnected: true, tasks: rows })
          : response(200, { drafts: [] });
      if (refused) return response(500, { error: { code: "internal", text: "x" } });
      rows.push(task((JSON.parse(String(init?.body)) as { reference: string }).reference));
      return response(200, {});
    }),
  );
}

const said = () => document.querySelector("[aria-live='polite']")?.textContent ?? "";

/** The AI part of "Konto" at the address on screen, with the address shown and a Back of the browser. */
function Area() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const topic = accountPageOf(pathname)?.topic;
  return (
    <main id="inhalt">
      <h1>KI</h1>
      <AiSection api="http://api" token={token} topic={topic} />
      <output data-testid="address">{pathname + search}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        back
      </button>
    </main>
  );
}

const show = (at: string) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[at]}>
        <AnnouncerProvider>
          <LayerHost>
            <Area />
          </LayerHost>
        </AnnouncerProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const overview = accountAddress("aiClients");
const tasksPage = accountTopicAddress("aiClients", "tasks");
const address = () => screen.getByTestId("address").textContent;
const field = () => screen.queryByLabelText("Name der Art");

async function create(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText("Name der Art"), "Haworthia");
  await user.click(screen.getByRole("button", { name: "Auftrag anlegen" }));
}

describe("US-KI-08 · US-QS-32 a created task closes its sheet and shows in 'Aufträge' (SG-SHEET-01, SG-FEED-01)", () => {
  it("US-KI-08 · US-QS-32 from the overview it lands on 'Aufträge' with the new task, said once; Back leads to the overview", async () => {
    fakeServer();
    const user = userEvent.setup();
    show(overview);
    await user.click(screen.getByRole("button", { name: /^Neuer Auftrag/ }));
    await create(user);
    await waitFor(() => expect(address()).toBe(tasksPage));
    expect(field()).toBeNull();
    await screen.findByText("Artprofil recherchieren: Haworthia");
    await waitFor(() => expect(said()).toBe(CREATED));
    expect(screen.getAllByText(CREATED)).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => expect(address()).toBe(overview));
    expect(field()).toBeNull();
  });

  it.each(["tasks", "drafts"])(
    "US-KI-08 · US-QS-32 on the page '%s' the sheet just closes and the result is said",
    async (topic) => {
      fakeServer();
      const user = userEvent.setup();
      show(accountTopicAddress("aiClients", topic));
      await user.click(await screen.findByRole("button", { name: "Auftrag anlegen" }));
      await create(user);
      await waitFor(() => expect(field()).toBeNull());
      await waitFor(() => expect(said()).toBe(CREATED));
      expect(screen.getAllByText(CREATED)).toHaveLength(1);
      expect(address()).toBe(accountTopicAddress("aiClients", topic));
    },
  );

  it("US-KI-08 · US-QS-32 the first task replaces the empty state and the focus is not lost (US-QS-08)", async () => {
    fakeServer();
    const user = userEvent.setup();
    show(tasksPage);
    await user.click(await screen.findByRole("button", { name: "Auftrag anlegen" }));
    await create(user);
    await screen.findByText("Artprofil recherchieren: Haworthia");
    await waitFor(() => expect(field()).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "KI" })),
    );
  });

  it("US-KI-08 · US-QS-32 a refused task keeps the sheet open with its alert and says nothing", async () => {
    fakeServer(true);
    const user = userEvent.setup();
    show(overview);
    await user.click(screen.getByRole("button", { name: /^Neuer Auftrag/ }));
    await create(user);
    await screen.findByRole("alert");
    expect(field()).not.toBeNull();
    expect(said()).not.toContain(CREATED);
    expect(address()).toBe(`${overview}?sheet=new-task`);
  });
});
