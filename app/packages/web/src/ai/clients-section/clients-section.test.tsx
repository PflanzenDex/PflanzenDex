// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/data";
import { AiClientsSection } from "./clients-section";
import { AiSection } from "../ai-section/ai-section";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "../ai.de.json";
import { ClientsSkeleton } from "./clients-section.skeleton";
import { hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import {
  accountPageOf,
  accountTopicAddress,
} from "@/shared/patterns/navigation/navigation/account-address";

/** The address of the router: the page the last control led to (US-QS-17). */
function Address() {
  return <output data-testid="address">{useLocation().pathname}</output>;
}

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const row = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  clientId: "https://claude.ai/client",
  clientName: "Claude",
  rights: "drafts",
  requestedRights: null,
  createdAt: "2026-10-10T08:00:00.000Z",
  lastUse: "2026-10-10T09:00:00.000Z",
  revokedAt: null,
  ...over,
});

function fakeServer(rows: Record<string, unknown>[]) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const method = init?.method ?? "GET";
      const path = new URL(String(url)).pathname;
      if (method !== "GET") {
        calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        return response(200, {});
      }
      return response(200, { connections: rows });
    }),
  );
  return calls;
}
/** The AI part of "Konto" at the address of one of its topic pages (US-QS-17). */
function Topic() {
  const topic = accountPageOf(useLocation().pathname)?.topic;
  return <AiSection api="http://api" token={token} topic={topic} />;
}
const showTopic = (topic: string) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[accountTopicAddress("aiClients", topic)]}>
        <Topic />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <AiClientsSection api="http://api" token={token} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-KI-07 connected AI clients", () => {
  it("US-KI-07 says where the data goes and that nothing is connected yet", async () => {
    fakeServer([]);
    show();
    expect(await screen.findByText("Noch ist kein KI-Client verbunden")).toBeTruthy();
    expect(screen.getByText(/Der Anbieter deines KI-Clients erhält die Daten/)).toBeTruthy();
  });

  it("US-KI-07 FX-81 the empty list holds one step, 'KI-Client verbinden', that leads to the page of how to connect", async () => {
    fakeServer([]);
    const user = userEvent.setup();
    showTopic("clients");
    const line = await screen.findByRole("heading", {
      level: 2,
      name: "Noch ist kein KI-Client verbunden",
    });
    const box = line.parentElement as HTMLElement;
    expect(within(box).queryByRole("button")).toBeNull();
    const step = within(box).getByRole("link", { name: "KI-Client verbinden" });
    expect(step.getAttribute("href")).toBe(accountTopicAddress("aiClients", "howto"));
    await user.click(step);
    expect(screen.getByTestId("address").textContent).toBe(
      accountTopicAddress("aiClients", "howto"),
    );
    expect(await screen.findByText("http://api/mcp")).toBeTruthy();
  });

  it("US-KI-07 · US-QS-17 the page of how to connect shows the address of the interface, with no layer", async () => {
    fakeServer([]);
    showTopic("howto");
    expect(await screen.findByText("http://api/mcp")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-KI-07 lists name, rights, since and last use", async () => {
    fakeServer([row()]);
    show();
    const list = await screen.findByRole("grid", { name: "Verbundene KI-Clients" });
    expect(list.textContent).toContain("Claude");
    expect(list.textContent).toContain("Lesen und Entwürfe anlegen");
    expect(list.textContent).toContain("Verbunden seit");
    expect(list.textContent).toContain("Zuletzt genutzt:");
  });

  it("US-QS-32 the word beside the select of the rights keeps its width and is never cut in two", async () => {
    // The layer body breaks a word anywhere, so a word that may shrink beside a full width field reads "Rech / t".
    fakeServer([row()]);
    show();
    const word = await screen.findByText("Recht", { selector: "span" });
    expect(word.className).toContain("shrink-0");
  });

  it("US-KI-07 changes the right and revokes", async () => {
    const calls = fakeServer([row()]);
    const user = userEvent.setup();
    show();
    await user.selectOptions(await screen.findByLabelText("Recht für Claude"), "read");
    expect((await screen.findByRole("status")).textContent).toBe("Das Recht ist geändert.");
    await user.click(screen.getByRole("button", { name: "Claude trennen" }));
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "PUT /ai/connections/c1/rights",
      "POST /ai/connections/c1/revoke",
    ]);
    expect(calls[0]?.body).toEqual({ rights: "read" });
  });

  it("US-KI-07 shows a request for a higher right and confirms it only when the keeper presses Erlauben", async () => {
    const calls = fakeServer([row({ requestedRights: "write" })]);
    const user = userEvent.setup();
    show();
    expect(await screen.findByText(/fragt nach dem Recht „Schreiben“/)).toBeTruthy();
    expect(calls).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Recht „Schreiben“ für Claude erlauben" }));
    expect(calls[0]).toMatchObject({ method: "PUT", body: { rights: "write" } });
  });

  it("US-KI-07 keeps a revoked client visible and offers to allow it again", async () => {
    const calls = fakeServer([row({ revokedAt: "2026-10-10T10:00:00.000Z" })]);
    const user = userEvent.setup();
    show();
    expect(await screen.findByText(/Getrennt am/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Claude wieder zulassen" }));
    expect(calls[0]).toMatchObject({ method: "POST", path: "/ai/connections/c1/allow-again" });
  });
});

describe("US-QS-14 issue 1697 · the clients show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <ClientsSkeleton label={table["clients.loading"]} />,
      table["clients.loading"],
    ));
});

describe("US-QS-32 the AI clients: one line of hint, the rest behind Mehr erfahren (SG-COPY-05, F-0302)", () => {
  it("US-QS-32 F-0302 'Verbundene KI-Clients' says one line; the rest sits behind Mehr erfahren and does not repeat it", async () => {
    fakeServer([row()]);
    show();
    const line = await screen.findByText("Ein KI-Client sieht nur deine eigenen Daten.");
    expect(line.closest("details")).toBeNull();
    const more = line.parentElement?.querySelector("details");
    expect(more?.textContent).toContain("Dein KI-Client (zum Beispiel Claude oder ChatGPT)");
    // The visible line says the privacy fact once; the disclosure does not say it again (US-QS-32).
    expect(more?.textContent).not.toMatch(/sieht nur|Freunde/);
  });
});

describe("US-QS-32 · SG-BTN-01 the AI clients: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 'Trennen' is the tinted button of the row of controls, without a border", async () => {
    fakeServer([row()]);
    show();
    const revoke = await screen.findByRole("button", { name: "Claude trennen" });
    expect(isTinted(revoke)).toBe(true);
    expect(hasOwnBorder(revoke)).toBe(false);
  });

  it("US-QS-32 · SG-BTN-01 'Wieder zulassen' is the tinted button of a disconnected client, without a border", async () => {
    fakeServer([row({ revokedAt: "2026-10-11T08:00:00.000Z" })]);
    show();
    const allow = await screen.findByRole("button", { name: "Claude wieder zulassen" });
    expect(isTinted(allow)).toBe(true);
    expect(hasOwnBorder(allow)).toBe(false);
  });
});
