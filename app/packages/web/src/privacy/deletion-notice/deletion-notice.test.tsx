// @vitest-environment jsdom
// US-ACC-04 · Q-153 · issue 2056 · the notice of a requested account deletion: a banner on every page for the seven days,
// with the date and the plain action "Löschung zurücknehmen"; it is silent while nothing is requested or the state is unknown.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeletionNotice } from "./deletion-notice";
import { hasErrorMark } from "@/shared/testing/refusal-mark";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";

const token = async () => "tok";
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

type Deletion = { requested: false } | { requested: true; requestedAt: string; dueAt: string };
const REQUESTED: Deletion = {
  requested: true,
  requestedAt: "2026-11-14T10:00:00Z",
  dueAt: "2026-11-21T10:00:00Z",
};

function server(initial: Deletion, failRead = false, failWithdraw = false) {
  let state = initial;
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const method = init?.method ?? "GET";
      calls.push(`${method} ${new URL(String(url)).pathname}`);
      if (method === "DELETE") {
        if (failWithdraw)
          return json(500, { error: { code: "system.database_unavailable", text: "x" } });
        state = { requested: false };
        return json(200, state);
      }
      return failRead
        ? json(500, { error: { code: "system.database_unavailable", text: "x" } })
        : json(200, state);
    }),
  );
  return calls;
}

const show = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <DeletionNotice api="http://api" token={token} />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-ACC-04 · Q-153 the notice of a requested deletion", () => {
  it("US-ACC-04 · issue 2056 shows the date and 'Löschung zurücknehmen' on a page outside Meine Daten", async () => {
    server(REQUESTED);
    show("/today");
    expect(
      await screen.findByText(/Dein Konto wird am 21\. November 2026 gelöscht\./),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Löschung zurücknehmen" })).toBeTruthy();
  });

  it("US-ACC-04 one tap takes the request back and the notice goes", async () => {
    const calls = server(REQUESTED);
    show("/collection");
    await userEvent.click(await screen.findByRole("button", { name: "Löschung zurücknehmen" }));
    await waitFor(() => expect(calls).toContain("DELETE /account/deletion"));
    await waitFor(() => expect(screen.queryByText(/Dein Konto wird am/)).toBeNull());
  });

  it("US-ACC-04 · SG-STATE-03 a failed withdrawal shows an error notice with its mark in the banner", async () => {
    server(REQUESTED, false, true);
    show("/today");
    await userEvent.click(await screen.findByRole("button", { name: "Löschung zurücknehmen" }));
    const alert = await screen.findByRole("alert");
    expect(hasErrorMark(alert)).toBe(true);
    // P-10: nothing is shown as done, the request and its way back stay.
    expect(screen.getByText(/Dein Konto wird am/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Löschung zurücknehmen" })).toBeTruthy();
  });

  it("US-ACC-04 draws nothing while no deletion is requested", async () => {
    const calls = server({ requested: false });
    const { container } = show("/today");
    await waitFor(() => expect(calls).toContain("GET /account/deletion"));
    expect(container.textContent).toBe("");
  });

  it("US-ACC-04 · P-08 draws nothing when the state cannot be read: the page 'Daten und Datenschutz' says it", async () => {
    const calls = server(REQUESTED, true);
    const { container } = show("/today");
    await waitFor(() => expect(calls).toContain("GET /account/deletion"));
    expect(container.textContent).toBe("");
  });

  it("US-ACC-04 on 'Daten und Datenschutz' the row says the same: no second notice beside it", async () => {
    const calls = server(REQUESTED);
    const { container } = show("/account/data");
    await waitFor(() => expect(calls).toContain("GET /account/deletion"));
    expect(container.textContent).toBe("");
  });
});

describe("US-QS-30 taking a deletion back needs a connection (US-ACC-04)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline 'Löschung zurücknehmen' says why and sends nothing; online it is active", async () => {
    const calls = server(REQUESTED);
    show("/today");
    const withdraw = await screen.findByRole("button", { name: "Löschung zurücknehmen" });
    goOffline();
    expectInactiveOffline(withdraw);
    await userEvent.click(withdraw);
    expect(calls).not.toContain("DELETE /account/deletion");
    goOnline();
    expect(withdraw.hasAttribute("aria-disabled")).toBe(false);
  });
});
